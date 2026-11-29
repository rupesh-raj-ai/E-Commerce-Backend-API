const express = require('express');
const db = require('../db');
const { authenticate, requireAdmin } = require('../middleware/auth');

const router = express.Router();
router.use(authenticate);

const STATUSES = ['Pending', 'Processing', 'Shipped', 'Delivered', 'Cancelled'];

function orderWithItems(orderId) {
  const order = db.prepare('SELECT * FROM orders WHERE id = ?').get(orderId);
  if (!order) return null;
  order.items = db.prepare('SELECT product_id, name, price, quantity FROM order_items WHERE order_id = ?').all(orderId);
  return order;
}

// POST /api/orders — place an order from the cart.
// Verifies stock, stores items + total, reduces inventory, clears the cart. All in one transaction.
router.post('/', (req, res) => {
  const cart = db
    .prepare(
      `SELECT ci.product_id, p.name, p.price, p.stock, ci.quantity
       FROM cart_items ci JOIN products p ON p.id = ci.product_id
       WHERE ci.user_id = ? ORDER BY ci.id`
    )
    .all(req.user.id);
  if (cart.length === 0) return res.status(400).json({ error: 'Your cart is empty.' });

  for (const item of cart) {
    if (item.quantity > item.stock) {
      return res.status(400).json({
        error: `Not enough stock for "${item.name}": ${item.quantity} requested, ${item.stock} available.`,
      });
    }
  }
  const total = Math.round(cart.reduce((sum, i) => sum + i.price * i.quantity, 0) * 100) / 100;

  db.exec('BEGIN');
  try {
    const result = db
      .prepare('INSERT INTO orders (user_id, total_amount, status) VALUES (?, ?, ?)')
      .run(req.user.id, total, 'Pending');
    const orderId = Number(result.lastInsertRowid);
    const insertItem = db.prepare(
      'INSERT INTO order_items (order_id, product_id, name, price, quantity) VALUES (?, ?, ?, ?, ?)'
    );
    const reduceStock = db.prepare('UPDATE products SET stock = stock - ? WHERE id = ?');
    for (const item of cart) {
      insertItem.run(orderId, item.product_id, item.name, item.price, item.quantity);
      reduceStock.run(item.quantity, item.product_id);
    }
    db.prepare('DELETE FROM cart_items WHERE user_id = ?').run(req.user.id);
    db.exec('COMMIT');
    res.status(201).json({ order: orderWithItems(orderId) });
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
});

// GET /api/orders/my-orders — the customer's own orders.
router.get('/my-orders', (req, res) => {
  const orders = db
    .prepare('SELECT * FROM orders WHERE user_id = ? ORDER BY id DESC')
    .all(req.user.id)
    .map((o) => orderWithItems(o.id));
  res.json({ orders });
});

// GET /api/orders — admin sees every order.
router.get('/', requireAdmin, (req, res) => {
  const orders = db
    .prepare(
      `SELECT o.*, u.name AS customer_name, u.email AS customer_email
       FROM orders o JOIN users u ON u.id = o.user_id ORDER BY o.id DESC`
    )
    .all()
    .map((o) => orderWithItems(o.id));
  res.json({ orders });
});

// GET /api/orders/:id — owner or admin.
router.get('/:id', (req, res) => {
  const order = orderWithItems(Number(req.params.id));
  if (!order) return res.status(404).json({ error: 'Order not found.' });
  if (req.user.role !== 'admin' && order.user_id !== req.user.id) {
    return res.status(403).json({ error: 'You can only view your own orders.' });
  }
  res.json({ order });
});

// PATCH /api/orders/:id/status — admin updates status (Pending, Processing, Shipped, Delivered, Cancelled).
router.patch('/:id/status', requireAdmin, (req, res) => {
  const { status } = req.body || {};
  if (!STATUSES.includes(status)) {
    return res.status(400).json({ error: `status must be one of: ${STATUSES.join(', ')}.` });
  }
  const order = db.prepare('SELECT * FROM orders WHERE id = ?').get(Number(req.params.id));
  if (!order) return res.status(404).json({ error: 'Order not found.' });
  db.prepare('UPDATE orders SET status = ? WHERE id = ?').run(status, order.id);
  res.json({ order: orderWithItems(order.id) });
});

module.exports = router;
