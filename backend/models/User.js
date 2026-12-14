const mongoose = require('mongoose');

const userSchema = new mongoose.Schema({
  fullName: { type: String, required: true, trim: true, maxlength: 100 },
  email: { type: String, required: true, unique: true, lowercase: true, trim: true },
  password: { type: String, required: true, select: false },
  phone: { type: String, default: '', maxlength: 40 },
  role: { type: String, enum: ['Admin', 'Manager', 'Viewer'], default: 'Viewer' },
}, { timestamps: true });

module.exports = mongoose.model('User', userSchema);
