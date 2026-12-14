const express = require('express');
const { listMovements, createMovement } = require('../controller/movementController');
const { allowRoles } = require('../middleware/auth');

const router = express.Router();
router.get('/', listMovements);
router.post('/:id', allowRoles('Admin', 'Manager'), createMovement);
module.exports = router;
