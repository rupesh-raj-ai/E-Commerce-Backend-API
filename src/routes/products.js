const express = require('express');
const db = require('../db');
const { authenticate, requireAdmin } = require('../middleware/auth');

const router = express.Router();

function validateProduct(body, partial = false) {
  const errors = [];
  const has = (k) => body[k] !== undefined;
  if (!partial || has('name')) {
    if (!body.name || typeof body.name !== 'string' || !body.name.trim()) errors.push('name is required');
  }
  if (!partial || has('price')) {
    const p = Number(body.price);
    if (body.price === undefined || Number.isNaN(p) || p < 0) errors.push('price must be a number >= 0');
  }
  if (!partial || has('category')) {
    if (!body.category || typeof body.category !== 'string' || !body.category.trim()) errors.push('category is required');
  }
  if (!partial || has('stock')) {
    const s = Number(body.stock);
    if (body.stock === undefined || !Number.isInteger(s) || s < 0) errors.push('stock must be an integer >= 0');
  }
  return errors;
}

// GET /api/products — public list with search (q), category and price-range filters.
router.get('/', (req, res) => {
  const { q, category, minPrice, maxPrice } = req.query;
  const where = [];
  const params = [];
  if (q && String(q).trim()) {
    where.push('(name LIKE ? OR description LIKE ?)');
    const like = `%${String(q).trim()}%`;
    params.push(like, like);
  }
  if (category && String(category).trim()) {
    where.push('LOWER(category) = LOWER(?)');
    params.push(String(category).trim());
  }
  if (minPrice !== undefined && minPrice !== '') {
    const min = Number(minPrice);
    if (Number.isNaN(min)) return res.status(400).json({ error: 'minPrice must be a number.' });
    where.push('price >= ?');
    params.push(min);
  }
  if (maxPrice !== undefined && maxPrice !== '') {
    const max = Number(maxPrice);
    if (Number.isNaN(max)) return res.status(400).json({ error: 'maxPrice must be a number.' });
    where.push('price <= ?');
    params.push(max);
  }
  const sql = `SELECT id, name, description, price, category, stock, image_url, created_at
               FROM products ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
               ORDER BY id`;
  res.json({ products: db.prepare(sql).all(...params) });
});

// GET /api/products/categories — helper for filter dropdowns.
router.get('/categories', (req, res) => {
  const rows = db.prepare('SELECT DISTINCT category FROM products ORDER BY category').all();
  res.json({ categories: rows.map((r) => r.category) });
});

// GET /api/products/:id — public product details.
router.get('/:id', (req, res) => {
  const product = db.prepare('SELECT * FROM products WHERE id = ?').get(Number(req.params.id));
  if (!product) return res.status(404).json({ error: 'Product not found.' });
  res.json({ product });
});

// POST /api/products — admin creates a product.
router.post('/', authenticate, requireAdmin, (req, res) => {
  const errors = validateProduct(req.body || {});
  if (errors.length) return res.status(400).json({ error: errors.join('; ') });
  const { name, description = '', price, category, stock, image_url = '' } = req.body;
  const result = db
    .prepare('INSERT INTO products (name, description, price, category, stock, image_url) VALUES (?, ?, ?, ?, ?, ?)')
    .run(name.trim(), String(description), Number(price), category.trim(), Number(stock), String(image_url));
  const product = db.prepare('SELECT * FROM products WHERE id = ?').get(Number(result.lastInsertRowid));
  res.status(201).json({ product });
});

// PUT /api/products/:id — admin edits a product.
router.put('/:id', authenticate, requireAdmin, (req, res) => {
  const id = Number(req.params.id);
  const product = db.prepare('SELECT * FROM products WHERE id = ?').get(id);
  if (!product) return res.status(404).json({ error: 'Product not found.' });
  const errors = validateProduct(req.body || {}, true);
  if (errors.length) return res.status(400).json({ error: errors.join('; ') });
  const b = req.body || {};
  db.prepare(
    `UPDATE products SET name = ?, description = ?, price = ?, category = ?, stock = ?, image_url = ? WHERE id = ?`
  ).run(
    b.name !== undefined ? String(b.name).trim() : product.name,
    b.description !== undefined ? String(b.description) : product.description,
    b.price !== undefined ? Number(b.price) : product.price,
    b.category !== undefined ? String(b.category).trim() : product.category,
    b.stock !== undefined ? Number(b.stock) : product.stock,
    b.image_url !== undefined ? String(b.image_url) : product.image_url,
    id
  );
  res.json({ product: db.prepare('SELECT * FROM products WHERE id = ?').get(id) });
});

// DELETE /api/products/:id — admin deletes a product.
router.delete('/:id', authenticate, requireAdmin, (req, res) => {
  const id = Number(req.params.id);
  const result = db.prepare('DELETE FROM products WHERE id = ?').run(id);
  if (result.changes === 0) return res.status(404).json({ error: 'Product not found.' });
  res.json({ message: 'Product deleted.' });
});

module.exports = router;
