require('dotenv').config();
const path = require('path');
const crypto = require('crypto');
const express = require('express');
const db = require('./db');
const { stkPush, stkQuery } = require('./mpesa');

const app = express();
const PORT = process.env.PORT || 3000;

const CONFIG = {
  storeName: process.env.STORE_NAME || 'WhatsApp Order System',
  currency: process.env.CURRENCY || '$',
  whatsappNumber: (process.env.WHATSAPP_NUMBER || '15551234567').replace(/\D/g, '')
};
const ADMIN_USER = process.env.ADMIN_USERNAME || 'admin';
const ADMIN_PASS = process.env.ADMIN_PASSWORD || 'admin123';
const SECRET = process.env.SESSION_SECRET || 'dev-secret-change-me';

app.use(express.json());

// Serve the frontend files from the "public" folder
app.use(express.static(path.join(__dirname, 'public')));

/* ---------------- helpers ---------------- */
const money = n => CONFIG.currency + Number(n).toFixed(2);
const newRef = () => 'WS-' + crypto.randomBytes(3).toString('hex').toUpperCase();

function timingSafe(a, b) {
  const ha = crypto.createHash('sha256').update(String(a)).digest();
  const hb = crypto.createHash('sha256').update(String(b)).digest();
  return crypto.timingSafeEqual(ha, hb);
}
function signToken(user) {
  const data = Buffer.from(JSON.stringify({ user, exp: Date.now() + 12 * 3600 * 1000 }))
    .toString('base64url');
  const sig = crypto.createHmac('sha256', SECRET).update(data).digest('base64url');
  return `${data}.${sig}`;
}
function verifyToken(token) {
  if (!token || typeof token !== 'string') return null;
  const [data, sig] = token.split('.');
  if (!data || !sig) return null;
  const expected = crypto.createHmac('sha256', SECRET).update(data).digest('base64url');
  try {
    if (!crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) return null;
    const payload = JSON.parse(Buffer.from(data, 'base64url').toString());
    return payload.exp > Date.now() ? payload : null;
  } catch { return null; }
}
function requireAdmin(req, res, next) {
  const h = req.headers.authorization || '';
  if (!verifyToken(h.startsWith('Bearer ') ? h.slice(7) : null)) {
    return res.status(401).json({ error: 'Not authenticated' });
  }
  next();
}

function buildMessage(o, lines) {
  const L = [
    `🛒 *NEW ORDER — ${o.ref}*`,
    `🏪 ${CONFIG.storeName}`,
    '━━━━━━━━━━━━━━',
    `👤 *Customer:* ${o.name}`,
    `📞 *Phone:* ${o.phone}`
  ];
  if (o.address) L.push(`📍 *Address:* ${o.address}`);
  L.push('', '*Your order:*');
  lines.forEach((it, i) => {
    L.push(`${i + 1}. ${it.name}`);
    L.push(`    ${it.qty} × ${money(it.price)} = *${money(it.subtotal)}*`);
  });
  L.push('━━━━━━━━━━━━━━', `💰 *TOTAL: ${money(o.total)}*`);
  if (o.notes) L.push(`📝 *Notes:* ${o.notes}`);
  L.push('', 'Please confirm availability. Thank you! 🙏');
  return L.join('\n');
}
const waLink = msg => `https://wa.me/${CONFIG.whatsappNumber}?text=${encodeURIComponent(msg)}`;

/* ---------------- public API ---------------- */
app.get('/api/config', (_req, res) =>
  res.json({ storeName: CONFIG.storeName, currency: CONFIG.currency }));

app.get('/api/products', (_req, res) => {
  res.json(db.prepare(
    'SELECT id, name, description, price, image_url, emoji, category FROM products WHERE in_stock = 1 ORDER BY category, name'
  ).all());
});

