/**
 * Stock engine. Every change to a saree's stock goes through move(): it updates the product with
 * a compare-and-set, so two changes at the same moment can't overwrite each other, and writes a
 * StockMovement row, which is the stock history.
 *
 * Costing is weighted average (AS 2 allows weighted average or FIFO): avgCost is the landed cost
 * per piece, unrounded. Sales leave at the average of the moment, which gives cost of goods sold.
 *
 * Nothing is enforced or deducted while the inventory setting `trackingEnabled` is off.
 */
const httpStatus = require('http-status');
const Product = require('../models/product.model');
const Order = require('../models/order.model');
const WhatsappOrder = require('../models/whatsappOrder.model');
const StockMovement = require('../models/stockMovement.model');
const InventorySetting = require('../models/inventorySetting.model');
const Counter = require('../models/counter.model');
const config = require('../config/config');
const redis = require('../config/redis');
const emailService = require('./email.service');
const { revalidateStorefront } = require('./storefront.service');
const ApiError = require('../utils/ApiError');

// Admin-only product fields; add to a query's select() wherever stock is needed.
const STOCK_FIELDS = '+stockCount +avgCost +stockSetAt +lowStockAt +lastPurchasedAt +lastSoldAt';

// Stock-in that changes the average cost. Pieces found by an adjustment or a count come in at the current average.
const COSTED_STOCK_IN = new Set(['opening', 'purchase', 'return']);

// ---- Settings: one document, cached for a few seconds ----
let cachedSettings = null;
let cachedAt = 0;

const loadSettings = async () => {
  const found = await InventorySetting.findById('inventory').lean();
  if (found) return found;
  try {
    return (await InventorySetting.create({ _id: 'inventory' })).toObject();
  } catch (err) {
    if (err.code === 11000) return InventorySetting.findById('inventory').lean();
    throw err;
  }
};

const getSettings = async ({ fresh = false } = {}) => {
  if (fresh || !cachedSettings || Date.now() - cachedAt > 15_000) {
    cachedSettings = await loadSettings();
    cachedAt = Date.now();
  }
  return cachedSettings;
};

const forgetSettings = () => { cachedSettings = null; };

// ---- Helpers ----

// Until a saree's first movement, stockCount is a leftover default (it used to be 1), not a count.
const stockOf = (p) => (p && p.stockSetAt ? Math.max(0, p.stockCount || 0) : 0);

const lowLevelOf = (p, settings) => (p.lowStockAt ?? settings.defaultLowStockAt);

const escapeHtml = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const nextCode = async (name, prefix) => `${prefix}-${1000 + (await Counter.next(name))}`;

const nextSku = async () => {
  const { skuPrefix } = await getSettings();
  for (;;) {
    const sku = `${skuPrefix || 'PCH'}-${String(await Counter.next('sku')).padStart(5, '0')}`;
    if (!(await Product.exists({ sku }))) return sku;
  }
};

/** Clear the store's product cache and rebuild its pages, after a saree sells out or comes back. */
const refreshStorefront = async (slugs = []) => {
  await redis.delByPattern('cache:/v1/public/products*').catch(() => {});
  revalidateStorefront(['/', '/shop', ...slugs.map((s) => `/shop/${s}`)]);
};

// Best effort. Without an email provider: skipped in production, logged by the email stub in development.
const notifyAdmin = (subject, html) => {
  const to = process.env.ADMIN_EMAIL;
  if (!to || (!emailService.isConfigured() && config.env === 'production')) return;
  emailService.send({ to, subject, html }).catch((err) => console.error('[inventory] admin email failed:', err.message));
};

const alertLowStock = (p, before, after, settings) => {
  const level = lowLevelOf(p, settings);
  const crossed = after === 0 ? before > 0 : before > level && after <= level;
  if (!crossed) return;
  const name = escapeHtml(p.name);
  if (after === 0) notifyAdmin(`Sold out: ${p.name}`, `<p><strong>${name}</strong> just sold its last piece and now shows as sold out on the store.</p>`);
  else notifyAdmin(`Low stock: ${p.name} (${after} left)`, `<p>Only <strong>${after}</strong> left of <strong>${name}</strong>. Time to reorder?</p>`);
};

// ---- The engine ----

