/**
 * Inventory: the stock list and summary, barcode lookup, adjustments, stock history,
 * settings (including Start tracking), SKUs and the opening-stock import.
 */
const httpStatus = require('http-status');
const Joi = require('joi');
const mongoose = require('mongoose');
const Product = require('../models/product.model');
const StockMovement = require('../models/stockMovement.model');
const InventorySetting = require('../models/inventorySetting.model');
const inventory = require('../services/inventory.service');
const { paginate } = require('../utils/paginate');
const { sendCsv } = require('../utils/csv');
const ApiError = require('../utils/ApiError');

const DAY = 24 * 60 * 60 * 1000;
const FILTERS = ['all', 'low', 'out', 'slow', 'nocost', 'unset', 'draft'];
const SORTS = ['name', 'stock', 'value', 'recent'];

const objectId = Joi.string().hex().length(24);
const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const validation = {
  products: {
    query: Joi.object({
      search: Joi.string().max(100).allow(''),
      filter: Joi.string().valid(...FILTERS),
      category: objectId.allow(''),
      sort: Joi.string().valid(...SORTS),
      page: Joi.number().integer().min(1),
      limit: Joi.number().integer().min(1).max(100),
    }),
  },
  lookup: { query: Joi.object({ code: Joi.string().trim().min(1).max(60).required() }) },
  adjust: {
    body: Joi.object({
      productId: objectId.required(),
      mode: Joi.string().valid('change', 'set').required(),
      qty: Joi.number().integer().min(-100000).max(100000).required(),
      reason: Joi.string().valid(...StockMovement.REASONS).required(),
      note: Joi.string().max(300).allow(''),
    }),
  },
  opening: {
    body: Joi.object({
      productId: objectId.required(),
      qty: Joi.number().integer().min(0).max(100000).required(),
      unitCost: Joi.number().min(0).max(10000000).allow(null),
      lowStockAt: Joi.number().integer().min(0).max(100000).allow(null),
    }),
  },
  history: {
    params: Joi.object({ id: objectId.required() }),
    query: Joi.object({ page: Joi.number().integer().min(1) }),
  },
  settings: {
    body: Joi.object({
      trackingEnabled: Joi.boolean(),
      gstRegistered: Joi.boolean(),
      defaultLowStockAt: Joi.number().integer().min(0).max(1000),
      slowAfterDays: Joi.number().integer().min(7).max(730),
      skuPrefix: Joi.string().trim().pattern(/^[A-Za-z0-9]{1,6}$/).messages({ 'string.pattern.base': 'SKU prefix: up to 6 letters or digits' }),
    }).min(1),
  },
  importRows: {
    body: Joi.object({
      dryRun: Joi.boolean(),
      rows: Joi.array()
        .max(5000)
        .items(Joi.object({
          row: Joi.number().integer(),
          sku: Joi.any(),
          name: Joi.any(),
          qty: Joi.any(),
          unitCost: Joi.any(),
          lowStockAt: Joi.any(),
        }))
        .required(),
    }),
  },
};

const publicSettings = (s) => ({
  trackingEnabled: s.trackingEnabled,
  trackingStartedAt: s.trackingStartedAt,
  gstRegistered: s.gstRegistered,
  defaultLowStockAt: s.defaultLowStockAt,
  slowAfterDays: s.slowAfterDays,
  skuPrefix: s.skuPrefix,
});

/** One stock-list row; the same shape everywhere the admin shows a saree's stock. */
const shapeRow = (p, settings) => {
  const stock = inventory.stockOf(p);
  const avgCost = p.avgCost ?? null;
  const lowAt = inventory.lowLevelOf(p, settings);
  let status = 'ok';
  if (!p.stockSetAt) status = 'unset';
  else if (stock === 0) status = 'out';
  else if (stock <= lowAt) status = 'low';
  return {
    _id: p._id,
    name: p.name,
    slug: p.slug,
    sku: p.sku || '',
    image: p.images?.[0] || '',
    category: p.category?.name ?? p.categoryName ?? '',
    price: p.price,
    mrp: p.mrp || 0,
    isActive: p.isActive,
    inStock: p.inStock,
    stock,
    stockSet: Boolean(p.stockSetAt),
    avgCost,
    lowStockAt: p.lowStockAt ?? null,
    lowAt,
    value: avgCost == null ? null : stock * avgCost,
    margin: avgCost == null || !p.price ? null : (p.price - avgCost) / p.price,
    status,
    lastSoldAt: p.lastSoldAt || null,
    lastPurchasedAt: p.lastPurchasedAt || null,
    stockSetAt: p.stockSetAt || null,
  };
};

