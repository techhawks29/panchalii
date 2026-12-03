/** Suppliers and purchase bills. Recording a bill adds its pieces to stock at their landed cost. */
const httpStatus = require('http-status');
const Joi = require('joi');
const slugify = require('slugify');
const Product = require('../models/product.model');
const Category = require('../models/category.model');
const Supplier = require('../models/supplier.model');
const Purchase = require('../models/purchase.model');
const inventory = require('../services/inventory.service');
const { paginate } = require('../utils/paginate');
const ApiError = require('../utils/ApiError');

const objectId = Joi.string().hex().length(24);
const isoDay = Joi.string().pattern(/^\d{4}-\d{2}-\d{2}$/);
const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const round2 = (n) => Math.round(n * 100) / 100;

const supplierFields = {
  name: Joi.string().trim().min(1).max(120),
  phone: Joi.string().trim().max(20).allow(''),
  city: Joi.string().trim().max(60).allow(''),
  gstin: Joi.string().trim().max(15).allow(''),
  notes: Joi.string().trim().max(500).allow(''),
};

const validation = {
  supplierList: { query: Joi.object({ search: Joi.string().max(100).allow(''), all: Joi.boolean() }) },
  supplierCreate: { body: Joi.object({ ...supplierFields, name: supplierFields.name.required() }) },
  supplierUpdate: {
    params: Joi.object({ id: objectId.required() }),
    body: Joi.object({ ...supplierFields, isActive: Joi.boolean() }).min(1),
  },
  list: {
    query: Joi.object({
      search: Joi.string().max(100).allow(''),
      supplier: objectId.allow(''),
      from: isoDay.allow(''),
      to: isoDay.allow(''),
      page: Joi.number().integer().min(1),
      limit: Joi.number().integer().min(1).max(100),
    }),
  },
  detail: { params: Joi.object({ id: objectId.required() }) },
  create: {
    body: Joi.object({
      supplierId: objectId.allow(null, ''),
      billNumber: Joi.string().trim().max(60).allow(''),
      billDate: isoDay.required(),
      gstClaimable: Joi.boolean().required(),
      freight: Joi.number().min(0).max(10000000),
      notes: Joi.string().trim().max(1000).allow(''),
      billImages: Joi.array().max(10).items(Joi.string().uri()),
      items: Joi.array()
        .min(1)
        .max(200)
        .items(
          Joi.object({
            productId: objectId,
            newProduct: Joi.object({
              name: Joi.string().trim().min(2).max(200).required(),
              categoryId: objectId.required(),
              price: Joi.number().min(0).max(10000000).required(),
              mrp: Joi.number().min(0).max(10000000).allow(null),
            }),
            qty: Joi.number().integer().min(1).max(10000).required(),
            unitCost: Joi.number().min(0).max(10000000).required(),
            gstRate: Joi.number().min(0).max(28).required(),
          }).xor('productId', 'newProduct')
        )
        .required(),
    }),
  },
  void: {
    params: Joi.object({ id: objectId.required() }),
    body: Joi.object({ reason: Joi.string().trim().max(300).allow('') }),
  },
};

// ---- Suppliers ----

// GET /v1/admin/inventory/suppliers — with what the store has bought from each.
const listSuppliers = async (req, res, next) => {
  try {
    const { search = '', all } = req.query;
    const filter = String(all) === 'true' ? {} : { isActive: true };
    if (search.trim()) filter.name = new RegExp(escapeRegex(search.trim()), 'i');
    const suppliers = await Supplier.find(filter).collation({ locale: 'en' }).sort({ name: 1 }).limit(500).lean();
    const stats = await Purchase.aggregate([
      { $match: { voidedAt: null, supplier: { $in: suppliers.map((s) => s._id) } } },
      { $group: { _id: '$supplier', bills: { $sum: 1 }, pieces: { $sum: '$pieces' }, spent: { $sum: '$total' }, lastBillDate: { $max: '$billDate' } } },
    ]);
    const byId = new Map(stats.map((s) => [String(s._id), s]));
    res.json({
      success: true,
      data: suppliers.map((s) => {
        const st = byId.get(String(s._id));
        return { ...s, bills: st?.bills || 0, pieces: st?.pieces || 0, spent: st?.spent || 0, lastBillDate: st?.lastBillDate || null };
      }),
    });
  } catch (err) { next(err); }
};

const supplierConflict = (err, name) => (err.code === 11000 ? new ApiError(httpStatus.CONFLICT, `A supplier named “${name}” already exists`) : err);

