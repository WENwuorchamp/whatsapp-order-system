/* WhatsApp Order System — storefront */
const $ = s => document.querySelector(s);
const $$ = s => [...document.querySelectorAll(s)];

const CART_KEY = 'wos_cart_v1';
const state = { products: [], cart: loadCart(), category: 'All', search: '' };
let CONFIG = { storeName: '', currency: '$' };

const fmt = n => CONFIG.currency + Number(n).toFixed(2);
const esc = s => String(s ?? '').replace(/[&<>"']/g,
  c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function loadCart() { try { return JSON.parse(localStorage.getItem(CART_KEY)) || {}; } catch { return {}; } }
function saveCart() { localStorage.setItem(CART_KEY, JSON.stringify(state.cart)); }

let toastTimer;
function toast(msg) {
  const t = $('#toast');
  t.textContent = msg; t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), 2200);
}

/* ---------- boot ---------- */
(async function init() {
  $('#productGrid').innerHTML = '<div class="skeleton"></div>'.repeat(8);
  const track = $('#tickerTrack');
  track.appendChild($('.ticker-group').cloneNode(true)); // seamless loop

  try {
    const [cfg, products] = await Promise.all([
      fetch('/api/config').then(r => r.json()),
      fetch('/api/products').then(r => r.json())
    ]);
    CONFIG = cfg;
    document.title = cfg.storeName + ' — order via WhatsApp';
    $$('[data-storename]').forEach(el => el.textContent = cfg.storeName);
    state.products = products;
    for (const id of Object.keys(state.cart))
      if (!products.find(p => p.id == id)) delete state.cart[id];
    renderChips(); renderProducts(); updateBadge(false);
  } catch {
    $('#productGrid').innerHTML = '<p class="empty-state">⚠️ Could not load the menu. Is the server running?</p>';
  }
})();

/* ---------- reveal on scroll ---------- */
const io = ('IntersectionObserver' in window) ? new IntersectionObserver(entries => {
  entries.forEach(en => {
    if (en.isIntersecting) {
      en.target.classList.add('revealed');
      setTimeout(() => en.target.style.transitionDelay = '0ms', 600);
      io.unobserve(en.target);
    }
  });
}, { threshold: .08 }) : null;

/* ---------- rendering ---------- */
function renderChips() {
  const cats = ['All', ...new Set(state.products.map(p => p.category))];
  $('#categoryChips').innerHTML = cats.map(c =>
    `<button class="chip ${c === state.category ? 'active' : ''}" data-cat="${esc(c)}">${esc(c)}</button>`).join('');
}

function stepperHTML(id, q) {
  return `<span class="stepper"><button data-dec="${id}" aria-label="One less">−</button><span>${q}</span><button data-inc="${id}" aria-label="One more">+</button></span>`;
}

function cardHTML(p, i) {
  const qty = state.cart[p.id] || 0;
  return `
  <article class="card" style="transition-delay:${(i % 8) * 45}ms">
    <div class="card-media">
      <span class="card-emoji">${esc(p.emoji || '🍽️')}</span>
      ${p.image_url ? `<img src="${esc(p.image_url)}" alt="${esc(p.name)}" loading="lazy" onerror="this.remove()">` : ''}
      <span class="card-tag">${esc(p.category)}</span>
    </div>
    <div class="card-body">
      <h3>${esc(p.name)}</h3>
      <p>${esc(p.description)}</p>
      <div class="card-foot">
        <span class="price">${fmt(p.price)}</span>
        <span data-actions="${p.id}">
          ${qty ? stepperHTML(p.id, qty) : `<button class="add-btn" data-add="${p.id}">Add +</button>`}
        </span>
      </div>
    </div>
  </article>`;
}

function renderProducts() {
  const term = state.search.toLowerCase();
  const list = state.products.filter(p =>
    (state.category === 'All' || p.category === state.category) &&
    (!term || (p.name + ' ' + p.description + ' ' + p.category).toLowerCase().includes(term)));
  $('#emptyState').hidden = list.length > 0;
  $('#productCount').textContent = list.length ? `${list.length} dish${list.length > 1 ? 'es' : ''}` : '';
  $('#productGrid').innerHTML = list.map(cardHTML).join('');
  const cards = $$('.card');
  if (io) cards.forEach(c => io.observe(c));
  else cards.forEach(c => c.classList.add('revealed'));
}

