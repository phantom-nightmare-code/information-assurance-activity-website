const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');
const User = require('../models/User');
const { cleanText } = require('../lib/input');

function publicUser(user) {
  return {
    id: user._id,
    fullName: user.fullName,
    email: user.email,
    phone: user.phone || '',
    role: user.role,
  };
}

function issueToken(req, user) {
  const payload = { id: String(user._id), email: user.email, fullName: user.fullName, role: user.role };
  return jwt.sign(payload, req.app.locals.jwtSecret, { expiresIn: '8h' });
}

function userStore(req) {
  return req.app.locals.useMemoryStore ? req.app.locals.memoryUsers : null;
}

async function register(req, res) {
  const fullName = cleanText(req.body.fullName, 100);
  const email = cleanText(req.body.email, 254).toLowerCase();
  const password = typeof req.body.password === 'string' ? req.body.password : '';
  if (
    fullName.length < 2
    || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
    || password.length < 10
    || Buffer.byteLength(password, 'utf8') > 72
  ) {
    return res.status(400).json({ message: 'Enter a name, valid email, and a password between 10 and 72 bytes.' });
  }

  try {
    const users = userStore(req);
    const exists = users
      ? users.some((item) => item.email === email)
      : await User.exists({ email });
    if (exists) return res.status(409).json({ message: 'An account with that email already exists.' });

    const user = {
      _id: users ? `${Date.now()}-${Math.random().toString(36).slice(2)}` : undefined,
      fullName,
      email,
      password: await bcrypt.hash(password, 12),
      phone: '',
      role: 'Viewer',
    };
    if (users) {
      user.createdAt = new Date();
      users.push(user);
    } else {
      await User.create(user);
    }
    const savedUser = users ? user : await User.findOne({ email });
    return res.status(201).json({ user: publicUser(savedUser), token: issueToken(req, savedUser) });
  } catch (error) {
    if (error.code === 11000) return res.status(409).json({ message: 'An account with that email already exists.' });
    console.error('Unable to register account:', error);
    return res.status(500).json({ message: 'Unable to create account.' });
  }
}

async function login(req, res) {
  const email = cleanText(req.body.email, 254).toLowerCase();
  const password = typeof req.body.password === 'string' ? req.body.password : '';
  try {
    const users = userStore(req);
    const user = users
      ? users.find((item) => item.email === email)
      : await User.findOne({ email }).select('+password');
    if (!user || !(await bcrypt.compare(password, user.password))) {
      return res.status(401).json({ message: 'Invalid email or password.' });
    }
    return res.json({ user: publicUser(user), token: issueToken(req, user) });
  } catch (error) {
    console.error('Unable to sign in:', error);
    return res.status(500).json({ message: 'Unable to sign in.' });
  }
}

async function getCurrentUser(req, res) {
  try {
    const users = userStore(req);
    const user = users
      ? users.find((item) => String(item._id) === req.user.id)
      : await User.findById(req.user.id);
    if (!user) return res.status(401).json({ message: 'Account no longer exists.' });
    return res.json({ user: publicUser(user) });
  } catch (error) {
    console.error('Unable to load account:', error);
    return res.status(500).json({ message: 'Unable to load account.' });
  }
}

async function listUsers(req, res) {
  try {
    const users = userStore(req)
      ? userStore(req).map(publicUser)
      : (await User.find().sort({ createdAt: -1 })).map(publicUser);
    return res.json(users);
  } catch (error) {
    console.error('Unable to load users:', error);
    return res.status(500).json({ message: 'Unable to load users.' });
  }
}

async function updateUserRole(req, res) {
  const role = req.body.role;
  if (!['Admin', 'Manager', 'Viewer'].includes(role)) {
    return res.status(400).json({ message: 'Role must be Admin, Manager, or Viewer.' });
  }
  if (!req.app.locals.useMemoryStore && !mongoose.isValidObjectId(req.params.id)) {
    return res.status(400).json({ message: 'Invalid user ID.' });
  }
  try {
    const users = userStore(req);
    if (req.params.id === req.user.id && role !== 'Admin') {
      const otherAdminExists = users
        ? users.some((item) => String(item._id) !== req.user.id && item.role === 'Admin')
        : await User.exists({ _id: { $ne: req.user.id }, role: 'Admin' });
      if (!otherAdminExists) return res.status(400).json({ message: 'Promote another administrator before changing your own role.' });
    }
    const user = users
      ? users.find((item) => String(item._id) === req.params.id)
      : await User.findByIdAndUpdate(req.params.id, { role }, { new: true, runValidators: true });
    if (!user) return res.status(404).json({ message: 'User not found.' });
    if (users) user.role = role;
    return res.json({ user: publicUser(user) });
  } catch (error) {
    console.error('Unable to update user role:', error);
    return res.status(500).json({ message: 'Unable to update user role.' });
  }
}

async function updateProfile(req, res) {
  const fullName = cleanText(req.body.fullName, 100);
  const phone = cleanText(req.body.phone, 40);
  if (fullName.length < 2) return res.status(400).json({ message: 'Name must contain at least two characters.' });
  try {
    const users = userStore(req);
    const user = users
      ? users.find((item) => String(item._id) === req.user.id)
      : await User.findByIdAndUpdate(req.user.id, { fullName, phone }, { new: true, runValidators: true });
    if (!user) return res.status(404).json({ message: 'User not found.' });
    if (users) Object.assign(user, { fullName, phone });
    return res.json({ user: publicUser(user) });
  } catch (error) {
    console.error('Unable to update profile:', error);
    return res.status(500).json({ message: 'Unable to update profile.' });
  }
}

module.exports = { register, login, getCurrentUser, listUsers, updateUserRole, updateProfile };