// Aggregation stages that work out each saree's real stock, low level and last sale.
const stockStages = (settings) => [
  {
    $addFields: {
      stock: { $cond: [{ $ifNull: ['$stockSetAt', false] }, { $max: [0, { $ifNull: ['$stockCount', 0] }] }, 0] },
      lowAt: { $ifNull: ['$lowStockAt', settings.defaultLowStockAt] },
      sinceSale: { $ifNull: ['$lastSoldAt', '$stockSetAt'] },
    },
  },
  { $addFields: { value: { $multiply: ['$stock', { $ifNull: ['$avgCost', 0] }] } } },
];

const filterMatch = (filter, settings) => {
  const slowBefore = new Date(Date.now() - settings.slowAfterDays * DAY);
  switch (filter) {
    case 'low': return { stock: { $gt: 0 }, $expr: { $lte: ['$stock', '$lowAt'] } };
    case 'out': return { isActive: true, stockSetAt: { $ne: null }, stock: 0 };
    case 'slow': return { stock: { $gt: 0 }, sinceSale: { $lt: slowBefore } };
    case 'nocost': return { stock: { $gt: 0 }, avgCost: null };
    case 'unset': return { isActive: true, stockSetAt: null };
    case 'draft': return { isActive: false };
    default: return {};
  }
};

// GET /v1/admin/inventory/products — the stock list, also used to pick sarees.
const listProducts = async (req, res, next) => {
  try {
    const settings = await inventory.getSettings();
    const { search = '', filter = 'all', category, sort = 'name' } = req.query;
    const page = Number(req.query.page) || 1;
    const limit = Number(req.query.limit) || 25;
    const match = {};
    if (search.trim()) {
      const re = new RegExp(escapeRegex(search.trim()), 'i');
      match.$or = [{ name: re }, { sku: re }];
    }
    if (category) match.category = new mongoose.Types.ObjectId(category);
    const sortStage = { name: { name: 1 }, stock: { stock: 1, name: 1 }, value: { value: -1, name: 1 }, recent: { updatedAt: -1 } }[sort];

    const [result] = await Product.aggregate([
      { $match: match },
      ...stockStages(settings),
      { $match: filterMatch(filter, settings) },
      {
        $facet: {
          data: [
            { $sort: sortStage },
            { $skip: (page - 1) * limit },
            { $limit: limit },
            { $lookup: { from: 'categories', localField: 'category', foreignField: '_id', as: 'cat' } },
            { $addFields: { categoryName: { $first: '$cat.name' } } },
            { $project: { cat: 0, description: 0, details: 0 } },
          ],
          total: [{ $count: 'n' }],
        },
      },
    ]).collation({ locale: 'en', strength: 2 });

    const total = result.total[0]?.n || 0;
    res.json({
      success: true,
      data: result.data.map((p) => shapeRow(p, settings)),
      pagination: { total, page, limit, pages: Math.ceil(total / limit), hasNext: page * limit < total, hasPrev: page > 1 },
    });
  } catch (err) { next(err); }
};

// GET /v1/admin/inventory/summary — figures for the top of the inventory page and the setup steps.
const summary = async (req, res, next) => {
  try {
    const settings = await inventory.getSettings({ fresh: true });
    const slowBefore = new Date(Date.now() - settings.slowAfterDays * DAY);
    const isSet = { $ne: [{ $ifNull: ['$stockSetAt', null] }, null] };
    const hasStock = { $gt: ['$stock', 0] };
    const count = (cond) => ({ $sum: { $cond: [cond, 1, 0] } });

    const [k = {}] = await Product.aggregate([
      ...stockStages(settings),
      {
        $group: {
          _id: null,
          sarees: count(hasStock),
          pieces: { $sum: '$stock' },
          valueAtCost: { $sum: '$value' },
          valueAtPrice: { $sum: { $multiply: ['$stock', '$price'] } },
          lowStock: count({ $and: [hasStock, { $lte: ['$stock', '$lowAt'] }] }),
          soldOut: count({ $and: [{ $eq: ['$isActive', true] }, isSet, { $eq: ['$stock', 0] }] }),
          slow: count({ $and: [hasStock, { $lt: ['$sinceSale', slowBefore] }] }),
          costMissing: count({ $and: [hasStock, { $eq: [{ $ifNull: ['$avgCost', null] }, null] }] }),
          notEntered: count({ $and: [{ $eq: ['$isActive', true] }, { $not: [isSet] }] }),
          withoutSku: count({ $eq: [{ $ifNull: ['$sku', ''] }, ''] }),
          onStore: count({ $eq: ['$isActive', true] }),
        },
      },
    ]);

    const kpis = Object.fromEntries(
      ['sarees', 'pieces', 'valueAtCost', 'valueAtPrice', 'lowStock', 'soldOut', 'slow', 'costMissing', 'notEntered', 'withoutSku', 'onStore'].map((key) => [key, k[key] || 0])
    );
    res.json({ success: true, data: { settings: publicSettings(settings), kpis } });
  } catch (err) { next(err); }
};

