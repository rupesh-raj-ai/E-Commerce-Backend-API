// LOCAL DEMO SEED ONLY — sample data for trying the app on your own machine.
// Do NOT run this against a production database: it creates demo products and
// demo accounts. In production, create the admin user with ADMIN_EMAIL and
// ADMIN_PASSWORD set to your own values (or through a migration you control).
//
// Usage: node src/seed.js
const crypto = require('node:crypto');
const bcrypt = require('bcryptjs');
const db = require('./db');

const ADMIN_EMAIL = (process.env.ADMIN_EMAIL || 'admin@example.com').toLowerCase();
// No default password in code: generate a random one unless the operator sets it.
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || crypto.randomBytes(4).toString('hex');
const passwordWasGenerated = !process.env.ADMIN_PASSWORD;

function seed() {
  if (!db.prepare('SELECT id FROM users WHERE email = ?').get(ADMIN_EMAIL)) {
    db.prepare('INSERT INTO users (name, email, password_hash, role) VALUES (?, ?, ?, ?)').run(
      'Admin', ADMIN_EMAIL, bcrypt.hashSync(ADMIN_PASSWORD, 10), 'admin'
    );
    console.log(`Admin created: ${ADMIN_EMAIL}`);
    if (passwordWasGenerated) {
      console.log(`Generated admin password (shown once, save it): ${ADMIN_PASSWORD}`);
      console.log('Tip: set ADMIN_EMAIL and ADMIN_PASSWORD before seeding to choose your own.');
    }
  }
  if (!db.prepare('SELECT id FROM users WHERE email = ?').get('customer@example.com')) {
    db.prepare('INSERT INTO users (name, email, password_hash, role) VALUES (?, ?, ?, ?)').run(
      'Demo Customer', 'customer@example.com', bcrypt.hashSync('Customer@123', 10), 'customer'
    );
    console.log('Demo customer created: customer@example.com / Customer@123 (local demo account)');
  }

  const count = db.prepare('SELECT COUNT(*) AS n FROM products').get().n;
  if (count === 0) {
    const products = [
      ['Wireless Bluetooth Headphones', 'Over-ear headphones with 40h battery life and active noise cancellation.', 2499, 'Electronics', 25, 'images/headphones.svg'],
      ['Smartphone Stand', 'Adjustable aluminium stand for phones and small tablets.', 499, 'Electronics', 60, 'images/stand.svg'],
      ['USB-C Fast Charger 65W', 'GaN fast charger with dual USB-C ports.', 1499, 'Electronics', 40, 'images/charger.svg'],
      ['Cotton Graphic T-Shirt', '100% combed cotton, regular fit, sizes S-XXL.', 799, 'Clothing', 100, 'images/tshirt.svg'],
      ['Denim Jacket', 'Classic blue denim jacket with brass buttons.', 2199, 'Clothing', 15, 'images/jacket.svg'],
      ['Running Shoes', 'Lightweight mesh running shoes with cushioned sole.', 3299, 'Clothing', 30, 'images/shoes.svg'],
      ['The Pragmatic Programmer', 'Classic software development book, 2nd edition.', 899, 'Books', 50, 'images/book1.svg'],
      ['Atomic Habits', 'James Clear\'s bestseller on building good habits.', 599, 'Books', 80, 'images/book2.svg'],
      ['Ceramic Coffee Mug', '350ml matte-finish mug, dishwasher safe.', 349, 'Home', 120, 'images/mug.svg'],
      ['LED Desk Lamp', 'Dimmable desk lamp with 3 colour temperatures.', 1199, 'Home', 45, 'images/lamp.svg'],
    ];
    const insert = db.prepare(
      'INSERT INTO products (name, description, price, category, stock, image_url) VALUES (?, ?, ?, ?, ?, ?)'
    );
    for (const p of products) insert.run(...p);
    console.log(`Seeded ${products.length} demo products.`);
  } else {
    console.log(`Products table already has ${count} rows, skipping product seed.`);
  }
}

seed();