// POST /v1/admin/inventory/suppliers
const createSupplier = async (req, res, next) => {
  try {
    const supplier = await Supplier.create(req.body);
    res.status(httpStatus.CREATED).json({ success: true, data: supplier });
  } catch (err) { next(supplierConflict(err, req.body.name)); }
};

// PATCH /v1/admin/inventory/suppliers/:id
const updateSupplier = async (req, res, next) => {
  try {
    const supplier = await Supplier.findByIdAndUpdate(req.params.id, { $set: req.body }, { new: true, runValidators: true });
    if (!supplier) throw new ApiError(httpStatus.NOT_FOUND, 'Supplier not found');
    res.json({ success: true, data: supplier });
  } catch (err) { next(supplierConflict(err, req.body.name)); }
};

// ---- Purchases ----

// GET /v1/admin/inventory/purchases
const listPurchases = async (req, res, next) => {
  try {
    const { search = '', supplier, from, to, page = 1, limit = 20 } = req.query;
    const filter = {};
    if (supplier) filter.supplier = supplier;
    if (from || to) {
      filter.billDate = {};
      if (from) filter.billDate.$gte = new Date(`${from}T00:00:00Z`);
      if (to) filter.billDate.$lte = new Date(`${to}T23:59:59.999Z`);
    }
    if (search.trim()) {
      const re = new RegExp(escapeRegex(search.trim()), 'i');
      filter.$or = [{ code: re }, { billNumber: re }, { supplierName: re }, { 'items.name': re }, { 'items.sku': re }];
    }
    const result = await paginate(Purchase, filter, { page, limit, sort: { billDate: -1, createdAt: -1 } });
    res.json({ success: true, ...result });
  } catch (err) { next(err); }
};

// GET /v1/admin/inventory/purchases/:id
const getPurchase = async (req, res, next) => {
  try {
    const purchase = await Purchase.findById(req.params.id)
      .populate('items.product', 'name slug sku images price mrp isActive')
      .populate('supplier', 'name phone city gstin')
      .populate('createdBy', 'name')
      .populate('voidedBy', 'name')
      .lean();
    if (!purchase) throw new ApiError(httpStatus.NOT_FOUND, 'Purchase not found');
    res.json({ success: true, data: purchase });
  } catch (err) { next(err); }
};

// A saree bought for the first time: saved as a draft (hidden from the store) until photos are added.
const createDraftSaree = async ({ name, categoryId, price, mrp }) => {
  let slug = slugify(name, { lower: true, strict: true }) || 'saree';
  if (await Product.exists({ slug })) slug = `${slug}-${Date.now().toString(36)}`;
  return Product.create({
    name,
    slug,
    category: categoryId,
    price,
    mrp: mrp || 0,
    images: [],
    isActive: false,
    sku: await inventory.nextSku(),
  });
};

