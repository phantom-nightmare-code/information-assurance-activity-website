const express = require('express');
const { listCategories, createCategory, deleteCategory } = require('../controller/categoryController');
const { allowRoles } = require('../middleware/auth');

const router = express.Router();
router.get('/', listCategories);
router.post('/', allowRoles('Admin', 'Manager'), createCategory);
router.delete('/:id', allowRoles('Admin', 'Manager'), deleteCategory);
module.exports = router;
