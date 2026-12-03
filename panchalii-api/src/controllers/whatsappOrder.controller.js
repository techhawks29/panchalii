const httpStatus = require('http-status');
const Joi = require('joi');
const Product = require('../models/product.model');
const WhatsappOrder = require('../models/whatsappOrder.model');
const emailService = require('../services/email.service');
const { paginate } = require('../utils/paginate');
const ApiError = require('../utils/ApiError');
const inventory = require('../services/inventory.service');

// Same rule as checkout (me.controller initiatePayment).
const FREE_SHIPPING_ABOVE = 999;
const SHIPPING_FEE = 99;

// Statuses where the pieces are spoken for: confirming an order takes them out of stock.
const ACTIVE_STATUSES = ['confirmed', 'shipped', 'delivered'];

const objectId = Joi.string().hex().length(24);

const validation = {
  create: {
    body: Joi.object({
      items: Joi.array()
        .min(1)
        .max(20)
        .items(Joi.object({ productId: objectId.required(), qty: Joi.number().integer().min(1).max(10).required() }))
        .required(),
    }),
  },
  list: {
    query: Joi.object({
      status: Joi.string().valid(...WhatsappOrder.STATUSES).allow(''),
      search: Joi.string().max(20).allow(''),
      page: Joi.number().integer().min(1),
      limit: Joi.number().integer().min(1).max(100),
    }),
  },
  update: {
    params: Joi.object({ id: objectId.required() }),
    body: Joi.object({
      status: Joi.string().valid(...WhatsappOrder.STATUSES),
      staffNote: Joi.string().max(1000).allow(''),
      customerName: Joi.string().max(100).allow(''),
      customerPhone: Joi.string().max(20).allow(''),
      restock: Joi.boolean(), // on a cancel: put the pieces back in stock (default yes)
    }).min(1),
  },
};

const rupees = (n) => `₹${Number(n).toLocaleString('en-IN')}`;
const escapeHtml = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const buildMessage = (order) => {
  const lines = [`New order ${order.code} — Panchalii`, ''];
  order.items.forEach((item, i) => lines.push(`${i + 1}. ${item.name} ×${item.qty} — ${rupees(item.lineTotal)}`));
  lines.push(
    '',
    `Subtotal: ${rupees(order.subtotal)}`,
    `Shipping: ${order.shippingCharge ? rupees(order.shippingCharge) : 'Free'}`,
    `Total: ${rupees(order.total)}`
  );
  if (order.customerName) lines.push(`Name: ${order.customerName}`);
  lines.push('', 'Please share your delivery address and preferred payment method.');
  return lines.join('\n');
};

const notifyAdmin = (order) => {
  const to = process.env.ADMIN_EMAIL;
  if (!to || !emailService.isConfigured()) return;
  const rows = order.items.map((i) => `<li>${escapeHtml(i.name)} ×${i.qty} — ${rupees(i.lineTotal)}</li>`).join('');
  emailService
    .send({
      to,
      subject: `New WhatsApp order ${order.code} — ${rupees(order.total)}`,
      html: `<p>A customer started a WhatsApp order. Check WhatsApp to confirm it.</p><ul>${rows}</ul><p>Total: <strong>${rupees(order.total)}</strong>${order.customerName ? `<br>Customer: ${escapeHtml(order.customerName)}` : ''}</p>`,
    })
    .catch((err) => console.error('[WhatsApp order] admin email failed:', err.message));
};

const nextSeq = async () => {
  const last = await WhatsappOrder.findOne({}, { seq: 1 }).sort({ seq: -1 }).lean();
  return last ? last.seq + 1 : 1;
};

// POST /v1/public/whatsapp-order — logs the bag and returns the message to send.
const create = async (req, res, next) => {
  try {
    // Merge duplicate lines so a product is listed once.
    const qtyById = new Map();
    req.body.items.forEach(({ productId, qty }) => qtyById.set(productId, Math.min(10, (qtyById.get(productId) || 0) + qty)));

    const products = await Product.find({ _id: { $in: [...qtyById.keys()] }, isActive: true, inStock: true }).lean();
    if (products.length !== qtyById.size) {
      throw new ApiError(httpStatus.BAD_REQUEST, 'Some sarees in your bag are no longer available. Please refresh your bag.');
    }
    await inventory.assertAvailable([...qtyById].map(([product, qty]) => ({ product, qty })));
    const byId = new Map(products.map((p) => [String(p._id), p]));

    // Prices always come from the catalogue, never from the client.
    const items = [...qtyById].map(([id, qty]) => {
      const p = byId.get(id);
      return { product: p._id, name: p.name, image: p.images?.[0] || '', price: p.price, qty, lineTotal: p.price * qty };
    });
    const subtotal = items.reduce((sum, i) => sum + i.lineTotal, 0);
    const shippingCharge = subtotal >= FREE_SHIPPING_ABOVE ? 0 : SHIPPING_FEE;

    let order;
    for (let attempt = 0; !order; attempt += 1) {
      const seq = await nextSeq();
      try {
        order = await WhatsappOrder.create({
          seq,
          code: `WA-${1000 + seq}`,
          user: req.user?._id,
          items,
          subtotal,
          shippingCharge,
          total: subtotal + shippingCharge,
          customerName: req.user?.name || '',
          customerPhone: req.user?.phone || '',
        });
      } catch (err) {
        // Two orders raced for the same number; take the next one.
        if (err.code !== 11000 || attempt >= 4) throw err;
      }
    }

    notifyAdmin(order);
    res.status(httpStatus.CREATED).json({ success: true, data: { code: order.code, message: buildMessage(order) } });
  } catch (err) { next(err); }
};

// GET /v1/admin/whatsapp-orders
const adminList = async (req, res, next) => {
  try {
    const { status, search, page = 1, limit = 20 } = req.query;
    const filter = {};
    if (status) filter.status = status;
    const digits = String(search || '').replace(/\D/g, '');
    if (digits) filter.code = { $regex: `^WA-${digits}` };
    const result = await paginate(WhatsappOrder, filter, { page, limit, populate: { path: 'user', select: 'name email phone' } });
    res.json({ success: true, ...result });
  } catch (err) { next(err); }
};

// PATCH /v1/admin/whatsapp-orders/:id
const adminUpdate = async (req, res, next) => {
  try {
    const { restock, ...changes } = req.body;
    const current = await WhatsappOrder.findById(req.params.id).lean();
    if (!current) throw new ApiError(httpStatus.NOT_FOUND, 'WhatsApp order not found');

    // Confirming takes the pieces out of stock. Check first, so staff can tell the customer
    // before anything changes; nothing is taken out unless every saree has enough.
    const confirming = ACTIVE_STATUSES.includes(changes.status) && !current.stockDeducted;
    if (confirming) {
      await inventory.assertAvailable(current.items.map((i) => ({ product: i.product, qty: i.qty })), { status: httpStatus.CONFLICT });
    }

    if (Object.keys(changes).length) {
      await WhatsappOrder.updateOne({ _id: current._id }, { $set: changes }, { runValidators: true });
    }
    if (changes.status === 'cancelled') {
      await inventory.returnForOrder('whatsappOrder', current._id, { restock: restock !== false, userId: req.user._id });
    } else if (confirming) {
      await inventory.deductForOrder('whatsappOrder', current._id, { userId: req.user._id });
    }

    const order = await WhatsappOrder.findById(current._id).populate('user', 'name email phone').lean();
    res.json({ success: true, data: order });
  } catch (err) { next(err); }
};

module.exports = { create, adminList, adminUpdate, validation };
