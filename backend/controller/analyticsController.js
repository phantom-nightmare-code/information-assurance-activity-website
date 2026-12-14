const Product = require('../models/Product');
const StockMovement = require('../models/StockMovement');

async function getAnalytics(req, res) {
  try {
    const categoryNames = req.app.locals.useMemoryStore
      ? new Map(req.app.locals.memoryCategories.map((item) => [item._id, item.name]))
      : null;
    const products = req.app.locals.useMemoryStore
      ? req.app.locals.memoryProducts.filter((product) => !product.isDeleted)
      : await Product.find({ isDeleted: false }).populate('category', 'name').sort({ updatedAt: -1 });
    const lowStock = products.filter((product) => product.quantity <= product.reorderLevel);
    const recentMovements = req.app.locals.useMemoryStore
      ? req.app.locals.memoryMovements.slice(0, 8)
      : await StockMovement.find().sort({ createdAt: -1 }).limit(8);
    const categories = products.reduce((totals, product) => {
      const name = product.category && product.category.name
        ? product.category.name
        : categoryNames && categoryNames.get(String(product.category)) || 'Uncategorized';
      totals[name] = (totals[name] || 0) + Number(product.quantity);
      return totals;
    }, {});
    return res.json({
      productCount: products.length,
      totalUnits: products.reduce((total, product) => total + Number(product.quantity), 0),
      inventoryValue: products.reduce((total, product) => total + (Number(product.quantity) * Number(product.price)), 0),
      lowStockCount: lowStock.length,
      lowStockProducts: lowStock.slice(0, 10),
      recentlyUpdated: products.slice(0, 5),
      recentMovements,
      categoryUnits: categories,
    });
  } catch (error) {
    console.error('Unable to build analytics:', error);
    return res.status(500).json({ message: 'Unable to build dashboard analytics.' });
  }
}

function csvCell(value) {
  const text = String(value == null ? '' : value);
  const safe = /^[\s]*[=+\-@]/.test(text) ? `'${text}` : text;
  return `"${safe.replace(/"/g, '""')}"`;
}

function xmlCell(value, type) {
  const text = String(value == null ? '' : value)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&apos;');
  return `<Cell><Data ss:Type="${type}">${text}</Data></Cell>`;
}

async function exportInventory(req, res) {
  try {
    const products = req.app.locals.useMemoryStore
      ? req.app.locals.memoryProducts.filter((item) => !item.isDeleted).map((item) => ({
          ...item,
          category: req.app.locals.memoryCategories.find((category) => category._id === String(item.category)),
          supplier: req.app.locals.memorySuppliers.find((supplier) => supplier._id === String(item.supplier)),
        }))
      : await Product.find({ isDeleted: false }).populate('category', 'name').populate('supplier', 'name').sort({ name: 1 });
    const rows = [
      ['SKU', 'Product', 'Category', 'Supplier', 'Quantity', 'Reorder point', 'Unit price', 'Stock value'],
      ...products.map((item) => [
        item.sku,
        item.name,
        item.category && item.category.name ? item.category.name : '',
        item.supplier && item.supplier.name ? item.supplier.name : '',
        item.quantity,
        item.reorderLevel,
        item.price,
        item.quantity * item.price,
      ]),
    ];
    if (req.query.format === 'excel') {
      const sheetRows = rows.map((row, rowIndex) => `<Row>${row.map((cell, index) => {
        const numeric = rowIndex > 0 && index >= 4;
        return xmlCell(cell, numeric ? 'Number' : 'String');
      }).join('')}</Row>`).join('');
      const workbook = `<?xml version="1.0"?><Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet" xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet"><Worksheet ss:Name="Inventory"><Table>${sheetRows}</Table></Worksheet></Workbook>`;
      res.set('Content-Type', 'application/vnd.ms-excel; charset=utf-8');
      res.set('Content-Disposition', 'attachment; filename="stockflow-inventory.xls"');
      return res.send(workbook);
    }
    const csv = rows.map((row) => row.map(csvCell).join(',')).join('\r\n');
    res.set('Content-Type', 'text/csv; charset=utf-8');
    res.set('Content-Disposition', 'attachment; filename="stockflow-inventory.csv"');
    return res.send(`\uFEFF${csv}`);
  } catch (error) {
    console.error('Unable to export inventory:', error);
    return res.status(500).json({ message: 'Unable to export inventory.' });
  }
}

module.exports = { getAnalytics, exportInventory };
