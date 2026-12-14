const mongoose = require('mongoose');

const stockMovementSchema = new mongoose.Schema({
  product: { type: mongoose.Schema.Types.ObjectId, ref: 'Product', required: true },
  productName: { type: String, required: true },
  type: { type: String, enum: ['Stock-In', 'Stock-Out', 'Adjustment'], required: true },
  change: { type: Number, required: true },
  beforeQuantity: { type: Number, required: true, min: 0 },
  afterQuantity: { type: Number, required: true, min: 0 },
  reason: { type: String, required: true, trim: true, maxlength: 240 },
  user: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  userName: { type: String, required: true },
}, { timestamps: true });

module.exports = mongoose.model('StockMovement', stockMovementSchema);
