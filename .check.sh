#!/bin/bash
echo "==============================="
echo "  🔍 PROJECT HEALTH CHECK"
echo "==============================="

echo -e "\n📌 1. Node version:"
node -v || echo "❌ Node not installed!"

echo -e "\n📌 2. Required files present:"
for f in package.json server.js db.js .env public/index.html public/admin.html public/styles.css public/app.js public/admin.js; do
  if [ -f "$f" ]; then echo "  ✅ $f"; else echo "  ❌ MISSING: $f"; fi
done

echo -e "\n📌 3. Syntax check:"
node --check server.js && echo "  ✅ server.js OK"
node --check db.js && echo "  ✅ db.js OK"
node --check public/app.js && echo "  ✅ app.js OK"
node --check public/admin.js && echo "  ✅ admin.js OK"

echo -e "\n📌 4. Dependencies installed:"
if [ -d node_modules ]; then echo "  ✅ node_modules exists"; else echo "  ❌ Run: npm install"; fi

echo -e "\n📌 5. Port 3000 status:"
if lsof -i :3000 > /dev/null 2>&1; then
  echo "  ⚠️  Port 3000 is BUSY — run: sudo fuser -k 3000/tcp"
else
  echo "  ✅ Port 3000 is free"
fi

echo -e "\n📌 6. WhatsApp number set:"
grep -q "WHATSAPP_NUMBER=" .env && echo "  ✅ Found in .env" || echo "  ❌ Not set in .env"

echo -e "\n==============================="
echo "  Health check complete!"
echo "==============================="