/* ShopKart frontend. Works in two modes:
   - API mode (default): talks to the Express backend at /api.
   - Demo mode (window.DEMO_MODE set, e.g. GitHub Pages preview): uses the
     localStorage-backed demo API from demo-data.js. */
const DEMO = !!window.DEMO_MODE;

const realFetch = async (path, { method = 'GET', body } = {}) => {
  const headers = { 'Content-Type': 'application/json' };
  const token = localStorage.getItem('sk_token');
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(path, { method, headers, body: body ? JSON.stringify(body) : undefined });
  return { status: res.status, json: await res.json() };
};

const apiFetch = window.demoApiFetch || realFetch;

let currentUser = JSON.parse(localStorage.getItem('sk_user') || 'null');
let productsCache = [];

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const inr = (n) => '₹' + Number(n).toLocaleString('en-IN');

function toast(msg) {
  const t = $('toast');
  t.textContent = msg;
  t.classList.remove('hidden');
  clearTimeout(t._timer);
  t._timer = setTimeout(() => t.classList.add('hidden'), 2600);
}

function showView(name) {
  for (const v of ['shop', 'cart', 'orders', 'admin']) {
    $('view-' + v).classList.toggle('hidden', v !== name);
    $('nav-' + v).classList.toggle('active', v === name);
  }
  if (name === 'shop') loadProducts();
  if (name === 'cart') loadCart();
  if (name === 'orders') loadOrders();
  if (name === 'admin') loadAdmin();
}

function updateAuthUI() {
  $('user-label').textContent = currentUser ? `${currentUser.name} (${currentUser.role})` : '';
  $('auth-btn').textContent = currentUser ? 'Logout' : 'Login';
  $('nav-admin').classList.toggle('hidden', !currentUser || currentUser.role !== 'admin');
}

function onAuthButton() {
  if (currentUser) {
    localStorage.removeItem('sk_token');
    localStorage.removeItem('sk_user');
    currentUser = null;
    updateAuthUI();
    updateCartCount(0);
    showView('shop');
    toast('Logged out');
  } else {
    $('auth-modal').classList.remove('hidden');
  }
}

function switchTab(which) {
  $('tab-login').classList.toggle('active', which === 'login');
  $('tab-register').classList.toggle('active', which === 'register');
  $('form-login').classList.toggle('hidden', which !== 'login');
  $('form-register').classList.toggle('hidden', which !== 'register');
  $('auth-error').textContent = '';
}

function closeAuth() {
  $('auth-modal').classList.add('hidden');
  $('auth-error').textContent = '';
}

async function doLogin() {
  const r = await apiFetch('/api/auth/login', {
    method: 'POST',
    body: { email: $('login-email').value.trim(), password: $('login-password').value },
  });
  if (r.status !== 200) { $('auth-error').textContent = r.json.error || 'Login failed'; return; }
  setSession(r.json);
}

async function doRegister() {
  const r = await apiFetch('/api/auth/register', {
    method: 'POST',
    body: { name: $('reg-name').value.trim(), email: $('reg-email').value.trim(), password: $('reg-password').value },
  });
  if (r.status !== 201) { $('auth-error').textContent = r.json.error || 'Registration failed'; return; }
  setSession(r.json);
}

function setSession({ user, token }) {
  currentUser = user;
  localStorage.setItem('sk_token', token);
  localStorage.setItem('sk_user', JSON.stringify(user));
  closeAuth();
  updateAuthUI();
  refreshCartCount();
  showView('shop');
  toast(`Welcome, ${user.name}!`);
}

async function loadProducts() {
  const params = new URLSearchParams();
  const q = $('f-q').value.trim();
  const cat = $('f-category').value;
  const min = $('f-min').value;
  const max = $('f-max').value;
  if (q) params.set('q', q);
  if (cat) params.set('category', cat);
  if (min) params.set('minPrice', min);
  if (max) params.set('maxPrice', max);
  const r = await apiFetch('/api/products?' + params.toString());
  productsCache = r.json.products || [];
  renderProducts();
  loadCategories();
}

