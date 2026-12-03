/** The store's inventory settings: a single document with _id 'inventory'. */
const mongoose = require('mongoose');

const inventorySettingSchema = new mongoose.Schema(
  {
    _id: { type: String, default: 'inventory' },
    // Off until the owner has entered opening stock. While off, nothing is enforced or deducted.
    trackingEnabled: { type: Boolean, default: false },
    trackingStartedAt: { type: Date, default: null },
    // Registered sellers claim back GST paid on purchases, so it isn't part of a saree's cost.
    gstRegistered: { type: Boolean, default: false },
    defaultLowStockAt: { type: Number, default: 1, min: 0 },
    slowAfterDays: { type: Number, default: 90, min: 1 },
    skuPrefix: { type: String, default: 'PCH', trim: true, uppercase: true },
  },
  { timestamps: true }
);

module.exports = mongoose.model('InventorySetting', inventorySettingSchema);
