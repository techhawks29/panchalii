/**
 * Inventory reports: stock value, purchases (with GST for the accountant), profit, slow movers.
 * Each also downloads as CSV (?format=csv).
 */
const Joi = require('joi');
const Product = require('../models/product.model');
const Purchase = require('../models/purchase.model');
const StockMovement = require('../models/stockMovement.model');
const inventory = require('../services/inventory.service');
const { sendCsv } = require('../utils/csv');

const DAY = 24 * 60 * 60 * 1000;
const isoDay = Joi.string().pattern(/^\d{4}-\d{2}-\d{2}$/);
const format = Joi.string().valid('json', 'csv');

const validation = {
  valuation: { query: Joi.object({ format }) },
  ranged: { query: Joi.object({ from: isoDay.allow(''), to: isoDay.allow(''), format }) },
  slow: { query: Joi.object({ days: Joi.number().integer().min(7).max(730), format }) },
};

// Dates are Indian days: a sale at 1 am IST counts on that day, not the UTC day before.
const istDay = (date = new Date()) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(date);
const defaultRange = ({ from, to }) => {
  const today = istDay();
  return { from: from || `${today.slice(0, 8)}01`, to: to || today };
};
const istRange = ({ from, to }) => ({ $gte: new Date(`${from}T00:00:00+05:30`), $lte: new Date(`${to}T23:59:59.999+05:30`) });
// Bill dates are stored as UTC midnight of the date on the bill.
const billDateRange = ({ from, to }) => ({ $gte: new Date(`${from}T00:00:00Z`), $lte: new Date(`${to}T23:59:59.999Z`) });

const sum = (rows, key) => rows.reduce((s, r) => s + (r[key] || 0), 0);
const pct = (n) => (n == null ? '' : `${Math.round(n * 1000) / 10}%`);

// GET /v1/admin/inventory/reports/valuation — what the stock on hand is worth.
const valuation = async (req, res, next) => {
  try {
    const products = await Product.find({ stockSetAt: { $ne: null }, stockCount: { $gt: 0 } })
      .select(`name sku price isActive category ${inventory.STOCK_FIELDS}`)
      .populate('category', 'name')
      .collation({ locale: 'en' })
      .sort({ name: 1 })
      .lean();
    const rows = products.map((p) => {
      const stock = inventory.stockOf(p);
      const avgCost = p.avgCost ?? null;
      return {
        _id: p._id,
        sku: p.sku || '',
        name: p.name,
        category: p.category?.name || '',
        isActive: p.isActive,
        stock,
        avgCost,
        valueAtCost: avgCost == null ? null : stock * avgCost,
        price: p.price,
        valueAtPrice: stock * p.price,
        margin: avgCost == null || !p.price ? null : (p.price - avgCost) / p.price,
      };
    });
    const totals = {
      sarees: rows.length,
      pieces: sum(rows, 'stock'),
      valueAtCost: sum(rows, 'valueAtCost'),
      valueAtPrice: sum(rows, 'valueAtPrice'),
      costMissing: rows.filter((r) => r.avgCost == null).length,
    };
    if (req.query.format === 'csv') {
      return sendCsv(res, `stock-value-${istDay()}.csv`, [
        { label: 'SKU', value: 'sku' },
        { label: 'Saree', value: 'name' },
        { label: 'Category', value: 'category' },
        { label: 'On store', value: (r) => (r.isActive ? 'Yes' : 'No') },
        { label: 'Pieces', value: 'stock' },
        { label: 'Average cost (₹)', value: (r) => r.avgCost ?? 'Cost missing' },
        { label: 'Value at cost (₹)', value: 'valueAtCost' },
        { label: 'Selling price (₹)', value: 'price' },
        { label: 'Value at price (₹)', value: 'valueAtPrice' },
        { label: 'Margin', value: (r) => pct(r.margin) },
      ], rows);
    }
    res.json({ success: true, data: { rows, totals } });
  } catch (err) { next(err); }
};