/* ---------- cart ---------- */
function updateBadge(pop) {
  const n = Object.values(state.cart).reduce((a, b) => a + b, 0);
  const el = $('#cartCount');
  el.textContent = n;
  if (pop) { el.classList.remove('pop'); void el.offsetWidth; el.classList.add('pop'); }
}
function addToCart(id, btn) {
  state.cart[id] = (state.cart[id] || 0) + 1;
  saveCart(); refreshCardActions(id); updateBadge(true);
  if (btn) flyToCart(btn);
  const p = state.products.find(p => p.id === id);
  toast(`✅ ${p.name} added to cart`);
  if ($('#cartDrawer').classList.contains('open')) renderCart();
}
function changeQty(id, d) {
  const q = (state.cart[id] || 0) + d;
  if (q <= 0) delete state.cart[id]; else state.cart[id] = q;
  saveCart(); refreshCardActions(id); updateBadge(false); renderCart();
}
function refreshCardActions(id) {
  const slot = document.querySelector(`[data-actions="${id}"]`);
  if (!slot) return;
  const q = state.cart[id] || 0;
  slot.innerHTML = q ? stepperHTML(id, q) : `<button class="add-btn" data-add="${id}">Add +</button>`;
}
function flyToCart(from) {
  const target = $('#cartBtn');
  const f = from.getBoundingClientRect(), t = target.getBoundingClientRect();
  const dot = document.createElement('span');
  dot.className = 'fly';
  dot.style.left = (f.left + f.width / 2) + 'px';
  dot.style.top = (f.top + f.height / 2) + 'px';
  document.body.appendChild(dot);
  dot.animate([
    { transform: 'translate(0,0) scale(1)', opacity: 1 },
    { transform: `translate(${t.left + t.width / 2 - (f.left + f.width / 2)}px, ${t.top + t.height / 2 - (f.top + f.height / 2)}px) scale(.4)`, opacity: .5 }
  ], { duration: 600, easing: 'cubic-bezier(.3,.7,.4,1)' }).onfinish = () => dot.remove();
}

function renderCart() {
  const box = $('#cartItems');
  const entries = Object.entries(state.cart)
    .map(([id, qty]) => ({ p: state.products.find(x => x.id == id), qty }))
    .filter(x => x.p);
  $('#cartEmpty').hidden = entries.length > 0;
  $('#checkoutBtn').disabled = entries.length === 0;
  box.innerHTML = entries.map(({ p, qty }) => `
    <div class="cart-item">
      <span class="ci-emoji">${esc(p.emoji || '🍽️')}</span>
      <div class="ci-info"><b>${esc(p.name)}</b><small>${fmt(p.price)} each</small></div>
      <div class="ci-right">${stepperHTML(p.id, qty)}<span class="ci-sub">${fmt(p.price * qty)}</span></div>
    </div>`).join('');
  $('#cartTotal').textContent = fmt(entries.reduce((s, { p, qty }) => s + p.price * qty, 0));
}

/* ---------- drawer ---------- */
function showView(v) {
  $('#cartView').hidden = v !== 'cart';
  $('#checkoutView').hidden = v !== 'checkout';
  $('#successView').hidden = v !== 'success';
  $('#drawerFoot').hidden = v === 'success';
}
function openCart() {
  renderCart(); showView('cart');
  $('#overlay').classList.add('show');
  $('#cartDrawer').classList.add('open');
  document.body.style.overflow = 'hidden';
}
function closeCart() {
  $('#overlay').classList.remove('show');
  $('#cartDrawer').classList.remove('open');
  document.body.style.overflow = '';
}

/* ---------- events ---------- */
$('#categoryChips').addEventListener('click', e => {
  const btn = e.target.closest('.chip'); if (!btn) return;
  state.category = btn.dataset.cat; renderChips(); renderProducts();
});
$('#searchInput').addEventListener('input', e => { state.search = e.target.value; renderProducts(); });
$('#productGrid').addEventListener('click', e => {
  const add = e.target.closest('[data-add]'); if (add) return addToCart(+add.dataset.add, add);
  const inc = e.target.closest('[data-inc]'); if (inc) return changeQty(+inc.dataset.inc, +1);
  const dec = e.target.closest('[data-dec]'); if (dec) return changeQty(+dec.dataset.dec, -1);
});
$('#cartBtn').addEventListener('click', openCart);
$('#closeCart').addEventListener('click', closeCart);
$('#overlay').addEventListener('click', closeCart);
document.addEventListener('keydown', e => { if (e.key === 'Escape') closeCart(); });
$('#checkoutBtn').addEventListener('click', () => showView('checkout'));
$('#backToCart').addEventListener('click', () => showView('cart'));
$('#doneBtn').addEventListener('click', closeCart);

$('#orderForm').addEventListener('submit', async e => {
  e.preventDefault();
  const btn = $('#submitOrder');
  btn.disabled = true; btn.textContent = 'Placing order…';
  try {
    const items = Object.entries(state.cart).map(([productId, qty]) => ({ productId: +productId, qty }));
    const res = await fetch('/api/orders', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        customer: {
          name: $('#fName').value.trim(),
          phone: $('#fPhone').value.trim(),
          address: $('#fAddress').value.trim(),
          notes: $('#fNotes').value.trim()
        },
        items
      })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Could not place the order');
    $('#refCode').textContent = data.ref;
    $('#waSendBtn').href = data.whatsappLink;
    $('#successTotal').textContent = fmt(data.total);
    state.cart = {}; saveCart(); updateBadge(false);
    showView('success'); renderCart();
    e.target.reset();
  } catch (err) {
    toast('⚠️ ' + err.message);
  } finally {
    btn.disabled = false; btn.textContent = 'Place order →';
  }
});