// End-to-end API tests: node --test test/
// Uses a throwaway SQLite file and a live ephemeral server.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

process.env.DB_PATH = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'ecom-test-')), 'test.db');
process.env.JWT_SECRET = 'test-secret';

const app = require('../src/app');
const bcrypt = require('bcryptjs');
const db = require('../src/db');

let server;
let base;

before(async () => {
  // Seed an admin directly (register only creates customers).
  db.prepare('INSERT INTO users (name, email, password_hash, role) VALUES (?, ?, ?, ?)').run(
    'Admin', 'admin@test.com', bcrypt.hashSync('adminpass', 10), 'admin'
  );
  await new Promise((resolve) => {
    server = app.listen(0, () => {
      base = `http://127.0.0.1:${server.address().port}`;
      resolve();
    });
  });
});

after(() => server.close());

async function api(method, url, { body, token } = {}) {
  const res = await fetch(base + url, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: res.status, json: await res.json() };
}

let customerToken;
let customer2Token;
let adminToken;
let productId;

test('register creates a customer and returns a JWT', async () => {
  const r = await api('POST', '/api/auth/register', {
    body: { name: 'Ravi', email: 'ravi@test.com', password: 'secret123' },
  });
  assert.equal(r.status, 201);
  assert.equal(r.json.user.role, 'customer');
  assert.ok(r.json.token);
  customerToken = r.json.token;
});

test('register rejects duplicate email and weak password', async () => {
  let r = await api('POST', '/api/auth/register', {
    body: { name: 'Ravi2', email: 'ravi@test.com', password: 'secret123' },
  });
  assert.equal(r.status, 409);
  r = await api('POST', '/api/auth/register', {
    body: { name: 'X', email: 'x@test.com', password: '123' },
  });
  assert.equal(r.status, 400);
});

test('login works with bcrypt-hashed password, rejects wrong password', async () => {
  const ok = await api('POST', '/api/auth/login', { body: { email: 'ravi@test.com', password: 'secret123' } });
  assert.equal(ok.status, 200);
  assert.ok(ok.json.token);
  const bad = await api('POST', '/api/auth/login', { body: { email: 'ravi@test.com', password: 'wrong' } });
  assert.equal(bad.status, 401);
  // Password is stored hashed, never in plain text.
  const row = db.prepare('SELECT password_hash FROM users WHERE email = ?').get('ravi@test.com');
  assert.ok(row.password_hash.startsWith('$2'));
  assert.notEqual(row.password_hash, 'secret123');
});

test('admin login (role-based access)', async () => {
  const r = await api('POST', '/api/auth/login', { body: { email: 'admin@test.com', password: 'adminpass' } });
  assert.equal(r.status, 200);
  assert.equal(r.json.user.role, 'admin');
  adminToken = r.json.token;
});

test('only admins can create products', async () => {
  const noAuth = await api('POST', '/api/products', {
    body: { name: 'Nope', price: 10, category: 'X', stock: 1 },
  });
  assert.equal(noAuth.status, 401);
  const asCustomer = await api('POST', '/api/products', {
    token: customerToken,
    body: { name: 'Nope', price: 10, category: 'X', stock: 1 },
  });
  assert.equal(asCustomer.status, 403);
  const asAdmin = await api('POST', '/api/products', {
    token: adminToken,
    body: { name: 'Test Phone', description: 'A phone', price: 999.5, category: 'Electronics', stock: 5, image_url: 'http://img/phone.png' },
  });
  assert.equal(asAdmin.status, 201);
  productId = asAdmin.json.product.id;
  // A second, cheap product in another category for filter tests.
  const p2 = await api('POST', '/api/products', {
    token: adminToken,
    body: { name: 'Test Mug', price: 100, category: 'Home', stock: 2 },
  });
  assert.equal(p2.status, 201);
});

test('customers can view, search and filter products', async () => {
  const list = await api('GET', '/api/products');
  assert.equal(list.status, 200);
  assert.equal(list.json.products.length, 2);

  const search = await api('GET', '/api/products?q=phone');
  assert.equal(search.json.products.length, 1);
  assert.equal(search.json.products[0].name, 'Test Phone');

  const byCat = await api('GET', '/api/products?category=Home');
  assert.equal(byCat.json.products.length, 1);
  assert.equal(byCat.json.products[0].name, 'Test Mug');

  const byPrice = await api('GET', '/api/products?minPrice=50&maxPrice=200');
  assert.equal(byPrice.json.products.length, 1);
  assert.equal(byPrice.json.products[0].name, 'Test Mug');

  const detail = await api('GET', `/api/products/${productId}`);
  assert.equal(detail.status, 200);
  assert.equal(detail.json.product.price, 999.5);
});

test('admin can edit and delete products', async () => {
  const upd = await api('PUT', `/api/products/${productId}`, {
    token: adminToken,
    body: { price: 899 },
  });
  assert.equal(upd.status, 200);
  assert.equal(upd.json.product.price, 899);
});