// GET /v1/admin/inventory/reports/purchases?from&to — bills in the period, GST by rate and by supplier.
const purchases = async (req, res, next) => {
  try {
    const range = defaultRange(req.query);
    const bills = await Purchase.find({ voidedAt: null, billDate: billDateRange(range) }).sort({ billDate: 1, createdAt: 1 }).lean();
    const rows = bills.map((b) => ({
      _id: b._id,
      billDate: b.billDate,
      code: b.code,
      supplier: b.supplierName || '—',
      billNumber: b.billNumber,
      pieces: b.pieces,
      subtotal: b.subtotal,
      gstTotal: b.gstTotal,
      freight: b.freight,
      total: b.total,
      gstClaimable: b.gstClaimable,
    }));

    const byRate = new Map();
    const bySupplier = new Map();
    bills.forEach((b) => {
      b.items.forEach((i) => {
        const r = byRate.get(i.gstRate) || { rate: i.gstRate, taxable: 0, gst: 0 };
        r.taxable += i.qty * i.unitCost;
        r.gst += i.gstAmount;
        byRate.set(i.gstRate, r);
      });
      const key = b.supplierName || '—';
      const s = bySupplier.get(key) || { supplier: key, bills: 0, pieces: 0, total: 0 };
      s.bills += 1;
      s.pieces += b.pieces;
      s.total += b.total;
      bySupplier.set(key, s);
    });

    const totals = {
      bills: rows.length,
      pieces: sum(rows, 'pieces'),
      subtotal: sum(rows, 'subtotal'),
      gstTotal: sum(rows, 'gstTotal'),
      gstClaimable: sum(rows.filter((r) => r.gstClaimable), 'gstTotal'),
      freight: sum(rows, 'freight'),
      total: sum(rows, 'total'),
    };
    if (req.query.format === 'csv') {
      return sendCsv(res, `purchases-${range.from}-to-${range.to}.csv`, [
        { label: 'Bill date', value: (r) => r.billDate.toISOString().slice(0, 10) },
        { label: 'Purchase', value: 'code' },
        { label: 'Supplier', value: 'supplier' },
        { label: 'Bill number', value: 'billNumber' },
        { label: 'Pieces', value: 'pieces' },
        { label: 'Before GST (₹)', value: 'subtotal' },
        { label: 'GST (₹)', value: 'gstTotal' },
        { label: 'Freight (₹)', value: 'freight' },
        { label: 'Total (₹)', value: 'total' },
        { label: 'GST claimable', value: (r) => (r.gstClaimable ? 'Yes' : 'No') },
      ], rows);
    }
    res.json({
      success: true,
      data: {
        range,
        rows,
        totals,
        byRate: [...byRate.values()].sort((a, b) => a.rate - b.rate),
        bySupplier: [...bySupplier.values()].sort((a, b) => b.total - a.total),
      },
    });
  } catch (err) { next(err); }
};