async function loadCategories() {
  const r = await apiFetch('/api/products/categories');
  const sel = $('f-category');
  const cur = sel.value;
  sel.innerHTML = '<option value="">All categories</option>' +
    (r.json.categories || []).map((c) => `<option ${c === cur ? 'selected' : ''}>${esc(c)}</option>`).join('');
}

function renderProducts() {
  $('product-grid').innerHTML = productsCache.map((p) => `
    <div class="card product">
      <img src="${esc(p.image_url)}" alt="${esc(p.name)}" onerror="this.style.visibility='hidden'" />
      <span class="cat">${esc(p.category)}</span>
      <h3>${esc(p.name)}</h3>
      <div class="desc">${esc(p.description)}</div>
      <div class="row">
        <span class="price">${inr(p.price)}</span>
        <span class="stock ${p.stock === 0 ? 'out' : ''}">${p.stock === 0 ? 'Out of stock' : p.stock + ' left'}</span>
      </div>
      <div class="row">
        <button class="btn btn-primary small" ${p.stock === 0 ? 'disabled' : ''} onclick="addToCart(${p.id})">Add to Cart</button>
      </div>
    </div>`).join('') || '<div class="empty">No products match.</div>';
}

async function addToCart(productId) {
  if (!currentUser) { onAuthButton(); return; }
  const r = await apiFetch('/api/cart', { method: 'POST', body: { product_id: productId, quantity: 1 } });
  if (r.status === 201) {
    updateCartCount(r.json.items.reduce((s, i) => s + i.quantity, 0));
    toast('Added to cart');
  } else {
    toast(r.json.error || 'Could not add');
  }
}

async function refreshCartCount() {
  if (!currentUser) { updateCartCount(0); return; }
  const r = await apiFetch('/api/cart');
  updateCartCount(r.json.items ? r.json.items.reduce((s, i) => s + i.quantity, 0) : 0);
}

function updateCartCount(n) { $('cart-count').textContent = n; }

async function loadCart() {
  if (!currentUser) { onAuthButton(); return; }
  const r = await apiFetch('/api/cart');
  const items = r.json.items || [];
  $('cart-empty').classList.toggle('hidden', items.length > 0);
  $('cart-table').classList.toggle('hidden', items.length === 0);
  $('cart-footer').classList.toggle('hidden', items.length === 0);
  $('cart-body').innerHTML = items.map((i) => `
    <tr>
      <td>${esc(i.name)}</td>
      <td>${inr(i.price)}</td>
      <td><span class="qty-ctrl">
        <button onclick="changeQty(${i.product_id}, ${i.quantity - 1})">−</button>${i.quantity}
        <button onclick="changeQty(${i.product_id}, ${i.quantity + 1})">+</button>
      </span></td>
      <td>${inr(i.line_total)}</td>
      <td><button class="btn btn-danger small" onclick="removeItem(${i.product_id})">Remove</button></td>
    </tr>`).join('');
  $('cart-total').textContent = inr(r.json.total || 0);
}

async function changeQty(pid, qty) {
  if (qty < 1) { removeItem(pid); return; }
  const r = await apiFetch(`/api/cart/${pid}`, { method: 'PATCH', body: { quantity: qty } });
  if (r.status !== 200) toast(r.json.error || 'Could not update');
  loadCart();
  refreshCartCount();
}

async function removeItem(pid) {
  await apiFetch(`/api/cart/${pid}`, { method: 'DELETE' });
  loadCart();
  refreshCartCount();
}

async function placeOrder() {
  const r = await apiFetch('/api/orders', { method: 'POST' });
  if (r.status === 201) {
    toast(`Order #${r.json.order.id} placed! Total ${inr(r.json.order.total_amount)}`);
    refreshCartCount();
    showView('orders');
  } else {
    toast(r.json.error || 'Order failed');
    loadCart();
  }
}

