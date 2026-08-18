/* WhatsApp Order System — admin panel */
const $ = s => document.querySelector(s);
const $$ = s => [...document.querySelectorAll(s)];

let CONFIG = { currency: '$' };
let token = sessionStorage.getItem('wos_admin_token') || null;
let products = [], orders = [];

const fmt = n => CONFIG.currency + Number(n).toFixed(2);
const esc = s => String(s ?? '').replace(/[&<>"']/g,
  c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmtDate = s => new Date(s.replace(' ', 'T') + 'Z')
  .toLocaleString([], { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });

let toastTimer;
function toast(msg) {
  const t = $('#toast');
  t.textContent = msg; t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), 2400);
}

async function api(path, opts = {}) {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = 'Bearer ' + token;
  const res = await fetch(path, {
    method: opts.method || (opts.body ? 'POST' : 'GET'),
    headers,
    body: opts.body ? JSON.stringify(opts.body) : undefined
  });
  if (res.status === 401 && !path.endsWith('/login')) {
    token = null; sessionStorage.removeItem('wos_admin_token'); showLogin();
    throw new Error('Session expired — log in again');
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Request failed');
  return data;
}

function showLogin() { $('#loginView').hidden = false; $('#adminApp').hidden = true; $('#logoutBtn').hidden = true; }
function showApp() { $('#loginView').hidden = true; $('#adminApp').hidden = false; $('#logoutBtn').hidden = false; }

/* ---------- data loading ---------- */
async function loadStats() { renderStats(await api('/api/admin/stats')); }
async function loadProducts() { products = await api('/api/admin/products'); renderProducts(); }
async function loadOrders() { orders = await api('/api/admin/orders'); renderOrders(); }
async function loadAll() { await Promise.all([loadStats(), loadProducts(), loadOrders()]); }

function renderStats(s) {
  $('#statsRow').innerHTML = `
    <div class="stat"><div class="num">${s.pending}</div><div class="lbl">Pending orders</div></div>
    <div class="stat"><div class="num">${s.orders}</div><div class="lbl">Total orders</div></div>
    <div class="stat"><div class="num">${fmt(s.revenue)}</div><div class="lbl">Revenue (non-cancelled)</div></div>
    <div class="stat"><div class="num">${s.products}</div><div class="lbl">Products live</div></div>`;
}

function renderProducts() {
  $('#productTableBody').innerHTML = products.map(p => `
    <tr>
      <td class="p-emoji">${esc(p.emoji || '🍽️')}</td>
      <td><b>${esc(p.name)}</b><br><small class="dim">${esc(p.description).slice(0, 60)}</small></td>
      <td>${esc(p.category)}</td>
      <td><b>${fmt(p.price)}</b></td>
      <td><span class="badge ${p.in_stock ? 'delivered' : 'cancelled'}">${p.in_stock ? 'In stock' : 'Hidden'}</span></td>
      <td class="row-actions">
        <button class="btn tiny ghost" data-edit="${p.id}">Edit</button>
        <button class="btn tiny danger" data-del="${p.id}">Delete</button>
      </td>
    </tr>`).join('');
}

function renderOrders() {
  $('#ordersCount').textContent = orders.length ? `${orders.length} recent orders` : '';
  $('#ordersList').innerHTML = orders.length ? orders.map(orderCard).join('')
    : '<p class="dim">No orders yet. Share your storefront link with customers! 🚀</p>';
}

function orderCard(o) {
  const items = JSON.parse(o.items_json);
  const digits = String(o.customer_phone || '').replace(/\D/g, '');
  const reply = digits
    ? `<a class="btn tiny ghost" target="_blank" rel="noopener"
         href="https://wa.me/${digits}?text=${encodeURIComponent('Hi ' + o.customer_name + '! About your order ' + o.ref + ' — ')}">💬 Reply</a>`
    : '';
  return `
  <article class="order-card" data-order="${o.id}">
    <div class="order-head">
      <div><span class="oref">${esc(o.ref)}</span><span class="badge ${o.status}" data-badge="${o.id}">${o.status}</span></div>
      <time>${fmtDate(o.created_at)}</time>
    </div>
    <div class="order-meta">
      <span>👤 ${esc(o.customer_name)}</span>
      ${o.customer_phone ? `<span>📞 ${esc(o.customer_phone)}</span>` : ''}
      ${o.address ? `<span>📍 ${esc(o.address)}</span>` : ''}
    </div>
    <ul class="order-items">
      ${items.map(it => `<li>${it.qty} × ${esc(it.name)} — <b>${fmt(it.subtotal)}</b></li>`).join('')}
    </ul>
    ${o.notes ? `<p class="order-notes">📝 ${esc(o.notes)}</p>` : ''}
    <div class="order-foot">
      <span class="ototal">Total ${fmt(o.total)}</span>
      <div class="order-actions">
        <select class="status-select" data-status="${o.id}">
          ${['pending', 'confirmed', 'delivered', 'cancelled']
            .map(s => `<option value="${s}" ${s === o.status ? 'selected' : ''}>${s}</option>`).join('')}
        </select>
        ${reply}
      </div>
    </div>
  </article>`;
}

/* ---------- product modal ---------- */
function openProductModal(p) {
  $('#modalTitle').textContent = p ? 'Edit product' : 'New product';
  $('#pId').value = p ? p.id : '';
  $('#pName').value = p ? p.name : '';
  $('#pPrice').value = p ? p.price : '';
  $('#pEmoji').value = p ? p.emoji : '';
  $('#pCategory').value = p ? p.category : '';
  $('#pImage').value = p ? p.image_url : '';
  $('#pDesc').value = p ? p.description : '';
  $('#pStock').checked = p ? !!p.in_stock : true;
  $('#productModal').hidden = false;
  $('#pName').focus();
}
function closeProductModal() { $('#productModal').hidden = true; }

/* ---------- events ---------- */
$('#adminLoginForm').addEventListener('submit', async e => {
  e.preventDefault();
  $('#loginError').textContent = '';
  try {
    const data = await api('/api/admin/login', {
      body: { username: $('#aUser').value.trim(), password: $('#aPass').value }
    });
    token = data.token;
    sessionStorage.setItem('wos_admin_token', token);
    showApp(); await loadAll();
  } catch (err) { $('#loginError').textContent = err.message; }
});

$('#logoutBtn').addEventListener('click', () => {
  sessionStorage.removeItem('wos_admin_token'); token = null; showLogin();
});

$$('.tab-btn').forEach(b => b.addEventListener('click', () => {
  $$('.tab-btn').forEach(x => x.classList.toggle('active', x === b));
  $('#tabProducts').hidden = b.dataset.tab !== 'products';
  $('#tabOrders').hidden = b.dataset.tab !== 'orders';
}));

$('#newProductBtn').addEventListener('click', () => openProductModal(null));
$('#cancelProduct').addEventListener('click', closeProductModal);

$('#productForm').addEventListener('submit', async e => {
  e.preventDefault();
  const id = $('#pId').value;
  const payload = {
    name: $('#pName').value.trim(),
    price: Number($('#pPrice').value),
    emoji: $('#pEmoji').value.trim(),
    category: $('#pCategory').value.trim(),
    image_url: $('#pImage').value.trim(),
    description: $('#pDesc').value.trim(),
    in_stock: $('#pStock').checked
  };
  try {
    if (id) await api('/api/admin/products/' + id, { method: 'PUT', body: payload });
    else await api('/api/admin/products', { method: 'POST', body: payload });
    closeProductModal();
    await Promise.all([loadProducts(), loadStats()]);
    toast('✅ Product saved');
  } catch (err) { toast('⚠️ ' + err.message); }
});

$('#productTableBody').addEventListener('click', async e => {
  const edit = e.target.closest('[data-edit]');
  if (edit) return openProductModal(products.find(p => p.id == edit.dataset.edit));
  const del = e.target.closest('[data-del]');
  if (del) {
    if (!confirm('Delete this product? Existing orders keep their copy of it.')) return;
    try {
      await api('/api/admin/products/' + del.dataset.del, { method: 'DELETE' });
      await Promise.all([loadProducts(), loadStats()]);
      toast('🗑️ Product deleted');
    } catch (err) { toast('⚠️ ' + err.message); }
  }
});

$('#ordersList').addEventListener('change', async e => {
  const sel = e.target.closest('[data-status]'); if (!sel) return;
  try {
    await api('/api/admin/orders/' + sel.dataset.status, { method: 'PATCH', body: { status: sel.value } });
    const badge = document.querySelector(`[data-badge="${sel.dataset.status}"]`);
    if (badge) { badge.className = 'badge ' + sel.value; badge.textContent = sel.value; }
    await loadStats();
  } catch (err) { toast('⚠️ ' + err.message); }
});

/* ---------- boot ---------- */
(async function init() {
  try {
    CONFIG = await fetch('/api/config').then(r => r.json());
    $$('[data-storename]').forEach(el => el.textContent = CONFIG.storeName);
    document.title = 'Admin — ' + CONFIG.storeName;
  } catch { /* server offline */ }
  if (token) { try { showApp(); await loadAll(); } catch { /* 401 handled in api() */ } }
  else showLogin();
})();