// GET /v1/admin/inventory/reports/profit?from&to — from each sale's price and the cost it left stock at.
const profit = async (req, res, next) => {
  try {
    const range = defaultRange(req.query);
    const createdAt = istRange(range);
    const out = { $multiply: ['$qty', -1] }; // sales are negative rows, returns positive
    const grouped = await StockMovement.aggregate([
      { $match: { type: { $in: ['sale', 'return'] }, createdAt } },
      {
        $group: {
          _id: '$product',
          sold: { $sum: out },
          revenue: { $sum: { $multiply: [out, { $ifNull: ['$unitPrice', 0] }] } },
          cost: { $sum: { $multiply: [out, { $ifNull: ['$unitCost', 0] }] } },
          costMissing: { $sum: { $cond: [{ $eq: [{ $ifNull: ['$unitCost', null] }, null] }, out, 0] } },
        },
      },
      { $lookup: { from: 'products', localField: '_id', foreignField: '_id', as: 'p' } },
      { $addFields: { name: { $first: '$p.name' }, sku: { $first: '$p.sku' } } },
      { $project: { p: 0 } },
      { $sort: { revenue: -1 } },
    ]);
    const rows = grouped.map((g) => ({
      ...g,
      profit: g.revenue - g.cost,
      margin: g.revenue ? (g.revenue - g.cost) / g.revenue : null,
    }));

    // Pieces written off (damaged, lost, gifts, samples, shortages found by a count), at cost.
    const writeOffs = await StockMovement.aggregate([
      { $match: { type: { $in: ['adjustment', 'count'] }, qty: { $lt: 0 }, createdAt } },
      {
        $group: {
          _id: { $cond: [{ $eq: ['$type', 'count'] }, 'count', '$reason'] },
          pieces: { $sum: out },
          cost: { $sum: { $multiply: [out, { $ifNull: ['$unitCost', 0] }] } },
        },
      },
      { $sort: { cost: -1 } },
    ]);

    const totals = {
      sold: sum(rows, 'sold'),
      revenue: sum(rows, 'revenue'),
      cost: sum(rows, 'cost'),
      profit: sum(rows, 'profit'),
      costMissing: sum(rows, 'costMissing'),
      writeOffCost: sum(writeOffs, 'cost'),
    };
    totals.margin = totals.revenue ? totals.profit / totals.revenue : null;

    if (req.query.format === 'csv') {
      return sendCsv(res, `profit-${range.from}-to-${range.to}.csv`, [
        { label: 'SKU', value: 'sku' },
        { label: 'Saree', value: 'name' },
        { label: 'Pieces sold', value: 'sold' },
        { label: 'Sales (₹)', value: 'revenue' },
        { label: 'Cost (₹)', value: 'cost' },
        { label: 'Profit (₹)', value: 'profit' },
        { label: 'Margin', value: (r) => pct(r.margin) },
        { label: 'Pieces without a cost', value: 'costMissing' },
      ], rows);
    }
    res.json({ success: true, data: { range, rows, totals, writeOffs: writeOffs.map((w) => ({ reason: w._id || 'other', pieces: w.pieces, cost: w.cost })) } });
  } catch (err) { next(err); }
};

// GET /v1/admin/inventory/reports/slow?days= — stock with no sale in that many days.
const slow = async (req, res, next) => {
  try {
    const settings = await inventory.getSettings();
    const days = Number(req.query.days) || settings.slowAfterDays;
    const cutoff = Date.now() - days * DAY;
    const products = await Product.find({ stockSetAt: { $ne: null }, stockCount: { $gt: 0 } })
      .select(`name sku price isActive ${inventory.STOCK_FIELDS}`)
      .lean();
    const rows = products
      .map((p) => {
        const stock = inventory.stockOf(p);
        const since = p.lastSoldAt || p.stockSetAt;
        return {
          _id: p._id,
          sku: p.sku || '',
          name: p.name,
          isActive: p.isActive,
          stock,
          avgCost: p.avgCost ?? null,
          valueAtCost: p.avgCost == null ? null : stock * p.avgCost,
          price: p.price,
          lastSoldAt: p.lastSoldAt || null,
          daysSince: Math.floor((Date.now() - new Date(since).getTime()) / DAY),
          sinceTime: new Date(since).getTime(),
        };
      })
      .filter((r) => r.sinceTime < cutoff)
      .sort((a, b) => a.sinceTime - b.sinceTime)
      .map(({ sinceTime, ...r }) => r);
    const totals = { sarees: rows.length, pieces: sum(rows, 'stock'), valueAtCost: sum(rows, 'valueAtCost') };
    if (req.query.format === 'csv') {
      return sendCsv(res, `slow-stock-${days}-days-${istDay()}.csv`, [
        { label: 'SKU', value: 'sku' },
        { label: 'Saree', value: 'name' },
        { label: 'Pieces', value: 'stock' },
        { label: 'Value at cost (₹)', value: 'valueAtCost' },
        { label: 'Selling price (₹)', value: 'price' },
        { label: 'Last sold', value: (r) => (r.lastSoldAt ? istDay(new Date(r.lastSoldAt)) : 'Never') },
        { label: 'Days without a sale', value: 'daysSince' },
      ], rows);
    }
    res.json({ success: true, data: { days, rows, totals } });
  } catch (err) { next(err); }
};

module.exports = { validation, valuation, purchases, profit, slow };