app.post('/api/orders', (req, res) => {
  try {
    const { customer = {}, items = [] } = req.body || {};
    const name = String(customer.name || '').trim();
    const phone = String(customer.phone || '').trim();
    const address = String(customer.address || '').trim();
    const notes = String(customer.notes || '').trim().slice(0, 500);

    if (!name) return res.status(400).json({ error: 'Please tell us your name.' });
    if (!phone) return res.status(400).json({ error: 'Please add a contact phone number.' });
    if (!Array.isArray(items) || items.length === 0)
      return res.status(400).json({ error: 'Your cart is empty.' });
    if (items.length > 50) return res.status(400).json({ error: 'Too many different items.' });

    // Prices are ALWAYS recomputed server-side — never trust the client.
    const get = db.prepare('SELECT id, name, price, in_stock FROM products WHERE id = ?');
    const lines = [];
    let total = 0;
    for (const line of items) {
      const qty = Number(line.qty);
      if (!Number.isInteger(qty) || qty < 1 || qty > 99)
        return res.status(400).json({ error: 'Invalid quantity.' });
      const p = get.get(Number(line.productId));
      if (!p) return res.status(400).json({ error: 'A product in your cart no longer exists.' });
      if (!p.in_stock)
        return res.status(400).json({ error: `"${p.name}" is no longer available.` });
      const subtotal = +(p.price * qty).toFixed(2);
      total += subtotal;
      lines.push({ productId: p.id, name: p.name, price: p.price, qty, subtotal });
    }
    total = +total.toFixed(2);

    const insert = db.prepare(`INSERT INTO orders
      (ref, customer_name, customer_phone, address, notes, items_json, total)
      VALUES (?,?,?,?,?,?,?)`);
    let ref, tries = 0;
    for (;;) {
      ref = newRef();
      try { insert.run(ref, name, phone, address, notes, JSON.stringify(lines), total); break; }
      catch (e) { if (++tries > 5) throw e; }
    }

    const message = buildMessage({ ref, name, phone, address, notes, total }, lines);
    res.json({ ok: true, ref, total, whatsappLink: waLink(message) });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Something went wrong while creating your order.' });
  }
});

/* ---------------- admin API ---------------- */
app.post('/api/admin/login', (req, res) => {
  const { username, password } = req.body || {};
  if (timingSafe(username, ADMIN_USER) && timingSafe(password, ADMIN_PASS)) {
    return res.json({ token: signToken(username) });
  }
  res.status(401).json({ error: 'Wrong username or password' });
});

app.get('/api/admin/stats', requireAdmin, (_req, res) => {
  const orders = db.prepare('SELECT COUNT(*) c FROM orders').get().c;
  const pending = db.prepare("SELECT COUNT(*) c FROM orders WHERE status='pending'").get().c;
  const revenue = db.prepare("SELECT COALESCE(SUM(total),0) s FROM orders WHERE status!='cancelled'").get().s;
  const products = db.prepare('SELECT COUNT(*) c FROM products').get().c;
  res.json({ orders, pending, revenue, products });
});

app.get('/api/admin/products', requireAdmin, (_req, res) =>
  res.json(db.prepare('SELECT * FROM products ORDER BY id DESC').all()));

app.post('/api/admin/products', requireAdmin, (req, res) => {
  const b = req.body || {};
  const name = String(b.name || '').trim();
  const price = Number(b.price);
  if (!name || !isFinite(price) || price < 0)
    return res.status(400).json({ error: 'Name and a valid price are required' });
  const info = db.prepare(`INSERT INTO products
    (name, description, price, image_url, emoji, category, in_stock) VALUES (?,?,?,?,?,?,?)`)
    .run(name,
      String(b.description || '').trim(),
      +price.toFixed(2),
      String(b.image_url || '').trim(),
      String(b.emoji || '🍽️').trim() || '🍽️',
      String(b.category || 'General').trim() || 'General',
      b.in_stock === false ? 0 : 1);
  res.json(db.prepare('SELECT * FROM products WHERE id = ?').get(info.lastInsertRowid));
});

