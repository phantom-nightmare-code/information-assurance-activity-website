const express = require('express');
const {
  listSuppliers, createSupplier, updateSupplier, deleteSupplier,
} = require('../controller/supplierController');
const { allowRoles } = require('../middleware/auth');

const router = express.Router();
router.get('/', listSuppliers);
router.post('/', allowRoles('Admin', 'Manager'), createSupplier);
router.put('/:id', allowRoles('Admin', 'Manager'), updateSupplier);
router.delete('/:id', allowRoles('Admin', 'Manager'), deleteSupplier);
module.exports = router;
