const Category = require('../models/Category');
const Product = require('../models/Product');
const mongoose = require('mongoose');
const { cleanText } = require('../lib/input');

async function listCategories(req, res) {
  try {
    const items = req.app.locals.useMemoryStore
      ? req.app.locals.memoryCategories
      : await Category.find().sort({ name: 1 });
    return res.json(items);
  } catch (error) {
    console.error('Unable to load categories:', error);
    return res.status(500).json({ message: 'Unable to load categories.' });
  }
}

async function createCategory(req, res) {
  const name = cleanText(req.body.name, 80);
  if (!name) return res.status(400).json({ message: 'Category name is required.' });
  try {
    if (req.app.locals.useMemoryStore) {
      if (req.app.locals.memoryCategories.some((item) => item.name.toLowerCase() === name.toLowerCase())) {
        return res.status(409).json({ message: 'That category already exists.' });
      }
      const item = { _id: `${Date.now()}-${Math.random().toString(36).slice(2)}`, name };
      req.app.locals.memoryCategories.push(item);
      return res.status(201).json(item);
    }
    return res.status(201).json(await Category.create({ name }));
  } catch (error) {
    if (error.code === 11000) return res.status(409).json({ message: 'That category already exists.' });
    console.error('Unable to create category:', error);
    return res.status(500).json({ message: 'Unable to create category.' });
  }
}

async function deleteCategory(req, res) {
  if (!req.app.locals.useMemoryStore && !mongoose.isValidObjectId(req.params.id)) {
    return res.status(400).json({ message: 'Invalid category ID.' });
  }
  try {
    const products = req.app.locals.useMemoryStore
      ? req.app.locals.memoryProducts.some((item) => String(item.category || '') === req.params.id)
      : await Product.exists({ category: req.params.id });
    if (products) return res.status(409).json({ message: 'Reassign products before deleting this category.' });
    const removed = req.app.locals.useMemoryStore
      ? req.app.locals.memoryCategories.find((item) => item._id === req.params.id)
      : await Category.findByIdAndDelete(req.params.id);
    if (!removed) return res.status(404).json({ message: 'Category not found.' });
    if (req.app.locals.useMemoryStore) {
      req.app.locals.memoryCategories = req.app.locals.memoryCategories.filter((item) => item._id !== req.params.id);
    }
    return res.json({ message: 'Category deleted.' });
  } catch (error) {
    console.error('Unable to delete category:', error);
    return res.status(500).json({ message: 'Unable to delete category.' });
  }
}

module.exports = { listCategories, createCategory, deleteCategory };