app.put('/api/admin/products/:id', requireAdmin, (req, res) => {
  const p = db.prepare('SELECT * FROM products WHERE id = ?').get(req.params.id);
  if (!p) return res.status(404).json({ error: 'Product not found' });
  const b = req.body || {};
  const name = String(b.name ?? p.name).trim();
  const price = b.price !== undefined ? Number(b.price) : p.price;
  if (!name || !isFinite(price) || price < 0)
    return res.status(400).json({ error: 'Name and a valid price are required' });
  db.prepare(`UPDATE products SET name=?, description=?, price=?, image_url=?, emoji=?, category=?, in_stock=? WHERE id=?`)
    .run(name,
      String(b.description ?? p.description).trim(),
      +price.toFixed(2),
      String(b.image_url ?? p.image_url).trim(),
      String(b.emoji ?? p.emoji).trim() || '🍽️',
      String(b.category ?? p.category).trim() || 'General',
      b.in_stock ? 1 : 0,
      p.id);
  res.json(db.prepare('SELECT * FROM products WHERE id = ?').get(p.id));
});

app.delete('/api/admin/products/:id', requireAdmin, (req, res) => {
  db.prepare('DELETE FROM products WHERE id = ?').run(req.params.id);
  res.json({ ok: true });
});

app.get('/api/admin/orders', requireAdmin, (_req, res) =>
  res.json(db.prepare('SELECT * FROM orders ORDER BY id DESC LIMIT 200').all()));

app.patch('/api/admin/orders/:id', requireAdmin, (req, res) => {
  const allowed = ['pending', 'confirmed', 'delivered', 'cancelled'];
  const status = req.body && req.body.status;
  if (!allowed.includes(status)) return res.status(400).json({ error: 'Invalid status' });
  db.prepare('UPDATE orders SET status = ? WHERE id = ?').run(status, req.params.id);
  res.json({ ok: true });
});

/* ---------------- misc routes ---------------- *//* ---------------- M-Pesa payment routes ---------------- */

// Start an M-Pesa payment (sends STK Push to customer's phone)
app.post('/api/payments/mpesa/initiate', async (req, res) => {
  try {
    const { orderRef, amount, phoneNumber } = req.body || {};
    if (!orderRef || !amount || !phoneNumber) {
      return res.status(400).json({ error: 'orderRef, amount and phoneNumber are required' });
    }

    const order = db.prepare('SELECT * FROM orders WHERE ref = ?').get(orderRef);
    if (!order) return res.status(404).json({ error: 'Order not found' });

    const result = await stkPush(phoneNumber, amount, orderRef);

    if (result.ResponseCode !== '0') {
      return res.status(500).json({
        error: result.errorMessage || result.ResponseDescription || 'M-Pesa request failed',
        detail: result
      });
    }

    db.prepare(`INSERT INTO payments (order_ref, checkout_request_id, merchant_request_id, amount, phone_number, status) VALUES (?,?,?,?,?,?)`)
      .run(orderRef, result.CheckoutRequestID, result.MerchantRequestID, amount, phoneNumber, 'pending');

    res.json({
      ok: true,
      checkoutRequestID: result.CheckoutRequestID,
      message: result.CustomerMessage
    });
  } catch (err) {
    console.error('M-Pesa initiate error:', err);
    res.status(500).json({ error: 'Failed to initiate M-Pesa payment: ' + err.message });
  }
});

