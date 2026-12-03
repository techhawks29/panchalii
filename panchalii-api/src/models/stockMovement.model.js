/** The stock history: one row for every change to a saree's stock. Rows are never edited. */
const mongoose = require('mongoose');

const { ObjectId } = mongoose.Schema.Types;

const TYPES = ['opening', 'purchase', 'sale', 'return', 'adjustment', 'count', 'void'];
const REASONS = ['damaged', 'lost', 'gift', 'sample', 'correction', 'other'];

const stockMovementSchema = new mongoose.Schema(
  {
    product: { type: ObjectId, ref: 'Product', required: true },
    type: { type: String, enum: TYPES, required: true },
    qty: { type: Number, required: true },        // signed change actually applied
    short: { type: Number, default: 0 },          // pieces a sale asked for that stock didn't have
    unitCost: { type: Number, default: null },    // cost per piece of this movement; null = not known
    unitPrice: { type: Number, default: null },   // selling price per piece, on sale and return rows
    stockBefore: { type: Number, required: true },
    stockAfter: { type: Number, required: true },
    avgCostAfter: { type: Number, default: null },
    ref: {
      kind: { type: String, enum: ['order', 'whatsappOrder', 'purchase', 'count', 'import'] },
      id: { type: ObjectId },
      code: { type: String },
    },
    reason: { type: String, enum: [...REASONS, ''], default: '' },
    note: { type: String, default: '' },
    user: { type: ObjectId, ref: 'User' },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

stockMovementSchema.index({ product: 1, createdAt: -1 });
stockMovementSchema.index({ 'ref.id': 1 });
stockMovementSchema.index({ type: 1, createdAt: -1 });

const StockMovement = mongoose.model('StockMovement', stockMovementSchema);
StockMovement.TYPES = TYPES;
StockMovement.REASONS = REASONS;

module.exports = StockMovement;
