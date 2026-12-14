require('dotenv').config();

const express = require('express');
const mongoose = require('mongoose');
const cors = require('cors');
const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const User = require('./models/User');
const Product = require('./models/Product');
const { requireAuth } = require('./middleware/auth');
const authRoutes = require('./routes/authRoutes');
const productRoutes = require('./routes/productRoutes');
const categoryRoutes = require('./routes/categoryRoutes');
const supplierRoutes = require('./routes/supplierRoutes');
const movementRoutes = require('./routes/movementRoutes');
const analyticsRoutes = require('./routes/analyticsRoutes');

const app = express();
const PORT = Number(process.env.PORT || 5000);
const MONGO_URI = process.env.MONGO_URI;
const CLIENT_ORIGINS = (process.env.CLIENT_ORIGIN || 'http://localhost:5173,http://localhost:5174')
  .split(',')
  .map((origin) => origin.trim());

app.locals.useMemoryStore = false;
app.locals.memoryProducts = [];
app.locals.memoryMovements = [];
app.locals.memoryUsers = [];
app.locals.memoryCategories = [];
app.locals.memorySuppliers = [];
if (!process.env.JWT_SECRET && process.env.NODE_ENV === 'production') {
  throw new Error('JWT_SECRET must be configured in production.');
}
app.locals.jwtSecret = process.env.JWT_SECRET || crypto.randomBytes(48).toString('hex');
if (!process.env.JWT_SECRET) console.warn('JWT_SECRET is unset; active sessions will be invalidated when the server restarts.');

app.use(cors({
  origin: CLIENT_ORIGINS,
}));
app.use(express.json({ limit: '100kb' }));
app.use((req, _res, next) => {
  if (!req.body || typeof req.body !== 'object' || Array.isArray(req.body)) req.body = {};
  next();
});

app.get('/api/health', (_req, res) => {
  res.json({
    status: 'ok',
    database: app.locals.useMemoryStore ? 'memory' : 'mongodb',
  });
});

app.use('/api/auth', authRoutes);
app.use('/api', requireAuth);
app.use('/api/products', productRoutes);
app.use('/api/categories', categoryRoutes);
app.use('/api/suppliers', supplierRoutes);
app.use('/api/movements', movementRoutes);
app.use('/api/analytics', analyticsRoutes);

app.use('/api', (_req, res) => {
  res.status(404).json({ message: 'API route not found.' });
});

app.use((error, _req, res, next) => {
  if (res.headersSent) return next(error);
  if (error.type === 'entity.too.large') {
    return res.status(413).json({ message: 'Request body is too large.' });
  }
  if (error instanceof SyntaxError && error.status === 400 && Object.prototype.hasOwnProperty.call(error, 'body')) {
    return res.status(400).json({ message: 'Request body must be valid JSON.' });
  }
  console.error('Unhandled API error:', error);
  return res.status(500).json({ message: 'An unexpected server error occurred.' });
});

async function start() {
  if (MONGO_URI) {
    try {
      await mongoose.connect(MONGO_URI, { serverSelectionTimeoutMS: 5000 });
      console.log('StockFlow database connected.');
    } catch (error) {
      console.warn(`MongoDB unavailable; using memory storage: ${error.message}`);
      app.locals.useMemoryStore = true;
    }
  } else {
    console.warn('MONGO_URI is not set; using memory storage.');
    app.locals.useMemoryStore = true;
  }

  if (!app.locals.useMemoryStore) {
    await Product.collection.updateMany(
      { reorderLevel: { $exists: false } },
      { $set: { reorderLevel: 5 } },
    );
    await Product.collection.updateMany(
      { isDeleted: { $exists: false } },
      { $set: { isDeleted: false } },
    );
    const legacyProducts = await Product.collection.find({ sku: { $exists: false } }, { projection: { _id: 1 } }).toArray();
    for (const product of legacyProducts) {
      await Product.collection.updateOne(
        { _id: product._id },
        { $set: { sku: `SKU-${new mongoose.Types.ObjectId().toString().slice(-8).toUpperCase()}` } },
      );
    }
  }

  if (process.env.BOOTSTRAP_ADMIN_EMAIL && process.env.BOOTSTRAP_ADMIN_PASSWORD) {
    const email = process.env.BOOTSTRAP_ADMIN_EMAIL.trim().toLowerCase();
    const password = process.env.BOOTSTRAP_ADMIN_PASSWORD;
    if (password.length < 10) throw new Error('BOOTSTRAP_ADMIN_PASSWORD must be at least 10 characters.');
    const existing = app.locals.useMemoryStore
      ? app.locals.memoryUsers.some((user) => user.email === email)
      : await User.exists({ email });
    if (!existing) {
      const user = {
        fullName: process.env.BOOTSTRAP_ADMIN_NAME || 'StockFlow Admin',
        email,
        password: await bcrypt.hash(password, 12),
        phone: '',
        role: 'Admin',
      };
      if (app.locals.useMemoryStore) {
        user._id = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
        app.locals.memoryUsers.push(user);
      } else {
        await User.create(user);
      }
      console.log('Bootstrap administrator account created.');
    }
  }

  app.listen(PORT, () => {
    console.log(`StockFlow backend running at http://localhost:${PORT}`);
  });
}

start();
