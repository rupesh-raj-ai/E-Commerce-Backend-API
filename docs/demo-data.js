/* Demo mode for the static GitHub Pages preview.
   Implements the same API shapes against localStorage so the UI can be
   explored without a server. Clearly labeled in the UI as a demo. */
window.DEMO_MODE = true;

(function () {
  const SEED_PRODUCTS = [
    { id: 1, name: 'Wireless Bluetooth Headphones', description: 'Over-ear headphones with 40h battery life and active noise cancellation.', price: 2499, category: 'Electronics', stock: 25, image_url: 'images/headphones.svg' },
    { id: 2, name: 'Smartphone Stand', description: 'Adjustable aluminium stand for phones and small tablets.', price: 499, category: 'Electronics', stock: 60, image_url: 'images/stand.svg' },
    { id: 3, name: 'USB-C Fast Charger 65W', description: 'GaN fast charger with dual USB-C ports.', price: 1499, category: 'Electronics', stock: 40, image_url: 'images/charger.svg' },
    { id: 4, name: 'Cotton Graphic T-Shirt', description: '100% combed cotton, regular fit, sizes S-XXL.', price: 799, category: 'Clothing', stock: 100, image_url: 'images/tshirt.svg' },
    { id: 5, name: 'Denim Jacket', description: 'Classic blue denim jacket with brass buttons.', price: 2199, category: 'Clothing', stock: 15, image_url: 'images/jacket.svg' },
    { id: 6, name: 'Running Shoes', description: 'Lightweight mesh running shoes with cushioned sole.', price: 3299, category: 'Clothing', stock: 30, image_url: 'images/shoes.svg' },
    { id: 7, name: 'The Pragmatic Programmer', description: 'Classic software development book, 2nd edition.', price: 899, category: 'Books', stock: 50, image_url: 'images/book1.svg' },
    { id: 8, name: 'Atomic Habits', description: "James Clear's bestseller on building good habits.", price: 599, category: 'Books', stock: 80, image_url: 'images/book2.svg' },
    { id: 9, name: 'Ceramic Coffee Mug', description: '350ml matte-finish mug, dishwasher safe.', price: 349, category: 'Home', stock: 120, image_url: 'images/mug.svg' },
    { id: 10, name: 'LED Desk Lamp', description: 'Dimmable desk lamp with 3 colour temperatures.', price: 1199, category: 'Home', stock: 45, image_url: 'images/lamp.svg' },
  ];

  const load = (key, fallback) => JSON.parse(localStorage.getItem(key) || JSON.stringify(fallback));
  const save = (key, val) => localStorage.setItem(key, JSON.stringify(val));

  if (!localStorage.getItem('demo_products')) save('demo_products', SEED_PRODUCTS);

  const products = () => load('demo_products', SEED_PRODUCTS);
  const carts = () => load('demo_carts', {});
  const orders = () => load('demo_orders', []);
  const me = () => JSON.parse(localStorage.getItem('sk_user') || 'null');
  const ok = (json, status = 200) => ({ status, json });
  const err = (error, status) => ({ status, json: { error } });

  const myCart = () => (me() ? carts()[me().email] || {} : {});

  function cartView() {
    const c = myCart();
    const items = Object.entries(c).map(([pid, quantity]) => {
      const p = products().find((x) => x.id === Number(pid));
      return p ? { product_id: p.id, name: p.name, price: p.price, image_url: p.image_url, stock: p.stock, quantity, line_total: Math.round(p.price * quantity * 100) / 100 } : null;
    }).filter(Boolean);
    const total = Math.round(items.reduce((s, i) => s + i.line_total, 0) * 100) / 100;
    return { items, total };
  }

  window.demoApiFetch = async (path, { method = 'GET', body } = {}) => {
    const [pathname, query] = path.split('?');
    const params = new URLSearchParams(query || '');

    if (pathname === '/api/auth/register' && method === 'POST') {
      if (!body.name || !body.email || !body.password || body.password.length < 6) return err('Valid name, email and password (6+ chars) required.', 400);
      const user = { id: Date.now(), name: body.name, email: body.email.toLowerCase(), role: 'customer' };
      return ok({ user, token: 'demo-token' }, 201);
    }
    if (pathname === '/api/auth/login' && method === 'POST') {
      const isAdmin = (body.email || '').toLowerCase() === 'admin@demo.com';
      const user = { id: 1, name: isAdmin ? 'Demo Admin' : body.email.split('@')[0], email: body.email.toLowerCase(), role: isAdmin ? 'admin' : 'customer' };
      return ok({ user, token: 'demo-token' });
    }
    if (pathname === '/api/products' && method === 'GET') {
      let list = products();
      const q = (params.get('q') || '').toLowerCase();
      if (q) list = list.filter((p) => p.name.toLowerCase().includes(q) || p.description.toLowerCase().includes(q));
      const cat = params.get('category');
      if (cat) list = list.filter((p) => p.category.toLowerCase() === cat.toLowerCase());
      if (params.get('minPrice')) list = list.filter((p) => p.price >= Number(params.get('minPrice')));
      if (params.get('maxPrice')) list = list.filter((p) => p.price <= Number(params.get('maxPrice')));
      return ok({ products: list });
    }
    if (pathname === '/api/products/categories') {
      return ok({ categories: [...new Set(products().map((p) => p.category))].sort() });
    }
    if (pathname === '/api/cart' && method === 'GET') return ok(cartView());
    if (pathname === '/api/cart' && method === 'POST') {
      const all = carts();
      const c = myCart();
      const p = products().find((x) => x.id === body.product_id);
      if (!p) return err('Product not found.', 404);
      const qty = (c[body.product_id] || 0) + (body.quantity || 1);
      if (qty > p.stock) return err(`Only ${p.stock} unit(s) in stock.`, 400);
      c[body.product_id] = qty;
      all[me().email] = c;
      save('demo_carts', all);
      return ok(cartView(), 201);
    }
    const cartMatch = pathname.match(/^\/api\/cart\/(\d+)$/);
    if (cartMatch && method === 'PATCH') {
      const all = carts();
      const c = myCart();
      c[Number(cartMatch[1])] = body.quantity;
      all[me().email] = c;
      save('demo_carts', all);
      return ok(cartView());
    }
    if (cartMatch && method === 'DELETE') {
      const all = carts();
      const c = myCart();
      delete c[Number(cartMatch[1])];
      all[me().email] = c;
      save('demo_carts', all);
      return ok(cartView());
    }
    if (pathname === '/api/orders' && method === 'POST') {
      const cart = cartView();
      if (!cart.items.length) return err('Your cart is empty.', 400);
      const all = orders();
      const order = {
        id: all.length + 1,
        user_id: me().id,
        customer_name: me().name,
        customer_email: me().email,
        total_amount: cart.total,
        status: 'Pending',
        items: cart.items.map((i) => ({ product_id: i.product_id, name: i.name, price: i.price, quantity: i.quantity })),
      };
      all.push(order);
      save('demo_orders', all);
      const allCarts = carts();
      allCarts[me().email] = {};
      save('demo_carts', allCarts);
      return ok({ order }, 201);
    }
    if (pathname === '/api/orders/my-orders') {
      return ok({ orders: orders().filter((o) => o.customer_email === me().email).reverse() });
    }
    if (pathname === '/api/orders' && method === 'GET') return ok({ orders: orders().slice().reverse() });
    const statusMatch = pathname.match(/^\/api\/orders\/(\d+)\/status$/);
    if (statusMatch && method === 'PATCH') {
      const all = orders();
      const o = all.find((x) => x.id === Number(statusMatch[1]));
      if (!o) return err('Order not found.', 404);
      o.status = body.status;
      save('demo_orders', all);
      return ok({ order: o });
    }
    const prodMatch = pathname.match(/^\/api\/products\/(\d+)$/);
    if (prodMatch && method === 'PUT') {
      const all = products();
      const p = all.find((x) => x.id === Number(prodMatch[1]));
      if (!p) return err('Product not found.', 404);
      Object.assign(p, body);
      save('demo_products', all);
      return ok({ product: p });
    }
    if (prodMatch && method === 'DELETE') {
      save('demo_products', products().filter((x) => x.id !== Number(prodMatch[1])));
      return ok({ message: 'Product deleted.' });
    }
    if (pathname === '/api/products' && method === 'POST') {
      const all = products();
      const p = { id: Math.max(0, ...all.map((x) => x.id)) + 1, ...body };
      all.push(p);
      save('demo_products', all);
      return ok({ product: p }, 201);
    }
    return err('Not available in demo mode.', 404);
  };
})();