test('cart: add, view with server-computed total, change quantity, remove', async () => {
  let r = await api('POST', '/api/cart', { token: customerToken, body: { product_id: productId, quantity: 2 } });
  assert.equal(r.status, 201);
  assert.equal(r.json.total, 1798); // 899 * 2, computed server-side

  r = await api('PATCH', `/api/cart/${productId}`, { token: customerToken, body: { quantity: 3 } });
  assert.equal(r.status, 200);
  assert.equal(r.json.items[0].quantity, 3);
  assert.equal(r.json.total, 2697);

  // Overstock rejected.
  r = await api('PATCH', `/api/cart/${productId}`, { token: customerToken, body: { quantity: 99 } });
  assert.equal(r.status, 400);

  r = await api('DELETE', `/api/cart/${productId}`, { token: customerToken });
  assert.equal(r.status, 200);
  assert.equal(r.json.items.length, 0);
  assert.equal(r.json.total, 0);
});

test('orders: place from cart, stock reduced, total saved, cart cleared', async () => {
  await api('POST', '/api/cart', { token: customerToken, body: { product_id: productId, quantity: 2 } });
  const before = db.prepare('SELECT stock FROM products WHERE id = ?').get(productId).stock;

  const r = await api('POST', '/api/orders', { token: customerToken });
  assert.equal(r.status, 201);
  assert.equal(r.json.order.total_amount, 1798);
  assert.equal(r.json.order.status, 'Pending');
  assert.equal(r.json.order.items.length, 1);
  assert.equal(r.json.order.items[0].quantity, 2);

  const after = db.prepare('SELECT stock FROM products WHERE id = ?').get(productId).stock;
  assert.equal(after, before - 2);

  const cart = await api('GET', '/api/cart', { token: customerToken });
  assert.equal(cart.json.items.length, 0);
});

test('order fails when stock is insufficient', async () => {
  // Mug has stock 2; try ordering 5.
  const mug = db.prepare("SELECT id FROM products WHERE name = 'Test Mug'").get();
  await api('POST', '/api/cart', { token: customerToken, body: { product_id: mug.id, quantity: 2 } });
  const other = await api('POST', '/api/auth/register', {
    body: { name: 'Meena', email: 'meena@test.com', password: 'secret123' },
  });
  customer2Token = other.json.token;
  // Second customer buys both mugs first.
  await api('POST', '/api/cart', { token: customer2Token, body: { product_id: mug.id, quantity: 2 } });
  const ok = await api('POST', '/api/orders', { token: customer2Token });
  assert.equal(ok.status, 201);
  // Now customer 1's cart (2 mugs) exceeds remaining stock (0).
  const fail = await api('POST', '/api/orders', { token: customerToken });
  assert.equal(fail.status, 400);
  assert.match(fail.json.error, /Not enough stock/);
});

test('customers see only their own orders; admins see all and update status', async () => {
  const mine = await api('GET', '/api/orders/my-orders', { token: customerToken });
  assert.equal(mine.status, 200);
  assert.equal(mine.json.orders.length, 1);

  const mine2 = await api('GET', '/api/orders/my-orders', { token: customer2Token });
  assert.equal(mine2.json.orders.length, 1);
  const otherOrderId = mine2.json.orders[0].id;

  // Customer 1 cannot read customer 2's order.
  const forbidden = await api('GET', `/api/orders/${otherOrderId}`, { token: customerToken });
  assert.equal(forbidden.status, 403);

  // Customer cannot update status or list all orders.
  let r = await api('PATCH', `/api/orders/${otherOrderId}/status`, {
    token: customerToken,
    body: { status: 'Shipped' },
  });
  assert.equal(r.status, 403);
  r = await api('GET', '/api/orders', { token: customerToken });
  assert.equal(r.status, 403);

  // Admin updates status through the lifecycle.
  const all = await api('GET', '/api/orders', { token: adminToken });
  assert.equal(all.status, 200);
  assert.equal(all.json.orders.length, 2);
  for (const status of ['Processing', 'Shipped', 'Delivered']) {
    const upd = await api('PATCH', `/api/orders/${otherOrderId}/status`, {
      token: adminToken,
      body: { status },
    });
    assert.equal(upd.status, 200);
    assert.equal(upd.json.order.status, status);
  }
  // Invalid status rejected.
  const bad = await api('PATCH', `/api/orders/${otherOrderId}/status`, {
    token: adminToken,
    body: { status: 'Banana' },
  });
  assert.equal(bad.status, 400);
});

test('admin deletes a product', async () => {
  const mug = db.prepare("SELECT id FROM products WHERE name = 'Test Mug'").get();
  const r = await api('DELETE', `/api/products/${mug.id}`, { token: adminToken });
  assert.equal(r.status, 200);
  const gone = await api('GET', `/api/products/${mug.id}`);
  assert.equal(gone.status, 404);
});