// POST /v1/admin/inventory/purchases
const createPurchase = async (req, res, next) => {
  const drafts = [];
  try {
    const { supplierId, billNumber = '', billDate, gstClaimable, freight = 0, notes = '', billImages = [], items } = req.body;

    const supplier = supplierId ? await Supplier.findById(supplierId).lean() : null;
    if (supplierId && !supplier) throw new ApiError(httpStatus.BAD_REQUEST, 'Supplier not found');
    if (supplier && billNumber.trim()) {
      const dup = await Purchase.findOne({ supplier: supplier._id, billNumber: billNumber.trim(), voidedAt: null }).select('code').lean();
      if (dup) throw new ApiError(httpStatus.CONFLICT, `Bill ${billNumber.trim()} from ${supplier.name} is already recorded as ${dup.code}`);
    }

    const ids = [...new Set(items.filter((i) => i.productId).map((i) => i.productId))];
    const existing = await Product.find({ _id: { $in: ids } }).select('name sku').lean();
    if (existing.length !== ids.length) throw new ApiError(httpStatus.BAD_REQUEST, 'Some sarees on this bill no longer exist');
    const byId = new Map(existing.map((p) => [String(p._id), p]));

    const categoryIds = [...new Set(items.filter((i) => i.newProduct).map((i) => i.newProduct.categoryId))];
    if (categoryIds.length && (await Category.countDocuments({ _id: { $in: categoryIds } })) !== categoryIds.length) {
      throw new ApiError(httpStatus.BAD_REQUEST, 'Choose a category for each new saree');
    }

    // Freight is shared across the lines by value; GST becomes part of the cost only when it can't be claimed back.
    const subtotal = items.reduce((sum, i) => sum + i.qty * i.unitCost, 0);
    const pieces = items.reduce((sum, i) => sum + i.qty, 0);
    const lines = items.map((i) => {
      const base = i.qty * i.unitCost;
      const freightShare = subtotal > 0 ? (freight * base) / subtotal : (freight * i.qty) / pieces;
      const gstAmount = round2((base * i.gstRate) / 100);
      const landedCost = i.unitCost + freightShare / i.qty + (gstClaimable ? 0 : gstAmount / i.qty);
      return { ...i, freightShare, gstAmount, landedCost };
    });

    for (const line of lines) {
      if (line.newProduct) {
        const draft = await createDraftSaree(line.newProduct);
        drafts.push(draft._id);
        line.product = draft;
      } else {
        line.product = byId.get(String(line.productId));
      }
    }

    const gstTotal = round2(lines.reduce((sum, l) => sum + l.gstAmount, 0));
    const code = await inventory.nextCode('purchase', 'PUR');
    const purchase = await Purchase.create({
      code,
      supplier: supplier?._id,
      supplierName: supplier?.name || '',
      billNumber: billNumber.trim(),
      billDate,
      gstClaimable,
      freight,
      items: lines.map((l) => ({
        product: l.product._id,
        name: l.product.name,
        sku: l.product.sku || '',
        qty: l.qty,
        unitCost: l.unitCost,
        gstRate: l.gstRate,
        gstAmount: l.gstAmount,
        freightShare: l.freightShare,
        landedCost: l.landedCost,
      })),
      pieces,
      subtotal: round2(subtotal),
      gstTotal,
      total: round2(subtotal + gstTotal + freight),
      billImages,
      notes: notes.trim(),
      createdBy: req.user._id,
    });
    drafts.length = 0; // the bill exists now; keep the new sarees even if a stock update below fails

    for (const item of purchase.items) {
      await inventory.move({
        productId: item.product,
        type: 'purchase',
        delta: item.qty,
        unitCost: item.landedCost,
        ref: { kind: 'purchase', id: purchase._id, code },
        userId: req.user._id,
      });
    }
    res.status(httpStatus.CREATED).json({ success: true, data: purchase });
  } catch (err) {
    // Don't leave half-made draft sarees behind when the bill couldn't be saved.
    if (drafts.length) await Product.deleteMany({ _id: { $in: drafts } }).catch(() => {});
    next(err);
  }
};

// POST /v1/admin/inventory/purchases/:id/void — takes the bill's pieces back out of stock.
const voidPurchase = async (req, res, next) => {
  try {
    const purchase = await Purchase.findById(req.params.id).lean();
    if (!purchase) throw new ApiError(httpStatus.NOT_FOUND, 'Purchase not found');
    if (purchase.voidedAt) throw new ApiError(httpStatus.CONFLICT, `${purchase.code} is already voided`);

    const perProduct = new Map();
    purchase.items.forEach((i) => perProduct.set(String(i.product), (perProduct.get(String(i.product)) || 0) + i.qty));
    const products = await Product.find({ _id: { $in: [...perProduct.keys()] } }).select('name +stockCount +stockSetAt').lean();
    for (const p of products) {
      const left = inventory.stockOf(p);
      const added = perProduct.get(String(p._id));
      if (left < added) {
        throw new ApiError(
          httpStatus.CONFLICT,
          `Can’t void: this bill added ${added} of ${p.name}, but only ${left} ${left === 1 ? 'is' : 'are'} in stock now. Record an adjustment instead.`
        );
      }
    }

    // Claim the void first, so a double click can't take the pieces out twice.
    const reason = (req.body.reason || '').trim();
    const voided = await Purchase.findOneAndUpdate(
      { _id: purchase._id, voidedAt: null },
      { $set: { voidedAt: new Date(), voidedBy: req.user._id, voidReason: reason } },
      { new: true }
    ).lean();
    if (!voided) throw new ApiError(httpStatus.CONFLICT, `${purchase.code} is already voided`);

    for (const item of voided.items) {
      await inventory.move({
        productId: item.product,
        type: 'void',
        delta: -item.qty,
        unitCost: item.landedCost,
        ref: { kind: 'purchase', id: voided._id, code: voided.code },
        note: reason,
        userId: req.user._id,
      });
    }
    res.json({ success: true, data: voided });
  } catch (err) { next(err); }
};

module.exports = {
  validation,
  listSuppliers,
  createSupplier,
  updateSupplier,
  listPurchases,
  getPurchase,
  createPurchase,
  voidPurchase,
};