/**
 * Apply one stock change and record it. Give `delta` (signed) or `setTo` (absolute).
 * Stock never goes below 0: a deduction larger than the stock takes what's there and
 * reports the rest as `short`.
 *
 * unitCost: cost per piece of the pieces moving (purchases: landed cost; returns: the cost
 *   they left at). Defaults to the current average.
 * avgCost: opening stock only; sets the average outright (null = not known).
 */
const move = async ({ productId, type, delta = 0, setTo, unitCost, unitPrice = null, avgCost, ref, reason = '', note = '', userId } = {}) => {
  const settings = await getSettings();

  for (let attempt = 0; attempt < 8; attempt += 1) {
    const p = await Product.findById(productId).select(`name slug isActive inStock ${STOCK_FIELDS}`).lean();
    if (!p) throw new ApiError(httpStatus.NOT_FOUND, 'Saree not found');

    const before = stockOf(p);
    const oldAvg = p.avgCost ?? null;
    let after = setTo != null ? setTo : before + delta;
    let short = 0;
    if (after < 0) {
      short = -after;
      after = 0;
    }
    const applied = after - before;
    const cost = unitCost !== undefined ? unitCost : oldAvg;

    let newAvg = oldAvg;
    if (avgCost !== undefined) {
      newAvg = avgCost;
    } else if (applied > 0 && COSTED_STOCK_IN.has(type) && cost != null) {
      // Weighted average; with no stock (or no known cost) the incoming cost becomes the average.
      newAvg = oldAvg == null || before === 0 ? cost : (before * oldAvg + applied * cost) / (before + applied);
    } else if (type === 'void' && applied < 0 && oldAvg != null && cost != null) {
      // Take the voided pieces out at the cost they came in at. Keep the average if that would leave nothing or a negative.
      const left = before + applied;
      const reversed = left > 0 ? (before * oldAvg + applied * cost) / left : null;
      if (reversed != null && reversed >= 0) newAvg = reversed;
    }

    const now = new Date();
    const set = { stockCount: after, avgCost: newAvg, stockSetAt: p.stockSetAt || now };
    if (settings.trackingEnabled) set.inStock = after > 0;
    if (type === 'purchase') set.lastPurchasedAt = now;
    if (type === 'sale' && applied < 0) set.lastSoldAt = now;

    // Compare-and-set: apply only if the stock hasn't changed since we read it; otherwise read again.
    const { matchedCount } = await Product.updateOne(
      { _id: p._id, stockCount: p.stockCount ?? null, avgCost: oldAvg, stockSetAt: p.stockSetAt ?? null },
      { $set: set }
    );
    if (!matchedCount) continue;

    const movement = await StockMovement.create({
      product: p._id,
      type,
      qty: applied,
      short,
      unitCost: cost ?? null,
      unitPrice,
      stockBefore: before,
      stockAfter: after,
      avgCostAfter: newAvg,
      ref,
      reason,
      note,
      user: userId,
    });

    if (settings.trackingEnabled && p.inStock !== after > 0) await refreshStorefront([p.slug]);
    if (type === 'sale' && applied < 0) alertLowStock(p, before, after, settings);

    return { product: { ...p, ...set }, movement, before, after, applied, short };
  }
  throw new ApiError(httpStatus.CONFLICT, 'Stock for this saree is changing right now. Please try again.');
};

/**
 * Refuse quantities above stock, e.g. "Only 1 left of …". Does nothing while tracking is off.
 * It reads stock itself, so a caller can't skip the check by forgetting to select the stock fields.
 * lines: [{ product, qty }]
 */
const assertAvailable = async (lines, { status = httpStatus.BAD_REQUEST } = {}) => {
  const settings = await getSettings();
  if (!settings.trackingEnabled || !lines.length) return;
  const wanted = new Map();
  lines.forEach(({ product, qty }) => wanted.set(String(product), (wanted.get(String(product)) || 0) + qty));
  const products = await Product.find({ _id: { $in: [...wanted.keys()] } }).select('name +stockCount +stockSetAt').lean();
  for (const p of products) {
    const left = stockOf(p);
    if (wanted.get(String(p._id)) > left) {
      throw new ApiError(status, left ? `Only ${left} left of ${p.name}` : `${p.name} is sold out`);
    }
  }
};

