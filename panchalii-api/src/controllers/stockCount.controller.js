/**
 * Stock counts (stock takes). Each counted line remembers what the books said at that moment;
 * finalizing applies counted − expected, so sales made between counting and finalizing aren't lost.
 */
const httpStatus = require('http-status');
const Joi = require('joi');
const Product = require('../models/product.model');
const StockCount = require('../models/stockCount.model');
const inventory = require('../services/inventory.service');
const { paginate } = require('../utils/paginate');
const ApiError = require('../utils/ApiError');

const objectId = Joi.string().hex().length(24);

const validation = {
  list: { query: Joi.object({ page: Joi.number().integer().min(1) }) },
  create: {
    body: Joi.object({
      name: Joi.string().trim().max(100).allow(''),
      scope: Joi.string().valid('all', 'category', 'empty').required(),
      categoryId: objectId.when('scope', { is: 'category', then: Joi.required(), otherwise: Joi.forbidden() }),
    }),
  },
  detail: { params: Joi.object({ id: objectId.required() }) },
  update: {
    params: Joi.object({ id: objectId.required() }),
    body: Joi.object({
      name: Joi.string().trim().max(100).allow(''),
      lines: Joi.array().max(500).items(Joi.object({
        productId: objectId.required(),
        counted: Joi.number().integer().min(0).max(100000).allow(null), // set the line's count
        add: Joi.number().integer().min(1).max(1000), // or add pieces to it (a scan is 1)
      }).xor('counted', 'add')),
    }).min(1),
  },
};

const todayLabel = () => new Date().toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' });

// GET /v1/admin/inventory/counts
const listCounts = async (req, res, next) => {
  try {
    const result = await paginate(StockCount, {}, { page: req.query.page || 1, limit: 20, sort: { createdAt: -1 }, populate: { path: 'createdBy', select: 'name' } });
    result.data = result.data.map(({ lines, ...c }) => ({
      ...c,
      lineCount: lines.length,
      countedCount: lines.filter((l) => l.counted != null).length,
      differences: lines.filter((l) => l.counted != null && l.counted !== l.expected).length,
    }));
    res.json({ success: true, ...result });
  } catch (err) { next(err); }
};

// POST /v1/admin/inventory/counts — lines for every saree in scope; more can be added by scanning.
const createCount = async (req, res, next) => {
  try {
    const { name, scope, categoryId } = req.body;
    let products = [];
    if (scope !== 'empty') {
      const inScope = scope === 'category' ? { category: categoryId } : {};
      // Sarees on the store, plus hidden ones that still have pieces on the shelf.
      products = await Product.find({
        ...inScope,
        $or: [{ isActive: true }, { stockSetAt: { $ne: null }, stockCount: { $gt: 0 } }],
      })
        .select('name sku')
        .collation({ locale: 'en' })
        .sort({ name: 1 })
        .lean();
    }
    const count = await StockCount.create({
      code: await inventory.nextCode('count', 'CNT'),
      name: name || `Stock count, ${todayLabel()}`,
      lines: products.map((p) => ({ product: p._id, name: p.name, sku: p.sku || '' })),
      createdBy: req.user._id,
    });
    res.status(httpStatus.CREATED).json({ success: true, data: count });
  } catch (err) { next(err); }
};

// GET /v1/admin/inventory/counts/:id — with each saree's current stock and photo.
const getCount = async (req, res, next) => {
  try {
    const count = await StockCount.findById(req.params.id)
      .populate('lines.product', 'name sku images isActive +stockCount +stockSetAt')
      .populate('createdBy', 'name')
      .populate('finalizedBy', 'name')
      .lean();
    if (!count) throw new ApiError(httpStatus.NOT_FOUND, 'Stock count not found');
    count.lines = count.lines.map((l) => ({
      ...l,
      product: l.product?._id || l.product,
      image: l.product?.images?.[0] || '',
      isActive: l.product?.isActive ?? false,
      current: l.product ? inventory.stockOf(l.product) : 0,
      stockSet: Boolean(l.product?.stockSetAt),
    }));
    res.json({ success: true, data: count });
  } catch (err) { next(err); }
};

