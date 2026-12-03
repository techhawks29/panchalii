const mongoose = require('mongoose');

const productSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    slug: { type: String, required: true, unique: true, lowercase: true },
    sku: { type: String, unique: true, sparse: true, trim: true, uppercase: true }, // printed on the barcode tag
    category: { type: mongoose.Schema.Types.ObjectId, ref: 'Category', required: true },
    fabric: { type: String, trim: true, default: '' },      // e.g. "Pure Silk", "Cotton"
    weave: { type: String, trim: true, default: '' },        // e.g. "Kanjivaram", "Banarasi"
    occasion: [{ type: String, trim: true }],                // e.g. ["Wedding", "Festival"]
    colour: {
      name: { type: String, default: '' },
      hex: { type: String, default: '#000000' },
    },
    price: { type: Number, required: true, min: 0 },
    mrp: { type: Number, default: 0 },
    images: [{ type: String }],                              // Cloudinary URLs
    description: { type: String, default: '' },
    details: { type: String, default: '' },                  // care instructions, dimensions
    tags: [{ type: String, lowercase: true }],
    inStock: { type: Boolean, default: true },
    // Inventory: admin only (select: false keeps it out of every store response). Changed only
    // through services/inventory.service.js, which also records each change in the stock history.
    stockCount: { type: Number, default: 0, min: 0, select: false },
    avgCost: { type: Number, default: null, select: false },          // weighted-average landed cost per piece, unrounded; null = not known
    stockSetAt: { type: Date, default: null, select: false },          // first stock movement; until then stockCount is a leftover default
    lowStockAt: { type: Number, default: null, min: 0, select: false }, // null = the inventory setting's default
    lastPurchasedAt: { type: Date, default: null, select: false },
    lastSoldAt: { type: Date, default: null, select: false },
    isFeatured: { type: Boolean, default: false },
    isNew: { type: Boolean, default: false },
    isBestSeller: { type: Boolean, default: false },
    isActive: { type: Boolean, default: true },
    totalReviews: { type: Number, default: 0 },
    averageRating: { type: Number, default: 0 },
    blousePiece: { type: Boolean, default: false },
    weight: { type: String, default: '' },
    length: { type: String, default: '' },
  },
  { timestamps: true }
);

productSchema.index({ slug: 1 });
productSchema.index({ category: 1 });
productSchema.index({ inStock: 1 });
productSchema.index({ isFeatured: 1 });
productSchema.index({ isActive: 1 });
productSchema.index({ price: 1 });
productSchema.index({ tags: 1 });
productSchema.index({ name: 'text', description: 'text', tags: 'text' });

module.exports = mongoose.model('Product', productSchema);
