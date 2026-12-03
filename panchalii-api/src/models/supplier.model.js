/** Weavers, wholesalers and mills the store buys sarees from. */
const mongoose = require('mongoose');

const supplierSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 120 },
    phone: { type: String, default: '', trim: true },
    city: { type: String, default: '', trim: true },
    gstin: { type: String, default: '', trim: true, uppercase: true },
    notes: { type: String, default: '', trim: true },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true }
);

// One supplier per name, ignoring case.
supplierSchema.index({ name: 1 }, { unique: true, collation: { locale: 'en', strength: 2 } });

module.exports = mongoose.model('Supplier', supplierSchema);