// ---- Orders ----

const ORDER_MODELS = { order: Order, whatsappOrder: WhatsappOrder };
const orderCode = (kind, order) => (kind === 'order' ? order.orderNumber : order.code);

/**
 * Take an order's pieces out of stock, once (a paid web order, a confirmed WhatsApp order).
 * Pieces stock didn't have are saved on the order as stockShort and emailed to the admin.
 */
const deductForOrder = async (kind, orderId, { userId } = {}) => {
  const settings = await getSettings();
  if (!settings.trackingEnabled) return null;
  const Model = ORDER_MODELS[kind];
  const order = await Model.findOneAndUpdate({ _id: orderId, stockDeducted: { $ne: true } }, { $set: { stockDeducted: true } }, { new: true }).lean();
  if (!order) return null; // already taken out

  const code = orderCode(kind, order);
  const ref = { kind, id: order._id, code };
  const short = [];
  for (const item of order.items) {
    try {
      const result = await move({ productId: item.product, type: 'sale', delta: -item.qty, unitPrice: item.price, ref, userId });
      if (result.short) short.push({ product: item.product, name: item.name, qty: result.short });
    } catch (err) {
      console.error(`[inventory] couldn't take ${item.name} out of stock for ${code}:`, err.message);
      short.push({ product: item.product, name: item.name, qty: item.qty });
    }
  }

  if (short.length) {
    const list = short.map((s) => `${s.name} (${s.qty} short)`).join(', ');
    const update = { $set: { stockShort: short } };
    if (kind === 'order') update.$push = { timeline: { status: order.status, note: `Not enough stock: ${list}. Contact the customer.`, at: new Date() } };
    await Model.updateOne({ _id: order._id }, update);
    notifyAdmin(
      `Not enough stock for order ${code}`,
      `<p>Order <strong>${escapeHtml(code)}</strong> ${kind === 'order' ? 'was paid' : 'was confirmed'}, but stock ran out for:</p><ul>${short
        .map((s) => `<li>${escapeHtml(s.name)}: ${s.qty} short</li>`)
        .join('')}</ul><p>Contact the customer to offer a replacement or a refund.</p>`
    );
  }
  return { order, short };
};

/**
 * Put an order's pieces back after a cancel or refund, once. Pieces return at the cost they left at.
 * With restock off (a damaged return), the return is recorded and the pieces written off as damaged,
 * so the profit report loses the sale and the loss shows as a write-off.
 */
const returnForOrder = async (kind, orderId, { restock = true, userId } = {}) => {
  const Model = ORDER_MODELS[kind];
  const order = await Model.findOneAndUpdate({ _id: orderId, stockDeducted: true }, { $set: { stockDeducted: false, stockShort: [] } }, { new: true }).lean();
  if (!order) return null; // nothing was taken out

  const ref = { kind, id: order._id, code: orderCode(kind, order) };
  // What's still out for this order, per saree (an order can be cancelled and confirmed again).
  const rows = await StockMovement.find({ 'ref.id': order._id, type: { $in: ['sale', 'return'] } }).sort({ createdAt: 1 }).lean();
  const out = new Map();
  for (const r of rows) {
    const key = String(r.product);
    const entry = out.get(key) || { qty: 0, unitCost: null, unitPrice: null };
    entry.qty -= r.qty;
    if (r.type === 'sale' && r.qty < 0) Object.assign(entry, { unitCost: r.unitCost, unitPrice: r.unitPrice });
    out.set(key, entry);
  }

  for (const [productId, { qty, unitCost, unitPrice }] of out) {
    if (qty <= 0) continue;
    await move({ productId, type: 'return', delta: qty, unitCost, unitPrice, ref, userId, note: restock ? '' : 'Not put back in stock' });
    if (!restock) await move({ productId, type: 'adjustment', delta: -qty, reason: 'damaged', ref, userId, note: `Not put back in stock after the order was ${order.status}` });
  }
  return { order };
};

module.exports = {
  STOCK_FIELDS,
  getSettings,
  forgetSettings,
  stockOf,
  lowLevelOf,
  nextSku,
  nextCode,
  refreshStorefront,
  move,
  assertAvailable,
  deductForOrder,
  returnForOrder,
};
