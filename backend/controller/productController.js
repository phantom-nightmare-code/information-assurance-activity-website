const mongoose = require('mongoose');
const Product = require('../models/Product');
const StockMovement = require('../models/StockMovement');
const Category = require('../models/Category');
const Supplier = require('../models/Supplier');
const { cleanText, escapeRegex } = require('../lib/input');

const SORTS = {
  updated: { updatedAt: -1 },
  name: { name: 1 },
  quantity: { quantity: 1 },
  quantity_desc: { quantity: -1 },
};

function parsePage(query) {
  const requestedPage = Number.parseInt(query.page, 10);
  const page = Number.isSafeInteger(requestedPage) && requestedPage > 0 ? requestedPage : 1;
  const limit = Math.min(100, Math.max(1, Number.parseInt(query.limit, 10) || 10));
  return { page, limit };
}

function validateProduct(body, includeQuantity) {
  const name = cleanText(body.name, 120);
  const sku = cleanText(body.sku, 40).toUpperCase();
  const quantity = Number(body.quantity);
  const price = Number(body.price);
  const reorderLevel = Number(body.reorderLevel === undefined ? 5 : body.reorderLevel);

  if (!name) return { error: 'Product name is required.' };
  if (includeQuantity && (!Number.isSafeInteger(quantity) || quantity < 0)) {
    return { error: 'Quantity must be a whole number of zero or more.' };
  }
  if (!includeQuantity && body.quantity !== undefined) {
    return { error: 'Use stock movements to change the quantity.' };
  }
  if (sku && !/^[A-Z0-9][A-Z0-9._-]{0,39}$/.test(sku)) {
    return { error: 'SKU can contain letters, numbers, dots, underscores, and hyphens.' };
  }
  if (!Number.isFinite(price) || price < 0 || price > Number.MAX_SAFE_INTEGER) {
    return { error: 'Price must be a non-negative supported amount.' };
  }
  if (!Number.isSafeInteger(reorderLevel) || reorderLevel < 0) {
    return { error: 'Reorder point must be a whole number of zero or more.' };
  }
  return {
    value: {
      name,
      ...(sku ? { sku } : {}),
      ...(includeQuantity ? { quantity } : {}),
      price,
      reorderLevel,
      category: body.category || null,
      supplier: body.supplier || null,
    },
  };
}

function sortProducts(products, sort) {
  const key = sort || 'updated';
  return products.sort((a, b) => {
    if (key === 'name') return a.name.localeCompare(b.name);
    if (key === 'quantity') return a.quantity - b.quantity;
    if (key === 'quantity_desc') return b.quantity - a.quantity;
    return new Date(b.updatedAt) - new Date(a.updatedAt);
  });
}

async function validateReferences(req, values) {
  for (const [field, Model, memoryKey] of [
    ['category', Category, 'memoryCategories'],
    ['supplier', Supplier, 'memorySuppliers'],
  ]) {
    if (!values[field]) continue;
    if (req.app.locals.useMemoryStore) {
      if (!req.app.locals[memoryKey].some((item) => item._id === String(values[field]))) {
        return { error: `Selected ${field} does not exist.` };
      }
    } else {
      if (!mongoose.isValidObjectId(values[field]) || !(await Model.exists({ _id: values[field] }))) {
        return { error: `Selected ${field} does not exist.` };
      }
    }
  }
  return {};
}

function populateMemoryReferences(req, product) {
  const category = req.app.locals.memoryCategories.find((item) => item._id === String(product.category));
  const supplier = req.app.locals.memorySuppliers.find((item) => item._id === String(product.supplier));
  return {
    ...product,
    category: category || null,
    supplier: supplier || null,
  };
}

function memoryMatches(product, query) {
  if (query.includeArchived !== 'true' && product.isDeleted) return false;
  if (query.includeArchived === 'true' && !product.isDeleted) return false;
  if (query.search) {
    const text = `${product.name} ${product.sku}`.toLowerCase();
    if (!text.includes(String(query.search).toLowerCase())) return false;
  }
  if (query.category && String(product.category || '') !== query.category) return false;
  if (query.lowStock === 'true' && product.quantity > product.reorderLevel) return false;
  return true;
}

