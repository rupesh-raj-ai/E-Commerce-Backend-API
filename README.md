# E-Commerce Backend API

A complete e-commerce backend where users can browse products, manage a cart and place orders. Built with Node.js, Express, JWT, bcrypt and SQLite (via Node's built-in `node:sqlite`, so there are no native dependencies to compile).

## Features

- **Auth & users** — register/login with bcrypt password hashing and JWT; customer and admin roles.
- **Product management** — name, description, price, category, stock, image URL. Admins add/edit/delete; customers view, search and filter by category and price range.
- **Shopping cart** — add items, change quantities, remove items; cart total always calculated on the server.
- **Order management** — place an order from the cart with stock verification; order items, quantities, total amount, customer ID and status are saved; inventory is reduced on purchase; customers see their own orders; admins update order status (Pending / Processing / Shipped / Delivered / Cancelled).
- **Frontend** — a clean single-page UI (`public/`, served by Express) plus a static demo preview (`docs/`) that runs on GitHub Pages with browser-local data.

## Setup

Requires Node.js 22 or newer (uses the built-in `node:sqlite`, no native dependencies).

```bash
npm install
npm run seed     # creates admin, demo customer and 10 sample products
npm start        # http://localhost:3000
```

Logins after seeding (LOCAL DEMO ONLY — the seed is sample data for your own machine, never run it in production):

| Role     | Email                | Password |
|----------|----------------------|----------|
| Admin    | admin@example.com    | Randomly generated and printed once at seed time |
| Customer | customer@example.com | Customer@123 (demo account) |

Set `ADMIN_EMAIL` / `ADMIN_PASSWORD` env vars before seeding to choose the admin credentials yourself. In production, skip the seed and create the admin with your own values. See `.env.example` for all options.

## Tests

```bash
npm test
```

12 end-to-end tests cover registration, login, roles, product CRUD, search/filters, the full cart flow, order placement with stock checks, inventory reduction, order ownership and admin status updates.

## API Endpoints

| Method | Endpoint | Purpose | Access |
|--------|----------|---------|--------|
| POST | /api/auth/register | Create account (customer) | Public |
| POST | /api/auth/login | Log in, returns JWT | Public |
| GET | /api/products | List products (`?q=&category=&minPrice=&maxPrice=`) | Public |
| GET | /api/products/:id | Product details | Public |
| POST | /api/products | Create product | Admin |
| PUT | /api/products/:id | Edit product | Admin |
| DELETE | /api/products/:id | Delete product | Admin |
| GET | /api/cart | View cart (server-computed total) | Customer |
| POST | /api/cart | Add item `{product_id, quantity}` | Customer |
| PATCH | /api/cart/:productId | Change quantity | Customer |
| DELETE | /api/cart/:productId | Remove item | Customer |
| POST | /api/orders | Place order from cart | Customer |
| GET | /api/orders/my-orders | View own orders | Customer |
| GET | /api/orders | View all orders | Admin |
| GET | /api/orders/:id | Order details (owner or admin) | Customer/Admin |
| PATCH | /api/orders/:id/status | Update order status | Admin |

Send the JWT as `Authorization: Bearer <token>` on protected routes.

## Project structure

```
src/
  index.js            server entry
  app.js              Express app wiring
  db.js               SQLite schema
  seed.js             sample data
  middleware/auth.js  JWT verification + role guard
  routes/             auth, products, cart, orders
public/               single-page frontend (served by Express)
docs/                 static demo preview for GitHub Pages
test/api.test.js      end-to-end API tests
```
