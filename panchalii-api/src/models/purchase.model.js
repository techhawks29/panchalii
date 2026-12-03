/**
 * A purchase bill: sarees bought from a supplier. Recording one adds the pieces to stock at
 * their landed cost. Purchases aren't edited: a wrong one is voided and entered again.
 */
const mongoose = require('mongoose');

const { ObjectId } = mongoose.Schema.Types;

const itemSchema = new mongoose.Schema(
  {
    product: { type: ObjectId, ref: 'Product', required: true },
    name: { type: String, required: true },
    sku: { type: String, default: '' },
    qty: { type: Number, required: true, min: 1 },
    unitCost: { type: Number, required: true, min: 0 }, // per piece, before GST, as on the bill
    gstRate: { type: Number, default: 0, min: 0 },
    gstAmount: { type: Number, default: 0 },            // GST on the whole line
    freightShare: { type: Number, default: 0 },         // the line's share of the bill's freight, by value
    landedCost: { type: Number, required: true },       // per piece: cost + freight share, plus GST when it can't be claimed
  },
  { _id: false }
);

const purchaseSchema = new mongoose.Schema(
  {
    code: { type: String, required: true, unique: true }, // PUR-1001
    supplier: { type: ObjectId, ref: 'Supplier' },
    supplierName: { type: String, default: '' },
    billNumber: { type: String, default: '', trim: true },
    billDate: { type: Date, required: true },
    gstClaimable: { type: Boolean, default: false },
    freight: { type: Number, default: 0, min: 0 },
    items: { type: [itemSchema], validate: [(v) => v.length > 0, 'A purchase needs at least one saree'] },
    pieces: { type: Number, default: 0 },
    subtotal: { type: Number, required: true },
    gstTotal: { type: Number, default: 0 },
    total: { type: Number, required: true },
    billImages: [{ type: String }],
    notes: { type: String, default: '', trim: true },
    createdBy: { type: ObjectId, ref: 'User' },
    voidedAt: { type: Date, default: null },
    voidedBy: { type: ObjectId, ref: 'User' },
    voidReason: { type: String, default: '' },
  },
  { timestamps: true }
);

purchaseSchema.index({ billDate: -1 });
purchaseSchema.index({ supplier: 1, billDate: -1 });
purchaseSchema.index({ 'items.product': 1 });

module.exports = mongoose.model('Purchase', purchaseSchema);