// Adds pieces to a saree's line inside the database, so scans that arrive together all count.
const addPieces = async (countId, product, add) => {
  await StockCount.updateOne(
    { _id: countId, status: 'draft', 'lines.product': { $ne: product._id } },
    { $push: { lines: { product: product._id, name: product.name, sku: product.sku || '' } } }
  );
  const updated = await StockCount.findOneAndUpdate(
    { _id: countId, status: 'draft' },
    [{
      $set: {
        lines: {
          $map: {
            input: '$lines',
            as: 'l',
            in: {
              $cond: [
                { $eq: ['$$l.product', product._id] },
                {
                  $mergeObjects: ['$$l', {
                    counted: { $add: [{ $ifNull: ['$$l.counted', 0] }, add] },
                    expected: inventory.stockOf(product), // what the books say right now
                    countedAt: new Date(),
                  }],
                },
                '$$l',
              ],
            },
          },
        },
      },
    }],
    { new: true }
  ).lean();
  if (!updated) throw new ApiError(httpStatus.CONFLICT, 'This count is finalized and can’t be changed');
  return updated.lines.find((l) => String(l.product) === String(product._id)).counted;
};

// PATCH /v1/admin/inventory/counts/:id — set counts (null clears one) or add to them; unknown sarees are added.
const updateCount = async (req, res, next) => {
  try {
    const count = await StockCount.findById(req.params.id);
    if (!count) throw new ApiError(httpStatus.NOT_FOUND, 'Stock count not found');
    if (count.status !== 'draft') throw new ApiError(httpStatus.CONFLICT, 'This count is finalized and can’t be changed');
    if (req.body.name !== undefined) count.name = req.body.name;

    const lines = req.body.lines || [];
    const products = await Product.find({ _id: { $in: lines.map((l) => l.productId) } }).select('name sku +stockCount +stockSetAt').lean();
    const byId = new Map(products.map((p) => [String(p._id), p]));
    if (lines.some((l) => !byId.has(l.productId))) throw new ApiError(httpStatus.BAD_REQUEST, 'Saree not found');

    for (const { productId, counted } of lines.filter((l) => l.add === undefined)) {
      const product = byId.get(productId);
      let line = count.lines.find((l) => String(l.product) === productId);
      if (!line) {
        count.lines.push({ product: product._id, name: product.name, sku: product.sku || '' });
        line = count.lines[count.lines.length - 1];
      }
      if (counted === null) {
        line.counted = null;
        line.expected = null;
        line.countedAt = undefined;
      } else {
        line.counted = counted;
        line.expected = inventory.stockOf(product); // what the books say right now
        line.countedAt = new Date();
      }
    }
    if (count.isModified()) await count.save();

    const added = [];
    for (const { productId, add } of lines.filter((l) => l.add !== undefined)) {
      added.push({ productId, counted: await addPieces(count._id, byId.get(productId), add) });
    }
    const { lines: saved } = await StockCount.findById(count._id).select('lines.product').lean();
    res.json({ success: true, data: { _id: count._id, status: count.status, name: count.name, lineCount: saved.length, added } });
  } catch (err) { next(err); }
};

// POST /v1/admin/inventory/counts/:id/finalize
const finalizeCount = async (req, res, next) => {
  try {
    const count = await StockCount.findOneAndUpdate(
      { _id: req.params.id, status: 'draft' },
      { $set: { status: 'final', finalizedAt: new Date(), finalizedBy: req.user._id } },
      { new: true }
    ).lean();
    if (!count) throw new ApiError(httpStatus.CONFLICT, 'This count was already finalized, or doesn’t exist');

    const counted = count.lines.filter((l) => l.counted != null);
    const products = await Product.find({ _id: { $in: counted.map((l) => l.product) } }).select('+stockSetAt').lean();
    const setIds = new Set(products.filter((p) => p.stockSetAt).map((p) => String(p._id)));
    const exists = new Set(products.map((p) => String(p._id)));

    let changed = 0;
    let net = 0;
    for (const line of counted) {
      if (!exists.has(String(line.product))) continue;
      const delta = line.counted - (line.expected ?? 0);
      // A saree whose stock was never entered gets a row even at 0, so its stock counts as entered.
      if (delta === 0 && setIds.has(String(line.product))) continue;
      await inventory.move({
        productId: line.product,
        type: 'count',
        delta,
        ref: { kind: 'count', id: count._id, code: count.code },
        note: `Counted ${line.counted}; the books said ${line.expected ?? 0}`,
        userId: req.user._id,
      });
      if (delta) changed += 1;
      net += delta;
    }
    res.json({ success: true, data: { code: count.code, counted: counted.length, changed, net } });
  } catch (err) { next(err); }
};

// DELETE /v1/admin/inventory/counts/:id — drafts only.
const deleteCount = async (req, res, next) => {
  try {
    const { deletedCount } = await StockCount.deleteOne({ _id: req.params.id, status: 'draft' });
    if (!deletedCount) throw new ApiError(httpStatus.CONFLICT, 'Only a draft count can be deleted');
    res.json({ success: true });
  } catch (err) { next(err); }
};

module.exports = { validation, listCounts, createCount, getCount, updateCount, finalizeCount, deleteCount };
