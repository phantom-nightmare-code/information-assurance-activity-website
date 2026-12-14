const mongoose = require('mongoose');

const supplierSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true, maxlength: 120 },
  email: { type: String, trim: true, lowercase: true, default: '', maxlength: 254 },
  phone: { type: String, trim: true, default: '', maxlength: 40 },
}, { timestamps: true });

module.exports = mongoose.model('Supplier', supplierSchema);