// GET /v1/admin/inventory/lookup?code= — find a saree by the SKU on its barcode tag.
const lookup = async (req, res, next) => {
  try {
    const settings = await inventory.getSettings();
    const code = String(req.query.code).trim().toUpperCase();
    const product = await Product.findOne({ sku: code })
      .select(`name slug sku images price mrp isActive inStock category ${inventory.STOCK_FIELDS}`)
      .populate('category', 'name')
      .lean();
    if (!product) throw new ApiError(httpStatus.NOT_FOUND, `No saree has the SKU ${code}`);
    res.json({ success: true, data: shapeRow(product, settings) });
  } catch (err) { next(err); }
};

// POST /v1/admin/inventory/adjust — damaged, lost, gift, sample or a correction.
const adjust = async (req, res, next) => {
  try {
    const { productId, mode, qty, reason, note = '' } = req.body;
    if (mode === 'set' && qty < 0) throw new ApiError(httpStatus.UNPROCESSABLE_ENTITY, 'Stock can’t be below 0');
    if (mode === 'change' && qty === 0) throw new ApiError(httpStatus.UNPROCESSABLE_ENTITY, 'Enter how many pieces to add or remove');
    const product = await Product.findById(productId).select('name +stockCount +stockSetAt').lean();
    if (!product) throw new ApiError(httpStatus.NOT_FOUND, 'Saree not found');
    const current = inventory.stockOf(product);
    if (mode === 'change' && current + qty < 0) {
      throw new ApiError(httpStatus.CONFLICT, `Only ${current} in stock, so you can remove at most ${current}`);
    }
    const result = await inventory.move({
      productId,
      type: 'adjustment',
      ...(mode === 'set' ? { setTo: qty } : { delta: qty }),
      reason,
      note: note.trim(),
      userId: req.user._id,
    });
    res.json({ success: true, data: { stock: result.after, movement: result.movement } });
  } catch (err) { next(err); }
};

// POST /v1/admin/inventory/opening — enter one saree's opening stock and cost. Until tracking starts
// it can be entered again; after that, a saree that has stock changes through purchases, adjustments and counts.
const setOpening = async (req, res, next) => {
  try {
    const settings = await inventory.getSettings({ fresh: true });
    const { productId, qty, unitCost = null, lowStockAt } = req.body;
    const product = await Product.findById(productId).select('name +stockSetAt').lean();
    if (!product) throw new ApiError(httpStatus.NOT_FOUND, 'Saree not found');
    if (settings.trackingEnabled && product.stockSetAt) {
      throw new ApiError(httpStatus.CONFLICT, 'This saree already has stock. Change it with a purchase, an adjustment or a stock count.');
    }
    const result = await inventory.move({
      productId,
      type: 'opening',
      setTo: qty,
      ...(unitCost !== null && { avgCost: unitCost, unitCost }),
      note: 'Opening stock entered by hand',
      userId: req.user._id,
    });
    if (lowStockAt !== undefined) await Product.updateOne({ _id: productId }, { $set: { lowStockAt } });
    res.json({ success: true, data: { stock: result.after, movement: result.movement } });
  } catch (err) { next(err); }
};