function orderCard(o, admin = false) {
  return `
    <div class="order">
      <div class="order-head">
        <strong>Order #${o.id}</strong>
        ${admin ? `<span class="stock">${esc(o.customer_name)} · ${esc(o.customer_email)}</span>` : ''}
        <span class="status ${esc(o.status)}">${esc(o.status)}</span>
      </div>
      <div class="order-items">
        ${(o.items || []).map((i) => `${esc(i.name)} × ${i.quantity} — ${inr(i.price * i.quantity)}`).join('<br>')}
      </div>
      <div class="row" style="margin-top:8px; justify-content:space-between">
        <strong>Total: ${inr(o.total_amount)}</strong>
        ${admin ? `<select onchange="updateOrderStatus(${o.id}, this.value)">
          ${['Pending', 'Processing', 'Shipped', 'Delivered', 'Cancelled'].map((s) => `<option ${s === o.status ? 'selected' : ''}>${s}</option>`).join('')}
        </select>` : ''}
      </div>
    </div>`;
}

async function loadOrders() {
  if (!currentUser) { onAuthButton(); return; }
  const r = await apiFetch('/api/orders/my-orders');
  const orders = r.json.orders || [];
  $('orders-empty').classList.toggle('hidden', orders.length > 0);
  $('orders-list').innerHTML = orders.map((o) => orderCard(o)).join('');
}

async function loadAdmin() {
  const pr = await apiFetch('/api/products');
  $('admin-products').innerHTML = (pr.json.products || []).map((p) => `
    <div class="admin-product">
      <span>${esc(p.name)} <span class="stock">(${inr(p.price)}, ${p.stock} left)</span></span>
      <span class="row">
        <button class="btn btn-outline small" onclick="editProduct(${p.id})">Edit</button>
        <button class="btn btn-danger small" onclick="deleteProduct(${p.id})">Delete</button>
      </span>
    </div>`).join('');
  const or = await apiFetch('/api/orders');
  $('admin-orders').innerHTML = (or.json.orders || []).map((o) => orderCard(o, true)).join('') || '<div class="empty">No orders yet.</div>';
}

function editProduct(id) {
  const p = productsCache.find((x) => x.id === id) || {};
  $('p-id').value = p.id || '';
  $('p-name').value = p.name || '';
  $('p-category').value = p.category || '';
  $('p-price').value = p.price ?? '';
  $('p-stock').value = p.stock ?? '';
  $('p-image').value = p.image_url || '';
  $('p-desc').value = p.description || '';
  $('product-form-title').textContent = 'Edit Product #' + id;
}

function resetProductForm() {
  for (const id of ['p-id', 'p-name', 'p-category', 'p-price', 'p-stock', 'p-image', 'p-desc']) $(id).value = '';
  $('product-form-title').textContent = 'Add Product';
}

async function saveProduct() {
  const id = $('p-id').value;
  const body = {
    name: $('p-name').value.trim(),
    category: $('p-category').value.trim(),
    price: Number($('p-price').value),
    stock: Number($('p-stock').value),
    image_url: $('p-image').value.trim(),
    description: $('p-desc').value.trim(),
  };
  const r = id
    ? await apiFetch(`/api/products/${id}`, { method: 'PUT', body })
    : await apiFetch('/api/products', { method: 'POST', body });
  if (r.status === 200 || r.status === 201) {
    toast(id ? 'Product updated' : 'Product added');
    resetProductForm();
    loadAdmin();
    loadProducts();
  } else {
    toast(r.json.error || 'Save failed');
  }
}

async function deleteProduct(id) {
  if (!confirm('Delete this product?')) return;
  const r = await apiFetch(`/api/products/${id}`, { method: 'DELETE' });
  toast(r.status === 200 ? 'Product deleted' : (r.json.error || 'Delete failed'));
  loadAdmin();
  loadProducts();
}

async function updateOrderStatus(id, status) {
  const r = await apiFetch(`/api/orders/${id}/status`, { method: 'PATCH', body: { status } });
  toast(r.status === 200 ? `Order #${id} → ${status}` : (r.json.error || 'Update failed'));
  loadAdmin();
}

if (DEMO) $('demo-banner').classList.remove('hidden');
updateAuthUI();
loadProducts();
refreshCartCount();
