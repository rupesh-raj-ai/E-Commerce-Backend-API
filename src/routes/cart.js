const express = require('express');
const db = require('../db');
const { authenticate } = require('../middleware/auth');

const router = express.Router();
router.use(authenticate);

function cartWithTotal(userId) {
  const items = db
    .prepare(
      `SELECT ci.product_id, p.name, p.price, p.image_url, p.stock, ci.quantity,
              ROUND(p.price * ci.quantity, 2) AS line_total
       FROM cart_items ci JOIN products p ON p.id = ci.product_id
       WHERE ci.user_id = ? ORDER BY ci.id`
    )
    .all(userId);
  const total = Math.round(items.reduce((sum, i) => sum + i.line_total, 0) * 100) / 100;
  return { items, total };
}

// GET /api/cart — view cart; total is always computed on the server.
router.get('/', (req, res) => {
  res.json(cartWithTotal(req.user.id));
});

// POST /api/cart — add a product to the cart { product_id, quantity }.
router.post('/', (req, res) => {
  const productId = Number((req.body || {}).product_id);
  const quantity = Number((req.body || {}).quantity ?? 1);
  if (!Number.isInteger(productId)) return res.status(400).json({ error: 'product_id is required.' });
  if (!Number.isInteger(quantity) || quantity < 1) {
    return res.status(400).json({ error: 'quantity must be an integer >= 1.' });
  }
  const product = db.prepare('SELECT * FROM products WHERE id = ?').get(productId);
  if (!product) return res.status(404).json({ error: 'Product not found.' });
  const existing = db
    .prepare('SELECT quantity FROM cart_items WHERE user_id = ? AND product_id = ?')
    .get(req.user.id, productId);
  const newQty = (existing ? existing.quantity : 0) + quantity;
  if (newQty > product.stock) {
    return res.status(400).json({ error: `Only ${product.stock} unit(s) of "${product.name}" in stock.` });
  }
  db.prepare(
    `INSERT INTO cart_items (user_id, product_id, quantity) VALUES (?, ?, ?)
     ON CONFLICT (user_id, product_id) DO UPDATE SET quantity = excluded.quantity`
  ).run(req.user.id, productId, newQty);
  res.status(201).json(cartWithTotal(req.user.id));
});

// PATCH /api/cart/:productId — change quantity { quantity }.
router.patch('/:productId', (req, res) => {
  const productId = Number(req.params.productId);
  const quantity = Number((req.body || {}).quantity);
  if (!Number.isInteger(quantity) || quantity < 1) {
    return res.status(400).json({ error: 'quantity must be an integer >= 1.' });
  }
  const item = db
    .prepare('SELECT * FROM cart_items WHERE user_id = ? AND product_id = ?')
    .get(req.user.id, productId);
  if (!item) return res.status(404).json({ error: 'Item not in cart.' });
  const product = db.prepare('SELECT * FROM products WHERE id = ?').get(productId);
  if (quantity > product.stock) {
    return res.status(400).json({ error: `Only ${product.stock} unit(s) of "${product.name}" in stock.` });
  }
  db.prepare('UPDATE cart_items SET quantity = ? WHERE user_id = ? AND product_id = ?').run(
    quantity, req.user.id, productId
  );
  res.json(cartWithTotal(req.user.id));
});

// DELETE /api/cart/:productId — remove an item from the cart.
router.delete('/:productId', (req, res) => {
  const productId = Number(req.params.productId);
  const result = db
    .prepare('DELETE FROM cart_items WHERE user_id = ? AND product_id = ?')
    .run(req.user.id, productId);
  if (result.changes === 0) return res.status(404).json({ error: 'Item not in cart.' });
  res.json(cartWithTotal(req.user.id));
});

module.exports = router;