async function listProducts(req, res) {
  try {
    const { page, limit } = parsePage(req.query);
    const sort = SORTS[req.query.sort] ? req.query.sort : 'updated';
    const query = { ...req.query };
    if (query.includeArchived === 'true' && req.user.role !== 'Admin') {
      return res.status(403).json({ message: 'Only administrators can view archived products.' });
    }

    if (req.app.locals.useMemoryStore) {
      const all = sortProducts(req.app.locals.memoryProducts.filter((product) => memoryMatches(product, query)), sort);
      return res.json({
        items: all.slice((page - 1) * limit, page * limit).map((product) => populateMemoryReferences(req, product)),
        page,
        limit,
        total: all.length,
        pages: Math.ceil(all.length / limit),
      });
    }

    const filter = { isDeleted: req.query.includeArchived === 'true' };
    if (req.query.search) {
      const search = cleanText(req.query.search, 80);
      if (search) filter.$or = [
        { name: new RegExp(escapeRegex(search), 'i') },
        { sku: new RegExp(escapeRegex(search), 'i') },
      ];
    }
    if (req.query.category && mongoose.isValidObjectId(req.query.category)) filter.category = req.query.category;
    if (req.query.lowStock === 'true') filter.$expr = { $lte: ['$quantity', '$reorderLevel'] };
    if (req.query.category && !mongoose.isValidObjectId(req.query.category)) {
      return res.status(400).json({ message: 'Invalid category filter.' });
    }
    const mongoSort = SORTS[sort];
    const [items, total] = await Promise.all([
      Product.find(filter).populate('category', 'name').populate('supplier', 'name').sort(mongoSort)
        .skip((page - 1) * limit).limit(limit),
      Product.countDocuments(filter),
    ]);
    return res.json({ items, page, limit, total, pages: Math.ceil(total / limit) });
  } catch (error) {
    console.error('Unable to load products:', error);
    return res.status(500).json({ message: 'Unable to load products.' });
  }
}

async function createProduct(req, res) {
  const result = validateProduct(req.body || {}, true);
  if (result.error) return res.status(400).json({ message: result.error });
  try {
    const references = await validateReferences(req, result.value);
    if (references.error) return res.status(400).json({ message: references.error });
    let product;
    if (req.app.locals.useMemoryStore) {
      const sku = result.value.sku || `SKU-${Math.random().toString(36).slice(2, 10).toUpperCase()}`;
      if (req.app.locals.memoryProducts.some((item) => item.sku === sku)) {
        return res.status(409).json({ message: 'That SKU is already in use.' });
      }
      product = {
        _id: `${Date.now()}-${Math.random().toString(36).slice(2)}`,
        ...result.value,
        sku,
        isDeleted: false,
        deletedAt: null,
        createdAt: new Date(),
        updatedAt: new Date(),
      };
      req.app.locals.memoryProducts.push(product);
      if (product.quantity > 0) {
        req.app.locals.memoryMovements.unshift({
          _id: `${Date.now()}-${Math.random().toString(36).slice(2)}`,
          product: product._id,
          productName: product.name,
          type: 'Stock-In',
          change: product.quantity,
          beforeQuantity: 0,
          afterQuantity: product.quantity,
          reason: 'Opening stock',
          user: req.user.id,
          userName: req.user.fullName,
          createdAt: new Date(),
        });
      }
    } else {
      product = await Product.create(result.value);
      if (product.quantity > 0) {
        await StockMovement.create({
          product: product._id,
          productName: product.name,
          type: 'Stock-In',
          change: product.quantity,
          beforeQuantity: 0,
          afterQuantity: product.quantity,
          reason: 'Opening stock',
          user: req.user.id,
          userName: req.user.fullName,
        });
      }
    }
    return res.status(201).json(product);
  } catch (error) {
    if (error.code === 11000) return res.status(409).json({ message: 'That SKU is already in use.' });
    if (error.name === 'ValidationError' || error.name === 'CastError') {
      return res.status(400).json({ message: 'Check the product fields and try again.' });
    }
    console.error('Unable to add product:', error);
    return res.status(500).json({ message: 'Unable to add product.' });
  }
}

