const mongoose = require('mongoose');
const Supplier = require('../models/Supplier');
const Product = require('../models/Product');
const { cleanText } = require('../lib/input');

function validate(body) {
  const name = cleanText(body.name, 120);
  const email = cleanText(body.email, 254).toLowerCase();
  const phone = cleanText(body.phone, 40);
  if (!name) return { error: 'Supplier name is required.' };
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { error: 'Enter a valid supplier email.' };
  return { value: { name, email, phone } };
}

async function listSuppliers(req, res) {
  try {
    return res.json(req.app.locals.useMemoryStore
      ? req.app.locals.memorySuppliers
      : await Supplier.find().sort({ name: 1 }));
  } catch (error) {
    console.error('Unable to load suppliers:', error);
    return res.status(500).json({ message: 'Unable to load suppliers.' });
  }
}

async function createSupplier(req, res) {
  const result = validate(req.body || {});
  if (result.error) return res.status(400).json({ message: result.error });
  try {
    const item = req.app.locals.useMemoryStore
      ? { _id: `${Date.now()}-${Math.random().toString(36).slice(2)}`, ...result.value }
      : await Supplier.create(result.value);
    if (req.app.locals.useMemoryStore) req.app.locals.memorySuppliers.push(item);
    return res.status(201).json(item);
  } catch (error) {
    console.error('Unable to create supplier:', error);
    return res.status(500).json({ message: 'Unable to create supplier.' });
  }
}

async function updateSupplier(req, res) {
  const result = validate(req.body || {});
  if (result.error) return res.status(400).json({ message: result.error });
  if (!req.app.locals.useMemoryStore && !mongoose.isValidObjectId(req.params.id)) {
    return res.status(400).json({ message: 'Invalid supplier ID.' });
  }
  try {
    const item = req.app.locals.useMemoryStore
      ? req.app.locals.memorySuppliers.find((supplier) => supplier._id === req.params.id)
      : await Supplier.findByIdAndUpdate(req.params.id, result.value, { new: true, runValidators: true });
    if (!item) return res.status(404).json({ message: 'Supplier not found.' });
    if (req.app.locals.useMemoryStore) Object.assign(item, result.value);
    return res.json(item);
  } catch (error) {
    console.error('Unable to update supplier:', error);
    return res.status(500).json({ message: 'Unable to update supplier.' });
  }
}

async function deleteSupplier(req, res) {
  if (!req.app.locals.useMemoryStore && !mongoose.isValidObjectId(req.params.id)) {
    return res.status(400).json({ message: 'Invalid supplier ID.' });
  }
  try {
    const inUse = req.app.locals.useMemoryStore
      ? req.app.locals.memoryProducts.some((item) => String(item.supplier || '') === req.params.id)
      : await Product.exists({ supplier: req.params.id });
    if (inUse) return res.status(409).json({ message: 'Reassign products before deleting this supplier.' });
    const item = req.app.locals.useMemoryStore
      ? req.app.locals.memorySuppliers.find((supplier) => supplier._id === req.params.id)
      : await Supplier.findByIdAndDelete(req.params.id);
    if (!item) return res.status(404).json({ message: 'Supplier not found.' });
    if (req.app.locals.useMemoryStore) {
      req.app.locals.memorySuppliers = req.app.locals.memorySuppliers.filter((supplier) => supplier._id !== req.params.id);
    }
    return res.json({ message: 'Supplier deleted.' });
  } catch (error) {
    console.error('Unable to delete supplier:', error);
    return res.status(500).json({ message: 'Unable to delete supplier.' });
  }
}

module.exports = { listSuppliers, createSupplier, updateSupplier, deleteSupplier };
