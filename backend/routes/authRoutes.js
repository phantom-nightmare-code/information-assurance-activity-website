const express = require('express');
const {
  register, login, getCurrentUser, listUsers, updateUserRole, updateProfile,
} = require('../controller/authController');
const { requireAuth, allowRoles } = require('../middleware/auth');

const router = express.Router();
router.post('/register', register);
router.post('/login', login);
router.get('/me', requireAuth, getCurrentUser);
router.put('/me', requireAuth, updateProfile);
router.get('/users', requireAuth, allowRoles('Admin'), listUsers);
router.patch('/users/:id/role', requireAuth, allowRoles('Admin'), updateUserRole);

module.exports = router;
