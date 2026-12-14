const test = require('node:test');
const assert = require('node:assert/strict');
const { createProduct } = require('../controller/productController');
const { createMovement } = require('../controller/movementController');
const { allowRoles } = require('../middleware/auth');

function makeResponse() {
  return {
    statusCode: 200,
    body: undefined,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(body) {
      this.body = body;
      return this;
    },
  };
}

function makeRequest(body, product = { _id: 'p-1', name: 'Test stock', quantity: 5, reorderLevel: 3 }) {
  return {
    body,
    params: { id: product._id },
    user: { id: 'u-1', fullName: 'Inventory Manager' },
    app: {
      locals: {
        useMemoryStore: true,
        memoryProducts: [product],
        memoryMovements: [],
        memoryCategories: [],
        memorySuppliers: [],
      },
    },
  };
}

test('opening quantity is recorded as an attributed stock-in movement', async () => {
  const req = makeRequest({
    name: 'Keyboard',
    quantity: 4,
    price: 250,
    reorderLevel: 2,
  });
  const res = makeResponse();

  await createProduct(req, res);

  assert.equal(res.statusCode, 201);
  assert.equal(req.app.locals.memoryMovements.length, 1);
  assert.equal(req.app.locals.memoryMovements[0].beforeQuantity, 0);
  assert.equal(req.app.locals.memoryMovements[0].afterQuantity, 4);
  assert.equal(req.app.locals.memoryMovements[0].userName, 'Inventory Manager');
});

test('stock-out cannot reduce inventory below zero', async () => {
  const req = makeRequest({ type: 'Stock-Out', quantity: 6, reason: 'Order' });
  const res = makeResponse();

  await createMovement(req, res);

  assert.equal(res.statusCode, 400);
  assert.equal(req.app.locals.memoryProducts[0].quantity, 5);
  assert.equal(req.app.locals.memoryMovements.length, 0);
});

test('a valid movement records the before and after balance', async () => {
  const req = makeRequest({ type: 'Stock-Out', quantity: 2, reason: 'Order fulfilled' });
  const res = makeResponse();

  await createMovement(req, res);

  assert.equal(res.statusCode, 201);
  assert.equal(req.app.locals.memoryProducts[0].quantity, 3);
  assert.equal(res.body.beforeQuantity, 5);
  assert.equal(res.body.afterQuantity, 3);
  assert.equal(res.body.userName, 'Inventory Manager');
});

test('viewers are denied manager-only actions', () => {
  const middleware = allowRoles('Admin', 'Manager');
  const req = { user: { role: 'Viewer' } };
  const res = makeResponse();
  let continued = false;

  middleware(req, res, () => { continued = true; });

  assert.equal(res.statusCode, 403);
  assert.equal(continued, false);
});
