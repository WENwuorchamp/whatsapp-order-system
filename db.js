/**
 * WhatsApp Order System — Database Layer (SQLite)
 * Creates tables automatically on first run and seeds demo products.
 */
const path = require('path');
const fs = require('fs');
const Database = require('better-sqlite3');

// Store DB in DATA_DIR if set (for hosting), otherwise in project folder
const dataDir = process.env.DATA_DIR || __dirname;
fs.mkdirSync(dataDir, { recursive: true });

const db = new Database(path.join(dataDir, 'store.db'));
db.pragma('journal_mode = WAL');

// Create tables
db.exec(`
  CREATE TABLE IF NOT EXISTS products (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    name        TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    price       REAL NOT NULL,
    image_url   TEXT NOT NULL DEFAULT '',
    emoji       TEXT NOT NULL DEFAULT '🍽️',
    category    TEXT NOT NULL DEFAULT 'General',
    in_stock    INTEGER NOT NULL DEFAULT 1,
    created_at  TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS orders (
    id             INTEGER PRIMARY KEY AUTOINCREMENT,
    ref            TEXT NOT NULL UNIQUE,
    customer_name  TEXT NOT NULL,
    customer_phone TEXT NOT NULL DEFAULT '',
    address        TEXT NOT NULL DEFAULT '',
    notes          TEXT NOT NULL DEFAULT '',
    items_json     TEXT NOT NULL,
    total          REAL NOT NULL,
    status         TEXT NOT NULL DEFAULT 'pending',
    created_at     TEXT NOT NULL DEFAULT (datetime('now'))
  );  CREATE TABLE IF NOT EXISTS payments (
    id                  INTEGER PRIMARY KEY AUTOINCREMENT,
    order_ref           TEXT NOT NULL,
    checkout_request_id TEXT NOT NULL UNIQUE,
    merchant_request_id TEXT,
    mpesa_receipt       TEXT,
    amount              REAL NOT NULL,
    phone_number        TEXT NOT NULL,
    status              TEXT NOT NULL DEFAULT 'pending',
    result_code         TEXT,
    result_desc         TEXT,
    created_at          TEXT NOT NULL DEFAULT (datetime('now'))
  );


  CREATE INDEX IF NOT EXISTS idx_orders_created ON orders (created_at);
`);

// Seed demo menu only on first run (and only if SEED_DEMO is not "false")
const { c } = db.prepare('SELECT COUNT(*) AS c FROM products').get();
if (c === 0 && process.env.SEED_DEMO !== 'false') {
  const rows = [
    ['Classic Smash Burger', 'Smashed beef patty, melted cheddar, pickles and house sauce on a toasted brioche bun.', 8.90, 'Burgers', '🍔', 'FFE8C7/7A3E00'],
    ['Double Bacon Burger', 'Two patties, crispy bacon, smoked cheese and caramelised onions. Comes with fries.', 11.50, 'Burgers', '🥓', 'FFE8C7/7A3E00'],
    ['Crispy Chicken Burger', 'Buttermilk-fried chicken, slaw and chipotle mayo. Comes with fries.', 9.40, 'Burgers', '🍗', 'FFE8C7/7A3E00'],
    ['Margherita Pizza', 'San Marzano tomato, fior di latte, fresh basil and olive oil. 12-inch.', 10.00, 'Pizza', '🍕', 'FFD9D9/8A1C1C'],
    ['Pepperoni Pizza', 'Double pepperoni, mozzarella and oregano on our 48-hour dough. 12-inch.', 12.00, 'Pizza', '🍕', 'FFD9D9/8A1C1C'],
    ['BBQ Chicken Pizza', 'Roast chicken, red onion, BBQ swirl and smoked scamorza. 12-inch.', 13.20, 'Pizza', '🍕', 'FFD9D9/8A1C1C'],
    ['Fresh Lemonade', 'Hand-squeezed lemons, cane sugar and mint over crushed ice. 500 ml.', 3.00, 'Drinks', '🍋', 'D6F3FF/0B5D8A'],
    ['Iced Coffee', 'Cold-brewed for 18 hours, served over ice with a splash of cream. 400 ml.', 3.80, 'Drinks', '🧊', 'D6F3FF/0B5D8A'],
    ['Chocolate Milkshake', 'Belgian chocolate, vanilla ice cream and whipped cream. 450 ml.', 4.50, 'Drinks', '🥤', 'D6F3FF/0B5D8A'],
    ['Brownie Sundae', 'Warm brownie, vanilla gelato, hot fudge and toasted hazelnuts.', 5.20, 'Desserts', '🍫', 'F3DDF0/7A2A63'],
    ['Cheesecake Slice', 'Baked New York-style cheesecake with berry compote.', 4.80, 'Desserts', '🍰', 'F3DDF0/7A2A63'],
    ['Fruit Cup', 'Seasonal fruit, honey and lime. Freshly cut every morning.', 3.50, 'Desserts', '🍓', 'F3DDF0/7A2A63']
  ];
  const ins = db.prepare(
    'INSERT INTO products (name, description, price, category, emoji, image_url) VALUES (?,?,?,?,?,?)'
  );
  db.transaction(list => {
    for (const r of list) {
      ins.run(r[0], r[1], r[2], r[3], r[4],
        `https://placehold.co/600x450/${r[5]}?text=${encodeURIComponent(r[0])}`);
    }
  })(rows);
  console.log('🌱 Seeded demo products.');
}

module.exports = db;