// GET /v1/admin/inventory/products/:id/history
const history = async (req, res, next) => {
  try {
    const settings = await inventory.getSettings();
    const product = await Product.findById(req.params.id)
      .select(`name slug sku images price mrp isActive inStock ${inventory.STOCK_FIELDS}`)
      .lean();
    if (!product) throw new ApiError(httpStatus.NOT_FOUND, 'Saree not found');
    const result = await paginate(StockMovement, { product: product._id }, {
      page: req.query.page || 1,
      limit: 30,
      sort: { createdAt: -1, _id: -1 },
      populate: { path: 'user', select: 'name' },
    });
    res.json({ success: true, product: shapeRow(product, settings), ...result });
  } catch (err) { next(err); }
};

// GET /v1/admin/inventory/settings
const getSettings = async (req, res, next) => {
  try {
    res.json({ success: true, data: publicSettings(await inventory.getSettings({ fresh: true })) });
  } catch (err) { next(err); }
};

// Make every saree's in-stock flag follow its stock, and refresh the store for the ones that changed.
const syncInStock = async () => {
  const shouldBeIn = { stockSetAt: { $ne: null }, stockCount: { $gt: 0 } };
  const shouldBeOut = { $or: [{ stockSetAt: null }, { stockCount: { $lte: 0 } }] };
  const changed = await Product.find({ $or: [{ ...shouldBeIn, inStock: { $ne: true } }, { ...shouldBeOut, inStock: { $ne: false } }] })
    .select('slug')
    .lean();
  await Product.updateMany(shouldBeIn, { $set: { inStock: true } });
  await Product.updateMany(shouldBeOut, { $set: { inStock: false } });
  if (changed.length) await inventory.refreshStorefront(changed.map((p) => p.slug));
  return changed.length;
};

// PUT /v1/admin/inventory/settings — also Start tracking.
const updateSettings = async (req, res, next) => {
  try {
    const current = await inventory.getSettings({ fresh: true });
    const changes = { ...req.body };
    if (changes.skuPrefix) changes.skuPrefix = changes.skuPrefix.toUpperCase();
    const starting = changes.trackingEnabled === true && !current.trackingEnabled;
    if (starting) {
      // Tracking makes the store follow real stock, so every saree on the store needs its stock entered first.
      const missing = await Product.countDocuments({ isActive: true, stockSetAt: null });
      if (missing) {
        throw new ApiError(
          httpStatus.CONFLICT,
          `${missing} saree${missing === 1 ? '' : 's'} on the store ${missing === 1 ? 'has' : 'have'} no stock entered yet. Enter ${missing === 1 ? 'its' : 'their'} stock first (0 is fine).`
        );
      }
      changes.trackingStartedAt = new Date();
    }
    const updated = await InventorySetting.findByIdAndUpdate('inventory', { $set: changes }, { new: true, upsert: true, setDefaultsOnInsert: true }).lean();
    inventory.forgetSettings();
    const synced = starting ? await syncInStock() : 0;
    res.json({ success: true, data: publicSettings(updated), synced });
  } catch (err) { next(err); }
};

// POST /v1/admin/inventory/assign-skus — give every saree without a SKU the next one (PCH-00001, …).
const assignSkus = async (req, res, next) => {
  try {
    const products = await Product.find({ $or: [{ sku: { $exists: false } }, { sku: null }, { sku: '' }] })
      .select('_id')
      .sort({ createdAt: 1 })
      .lean();
    for (const p of products) {
      await Product.updateOne({ _id: p._id }, { $set: { sku: await inventory.nextSku() } });
    }
    res.json({ success: true, data: { assigned: products.length } });
  } catch (err) { next(err); }
};

// ---- Opening-stock import (rows read in the browser from an Excel or CSV file) ----

const parseNumber = (value) => {
  if (value == null) return null;
  if (typeof value === 'number') return Number.isFinite(value) ? value : NaN;
  const s = String(value).replace(/[₹,\s]/g, '');
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : NaN;
};

