const mongoose = require('mongoose');
const Product = require('../models/Product');
const StockMovement = require('../models/StockMovement');
const { cleanText } = require('../lib/input');

async function listMovements(req, res) {
  const requestedPage = Number.parseInt(req.query.page, 10);
  const page = Number.isSafeInteger(requestedPage) && requestedPage > 0 ? requestedPage : 1;
  const limit = Math.min(100, Math.max(1, Number.parseInt(req.query.limit, 10) || 20));
  if (req.query.product && !req.app.locals.useMemoryStore && !mongoose.isValidObjectId(req.query.product)) {
    return res.status(400).json({ message: 'Invalid product filter.' });
  }
  if (req.params.id && !req.app.locals.useMemoryStore && !mongoose.isValidObjectId(req.params.id)) {
    return res.status(400).json({ message: 'Invalid product ID.' });
  }
  try {
    if (req.app.locals.useMemoryStore) {
      let items = [...req.app.locals.memoryMovements];
      if (req.query.product) items = items.filter((item) => String(item.product) === req.query.product);
      if (req.query.type && ['Stock-In', 'Stock-Out', 'Adjustment'].includes(req.query.type)) {
        items = items.filter((item) => item.type === req.query.type);
      }
      return res.json({
        items: items.slice((page - 1) * limit, page * limit),
        page, limit, total: items.length, pages: Math.ceil(items.length / limit),
      });
    }
    const filter = {};
    if (req.query.product && mongoose.isValidObjectId(req.query.product)) filter.product = req.query.product;
    if (['Stock-In', 'Stock-Out', 'Adjustment'].includes(req.query.type)) filter.type = req.query.type;
    const [items, total] = await Promise.all([
      StockMovement.find(filter).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit),
      StockMovement.countDocuments(filter),
    ]);
    return res.json({ items, page, limit, total, pages: Math.ceil(total / limit) });
  } catch (error) {
    console.error('Unable to load stock movements:', error);
    return res.status(500).json({ message: 'Unable to load stock movements.' });
  }
}

async function createMovement(req, res) {
  const { type } = req.body || {};
  const quantity = Number(req.body && req.body.quantity);
  const reason = cleanText(req.body && req.body.reason, 240);
  if (!['Stock-In', 'Stock-Out', 'Adjustment'].includes(type)) {
    return res.status(400).json({ message: 'Choose Stock-In, Stock-Out, or Adjustment.' });
  }
  if (!Number.isSafeInteger(quantity) || quantity === 0 || (type !== 'Adjustment' && quantity < 0)) {
    return res.status(400).json({ message: 'Enter a non-zero whole number; stock in/out quantities must be positive.' });
  }
  if (!reason) return res.status(400).json({ message: 'A reason is required for every stock movement.' });
  const change = type === 'Stock-In' ? quantity : type === 'Stock-Out' ? -quantity : quantity;

  try {
    if (req.app.locals.useMemoryStore) {
      const product = req.app.locals.memoryProducts.find((item) => item._id === req.params.id && !item.isDeleted);
      if (!product) return res.status(404).json({ message: 'Product not found.' });
      const beforeQuantity = product.quantity;
      const afterQuantity = beforeQuantity + change;
      if (!Number.isSafeInteger(afterQuantity) || afterQuantity < 0) {
        return res.status(400).json({ message: 'Stock must remain within the supported quantity range.' });
      }
      product.quantity = afterQuantity;
      product.updatedAt = new Date();
      const movement = {
        _id: `${Date.now()}-${Math.random().toString(36).slice(2)}`,
        product: product._id,
        productName: product.name,
        type,
        change,
        beforeQuantity,
        afterQuantity,
        reason,
        user: req.user.id,
        userName: req.user.fullName,
        createdAt: new Date(),
      };
      req.app.locals.memoryMovements.unshift(movement);
      return res.status(201).json(movement);
    }

    const filter = { _id: req.params.id, isDeleted: false };
    if (change < 0) filter.quantity = { $gte: -change };
    if (change > 0) filter.quantity = { $lte: Number.MAX_SAFE_INTEGER - change };
    const product = await Product.findOneAndUpdate(
      filter,
      { $inc: { quantity: change } },
      { new: true, runValidators: true },
    );
    if (!product) {
      const exists = await Product.exists({ _id: req.params.id, isDeleted: false });
      return exists
        ? res.status(400).json({ message: 'Stock must remain within the supported quantity range.' })
        : res.status(404).json({ message: 'Product not found.' });
    }
    const afterQuantity = product.quantity;
    const beforeQuantity = afterQuantity - change;
    try {
      const movement = await StockMovement.create({
        product: product._id,
        productName: product.name,
        type,
        change,
        beforeQuantity,
        afterQuantity,
        reason,
        user: req.user.id,
        userName: req.user.fullName,
      });
      return res.status(201).json(movement);
    } catch (error) {
      await Product.updateOne({ _id: product._id }, { $inc: { quantity: -change } });
      throw error;
    }
  } catch (error) {
    if (error.name === 'CastError' || error.name === 'ValidationError') {
      return res.status(400).json({ message: 'Check the stock movement details and try again.' });
    }
    console.error('Unable to record stock movement:', error);
    return res.status(500).json({ message: 'Unable to record stock movement.' });
  }
}

module.exports = { listMovements, createMovement };