// Check M-Pesa payment status (the frontend polls this)
app.post('/api/payments/mpesa/status', async (req, res) => {
  try {
    const { checkoutRequestID } = req.body || {};
    if (!checkoutRequestID) return res.status(400).json({ error: 'checkoutRequestID is required' });

    const payment = db.prepare('SELECT * FROM payments WHERE checkout_request_id = ?').get(checkoutRequestID);
    if (!payment) return res.status(404).json({ error: 'Payment not found' });

    if (payment.status === 'completed' || payment.status === 'failed') {
      return res.json({ status: payment.status, receipt: payment.mpesa_receipt });
    }

    const result = await stkQuery(checkoutRequestID);

    if (result.ResultCode !== undefined) {
      if (String(result.ResultCode) === '0') {
        let receipt = '';
        if (result.CallbackMetadata && result.CallbackMetadata.Item) {
          const r = result.CallbackMetadata.Item.find(i => i.Name === 'MpesaReceiptNumber');
          if (r) receipt = r.Value;
        }
        db.prepare(`UPDATE payments SET status=?, mpesa_receipt=?, result_code=?, result_desc=? WHERE checkout_request_id=?`)
          .run('completed', receipt, result.ResultCode, result.ResultDesc, checkoutRequestID);
        db.prepare(`UPDATE orders SET status='confirmed' WHERE ref=?`).run(payment.order_ref);
        return res.json({ status: 'completed', receipt });
      } else {
        db.prepare(`UPDATE payments SET status=?, result_code=?, result_desc=? WHERE checkout_request_id=?`)
          .run('failed', result.ResultCode, result.ResultDesc, checkoutRequestID);
        return res.json({ status: 'failed', message: result.ResultDesc });
      }
    }

    res.json({ status: 'pending', message: 'Waiting for payment...' });
  } catch (err) {
    console.error('M-Pesa status error:', err);
    res.status(500).json({ error: 'Failed to check payment status: ' + err.message });
  }
});

// M-Pesa callback (Daraja sends results here in production)
app.post('/api/payments/mpesa/callback', (req, res) => {
  try {
    const stkCallback = req.body && req.body.Body && req.body.Body.stkCallback;
    if (stkCallback) {
      const checkoutRequestID = stkCallback.CheckoutRequestID;
      const resultCode = stkCallback.ResultCode;

      if (resultCode === 0) {
        let receipt = '';
        if (stkCallback.CallbackMetadata && stkCallback.CallbackMetadata.Item) {
          const r = stkCallback.CallbackMetadata.Item.find(i => i.Name === 'MpesaReceiptNumber');
          if (r) receipt = r.Value;
        }
        db.prepare(`UPDATE payments SET status=?, mpesa_receipt=?, result_code=? WHERE checkout_request_id=?`)
          .run('completed', receipt, resultCode, checkoutRequestID);
      } else {
        db.prepare(`UPDATE payments SET status=?, result_code=? WHERE checkout_request_id=?`)
          .run('failed', resultCode, checkoutRequestID);
      }
    }
    res.json({ ResultCode: 0, ResultDesc: 'Accepted' });
  } catch (err) {
    console.error('M-Pesa callback error:', err);
    res.json({ ResultCode: 0, ResultDesc: 'Accepted' });
  }
});

/* ---------------- misc routes ---------------- */
app.get('/admin', (_req, res) => res.sendFile(path.join(__dirname, 'public', 'admin.html')));

app.get('/admin', (_req, res) => res.sendFile(path.join(__dirname, 'public', 'admin.html')));
app.use('/api', (_req, res) => res.status(404).json({ error: 'Not found' }));

// Error handler
app.use((err, _req, res, _next) => {
  if (err && err.type === 'entity.parse.failed')
    return res.status(400).json({ error: 'Invalid JSON' });
  console.error(err);
  res.status(500).json({ error: 'Server error' });
});

app.listen(PORT, () => {
  console.log('===========================================');
  console.log(`✅ ${CONFIG.storeName} is RUNNING`);
  console.log(`🌐 Storefront:  http://localhost:${PORT}`);
  console.log(`🔐 Admin panel: http://localhost:${PORT}/admin`);
  console.log(`📲 Orders go to WhatsApp: +${CONFIG.whatsappNumber}`);
  console.log('===========================================');
});