const planImport = async (rows, settings) => {
  const all = await Product.find({}).select(`name sku isActive ${inventory.STOCK_FIELDS}`).lean();
  const bySku = new Map(all.filter((p) => p.sku).map((p) => [p.sku.toUpperCase(), p]));
  const byName = new Map();
  all.forEach((p) => {
    const key = p.name.trim().toLowerCase();
    byName.set(key, [...(byName.get(key) || []), p]);
  });

  const seen = new Set();
  return rows.map((r, i) => {
    const row = {
      row: r.row ?? i + 2,
      sku: String(r.sku ?? '').trim(),
      name: String(r.name ?? '').trim(),
      qty: parseNumber(r.qty),
      unitCost: parseNumber(r.unitCost),
      lowStockAt: parseNumber(r.lowStockAt),
    };
    const fail = (error) => ({ ...row, status: 'error', error });
    if (row.qty === null) return { ...row, status: 'skip' }; // no quantity: leave this saree alone

    let product;
    if (row.sku) {
      product = bySku.get(row.sku.toUpperCase());
      if (!product) return fail(`No saree has the SKU ${row.sku}`);
    } else if (row.name) {
      const matches = byName.get(row.name.toLowerCase()) || [];
      if (!matches.length) return fail('No saree has this name');
      if (matches.length > 1) return fail(`${matches.length} sarees share this name; use the SKU`);
      [product] = matches;
    } else {
      return fail('Give the SKU or the saree name');
    }

    if (!Number.isInteger(row.qty) || row.qty < 0) return fail('Quantity must be a whole number, 0 or more');
    if (Number.isNaN(row.unitCost) || (row.unitCost !== null && row.unitCost < 0)) return fail('Cost must be a number, 0 or more');
    if (Number.isNaN(row.lowStockAt) || (row.lowStockAt !== null && (!Number.isInteger(row.lowStockAt) || row.lowStockAt < 0))) {
      return fail('Low-stock level must be a whole number, 0 or more');
    }
    if (seen.has(String(product._id))) return fail('This saree is in the file more than once');
    seen.add(String(product._id));
    if (settings.trackingEnabled && product.stockSetAt) return fail('Already has stock. Change it with a stock count or an adjustment.');

    return {
      ...row,
      status: 'ok',
      product: { _id: product._id, name: product.name, sku: product.sku || '' },
      currentStock: product.stockSetAt ? inventory.stockOf(product) : null,
      currentCost: product.avgCost ?? null,
    };
  });
};

// POST /v1/admin/inventory/import — preview first (dryRun), then apply. Applies only when no row has an error.
const importStock = async (req, res, next) => {
  try {
    const settings = await inventory.getSettings({ fresh: true });
    const plan = await planImport(req.body.rows, settings);
    const counts = { ok: 0, error: 0, skip: 0 };
    plan.forEach((r) => { counts[r.status] += 1; });

    const apply = req.body.dryRun === false;
    if (!apply) return res.json({ success: true, data: { rows: plan, counts, applied: false } });
    if (counts.error) throw new ApiError(httpStatus.UNPROCESSABLE_ENTITY, `Fix the ${counts.error} row${counts.error === 1 ? '' : 's'} with errors, then import again`);
    if (!counts.ok) throw new ApiError(httpStatus.UNPROCESSABLE_ENTITY, 'No rows have a quantity to import');

    const batch = new mongoose.Types.ObjectId();
    for (const r of plan.filter((x) => x.status === 'ok')) {
      const cost = r.unitCost === null ? {} : { avgCost: r.unitCost, unitCost: r.unitCost };
      await inventory.move({
        productId: r.product._id,
        type: 'opening',
        setTo: r.qty,
        ...cost,
        ref: { kind: 'import', id: batch, code: 'Import' },
        note: `Opening stock from file, row ${r.row}`,
        userId: req.user._id,
      });
      if (r.lowStockAt !== null) await Product.updateOne({ _id: r.product._id }, { $set: { lowStockAt: r.lowStockAt } });
    }
    res.json({ success: true, data: { rows: plan, counts, applied: true } });
  } catch (err) { next(err); }
};

// GET /v1/admin/inventory/import/template — a CSV listing every saree, ready for quantities and costs.
const importTemplate = async (req, res, next) => {
  try {
    const products = await Product.find({}).select('name sku isActive +lowStockAt').collation({ locale: 'en' }).sort({ isActive: -1, name: 1 }).lean();
    sendCsv(res, 'panchalii-opening-stock.csv', [
      { label: 'sku', value: 'sku' },
      { label: 'name', value: 'name' },
      { label: 'qty', value: () => '' },
      { label: 'unit_cost', value: () => '' },
      { label: 'low_stock_at', value: (p) => p.lowStockAt ?? '' },
    ], products);
  } catch (err) { next(err); }
};

module.exports = {
  validation,
  shapeRow,
  listProducts,
  summary,
  lookup,
  adjust,
  setOpening,
  history,
  getSettings,
  updateSettings,
  assignSkus,
  importStock,
  importTemplate,
};
