const express = require('express');
const { getAnalytics, exportInventory } = require('../controller/analyticsController');

const router = express.Router();
router.get('/', getAnalytics);
router.get('/export', exportInventory);
module.exports = router;
