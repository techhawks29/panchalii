/**
 * A stock count (stock take): staff count the pieces on the shelf, and finalizing it corrects
 * the books by the difference between what was counted and what the books said at that moment.
 */
const mongoose = require('mongoose');

const { ObjectId } = mongoose.Schema.Types;

const lineSchema = new mongoose.Schema(
  {
    product: { type: ObjectId, ref: 'Product', required: true },
    name: { type: String, default: '' },
    sku: { type: String, default: '' },
    expected: { type: Number, default: null }, // stock in the books when this line was counted
    counted: { type: Number, default: null, min: 0 },
    countedAt: { type: Date },
  },
  { _id: false }
);

const stockCountSchema = new mongoose.Schema(
  {
    code: { type: String, required: true, unique: true }, // CNT-1001
    name: { type: String, default: '', trim: true },
    status: { type: String, enum: ['draft', 'final'], default: 'draft' },
    lines: { type: [lineSchema], default: [] },
    createdBy: { type: ObjectId, ref: 'User' },
    finalizedAt: { type: Date },
    finalizedBy: { type: ObjectId, ref: 'User' },
  },
  { timestamps: true }
);

stockCountSchema.index({ createdAt: -1 });

module.exports = mongoose.model('StockCount', stockCountSchema);
