const mongoose = require('mongoose');

const productSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true },
  sku: {
    type: String,
    required: true,
    unique: true,
    sparse: true,
    trim: true,
    uppercase: true,
    default: () => `SKU-${new mongoose.Types.ObjectId().toString().slice(-8).toUpperCase()}`,
  },
  quantity: { type: Number, required: true, min: 0 },
  price: { type: Number, required: true, min: 0 },
  reorderLevel: { type: Number, required: true, min: 0, default: 5 },
  category: { type: mongoose.Schema.Types.ObjectId, ref: 'Category', default: null },
  supplier: { type: mongoose.Schema.Types.ObjectId, ref: 'Supplier', default: null },
  isDeleted: { type: Boolean, default: false },
  deletedAt: { type: Date, default: null },
}, { timestamps: true });

module.exports = mongoose.model('Product', productSchema, 'inventory');
