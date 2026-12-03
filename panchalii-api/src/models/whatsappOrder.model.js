/**
 * Orders a customer sends over WhatsApp click-to-chat. Staff confirm availability,
 * address and payment in the chat and track the status here.
 */
const mongoose = require('mongoose');

const STATUSES = ['pending', 'confirmed', 'shipped', 'delivered', 'cancelled'];

const itemSchema = new mongoose.Schema(
  {
    product: { type: mongoose.Schema.Types.ObjectId, ref: 'Product', required: true },
    name: { type: String, required: true },
    image: { type: String, default: '' },
    price: { type: Number, required: true },
    qty: { type: Number, required: true, min: 1 },
    lineTotal: { type: Number, required: true },
  },
  { _id: false }
);

const whatsappOrderSchema = new mongoose.Schema(
  {
    seq: { type: Number, required: true, unique: true },
    code: { type: String, required: true, unique: true },
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    items: { type: [itemSchema], default: [] },
    subtotal: { type: Number, required: true },
    shippingCharge: { type: Number, default: 0 },
    total: { type: Number, required: true },
    customerName: { type: String, default: '', trim: true },
    customerPhone: { type: String, default: '', trim: true },
    status: { type: String, enum: STATUSES, default: 'pending', index: true },
    staffNote: { type: String, default: '', trim: true },
    // Inventory: set while this order's pieces are out of stock (from confirmation until a cancel).
    stockDeducted: { type: Boolean, default: false },
    stockShort: [{ _id: false, product: { type: mongoose.Schema.Types.ObjectId, ref: 'Product' }, name: String, qty: Number }],
  },
  { timestamps: true }
);

whatsappOrderSchema.index({ createdAt: -1 });

const WhatsappOrder = mongoose.model('WhatsappOrder', whatsappOrderSchema);
WhatsappOrder.STATUSES = STATUSES;

module.exports = WhatsappOrder;
