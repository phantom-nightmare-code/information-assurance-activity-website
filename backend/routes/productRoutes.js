const express = require('express');
const {
  listProducts,
  createProduct,
  updateProduct,
  archiveProduct,
  restoreProduct,
} = require('../controller/productController');
const { allowRoles } = require('../middleware/auth');

const router = express.Router();

router.route('/')
  .get(listProducts)
  .post(allowRoles('Admin', 'Manager'), createProduct);

router.route('/:id')
  .put(allowRoles('Admin', 'Manager'), updateProduct)
  .delete(allowRoles('Admin'), archiveProduct);
router.post('/:id/restore', allowRoles('Admin'), restoreProduct);
router.post('/:id/archive', allowRoles('Admin'), archiveProduct);

module.exports = router;