async function updateProduct(req, res) {
  const result = validateProduct(req.body || {}, false);
  if (result.error) return res.status(400).json({ message: result.error });
  if (!req.app.locals.useMemoryStore && !mongoose.isValidObjectId(req.params.id)) {
    return res.status(400).json({ message: 'Invalid product ID.' });
  }
  try {
    const references = await validateReferences(req, result.value);
    if (references.error) return res.status(400).json({ message: references.error });
    let product;
    if (req.app.locals.useMemoryStore) {
      product = req.app.locals.memoryProducts.find((item) => item._id === req.params.id && !item.isDeleted);
      if (product) {
        if (result.value.sku && req.app.locals.memoryProducts.some((item) => item._id !== product._id && item.sku === result.value.sku)) {
          return res.status(409).json({ message: 'That SKU is already in use.' });
        }
        Object.assign(product, result.value, { updatedAt: new Date() });
        product = populateMemoryReferences(req, product);
      }
    } else {
      product = await Product.findOneAndUpdate(
        { _id: req.params.id, isDeleted: false },
        result.value,
        { new: true, runValidators: true },
      ).populate('category', 'name').populate('supplier', 'name');
    }
    if (!product) return res.status(404).json({ message: 'Product not found.' });
    return res.json(product);
  } catch (error) {
    if (error.code === 11000) return res.status(409).json({ message: 'That SKU is already in use.' });
    if (error.name === 'ValidationError' || error.name === 'CastError') {
      return res.status(400).json({ message: 'Check the product fields and try again.' });
    }
    console.error('Unable to update product:', error);
    return res.status(500).json({ message: 'Unable to update product.' });
  }
}

async function archiveProduct(req, res) {
  if (!req.app.locals.useMemoryStore && !mongoose.isValidObjectId(req.params.id)) {
    return res.status(400).json({ message: 'Invalid product ID.' });
  }
  try {
    let product;
    if (req.app.locals.useMemoryStore) {
      product = req.app.locals.memoryProducts.find((item) => item._id === req.params.id && !item.isDeleted);
      if (product) Object.assign(product, { isDeleted: true, deletedAt: new Date(), updatedAt: new Date() });
    } else {
      product = await Product.findOneAndUpdate(
        { _id: req.params.id, isDeleted: false },
        { isDeleted: true, deletedAt: new Date() },
        { new: true },
      );
    }
    if (!product) return res.status(404).json({ message: 'Product not found.' });
    return res.json({ message: 'Product archived. Stock movement history was preserved.' });
  } catch (error) {
    console.error('Unable to archive product:', error);
    return res.status(500).json({ message: 'Unable to archive product.' });
  }
}

async function restoreProduct(req, res) {
  if (!req.app.locals.useMemoryStore && !mongoose.isValidObjectId(req.params.id)) {
    return res.status(400).json({ message: 'Invalid product ID.' });
  }
  try {
    let product;
    if (req.app.locals.useMemoryStore) {
      product = req.app.locals.memoryProducts.find((item) => item._id === req.params.id && item.isDeleted);
      if (product) Object.assign(product, { isDeleted: false, deletedAt: null, updatedAt: new Date() });
    } else {
      product = await Product.findOneAndUpdate(
        { _id: req.params.id, isDeleted: true },
        { isDeleted: false, deletedAt: null },
        { new: true },
      );
    }
    if (!product) return res.status(404).json({ message: 'Archived product not found.' });
    return res.json(product);
  } catch (error) {
    console.error('Unable to restore product:', error);
    return res.status(500).json({ message: 'Unable to restore product.' });
  }
}

module.exports = { listProducts, createProduct, updateProduct, archiveProduct, restoreProduct };
