require('dotenv').config();

const MPESA = {
  consumerKey: process.env.MPESA_CONSUMER_KEY,
  consumerSecret: process.env.MPESA_CONSUMER_SECRET,
  shortcode: process.env.MPESA_SHORTCODE || '174379',
  passkey: process.env.MPESA_PASSKEY,
  callbackUrl: process.env.MPESA_CALLBACK_URL || 'https://example.com/callback',
  baseUrl: process.env.MPESA_ENV === 'production'
    ? 'https://api.safaricom.co.ke'
    : 'https://sandbox.safaricom.co.ke'
};

// Cache the OAuth token so we don't request a new one every time
let cachedToken = null;
let tokenExpiry = 0;

// Format phone number to 254XXXXXXXXX
function formatPhoneNumber(phone) {
  let cleaned = String(phone).replace(/\D/g, '');
  if (cleaned.startsWith('0')) cleaned = '254' + cleaned.slice(1);
  if (cleaned.startsWith('7') || cleaned.startsWith('9')) cleaned = '254' + cleaned;
  return cleaned;
}

// Generate timestamp in YYYYMMDDHHmmss format
function generateTimestamp() {
  const d = new Date();
  const pad = n => String(n).padStart(2, '0');
  return `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`;
}

// Generate the password required by Daraja
function generatePassword(timestamp) {
  return Buffer.from(MPESA.shortcode + MPESA.passkey + timestamp).toString('base64');
}

// Get OAuth access token
async function getAccessToken() {
  if (cachedToken && Date.now() < tokenExpiry) return cachedToken;

  const auth = Buffer.from(`${MPESA.consumerKey}:${MPESA.consumerSecret}`).toString('base64');
  const res = await fetch(
    `${MPESA.baseUrl}/oauth/v1/generate?grant_type=client_credentials`,
    { headers: { 'Authorization': `Basic ${auth}` } }
  );
  const data = await res.json();
  if (!data.access_token) {
    throw new Error('M-Pesa authentication failed: ' + JSON.stringify(data));
  }
  cachedToken = data.access_token;
  tokenExpiry = Date.now() + 50 * 60 * 1000; // refresh before it expires
  return cachedToken;
}

// Send STK Push (payment prompt to customer's phone)
async function stkPush(phoneNumber, amount, accountReference) {
  const token = await getAccessToken();
  const timestamp = generateTimestamp();
  const password = generatePassword(timestamp);
  const phone = formatPhoneNumber(phoneNumber);

  const res = await fetch(`${MPESA.baseUrl}/mpesa/stkpush/v1/processrequest`, {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${token}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      BusinessShortCode: MPESA.shortcode,
      Password: password,
      Timestamp: timestamp,
      TransactionType: 'CustomerPayBillOnline',
      Amount: Math.round(amount),
      PartyA: phone,
      PartyB: MPESA.shortcode,
      PhoneNumber: phone,
      CallBackURL: MPESA.callbackUrl,
      AccountReference: String(accountReference).slice(0, 12),
      TransactionDesc: `Order ${accountReference}`.slice(0, 13)
    })
  });
  return await res.json();
}

// Query the status of an STK Push transaction
async function stkQuery(checkoutRequestID) {
  const token = await getAccessToken();
  const timestamp = generateTimestamp();
  const password = generatePassword(timestamp);

  const res = await fetch(`${MPESA.baseUrl}/mpesa/stkpushquery/v1/query`, {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${token}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      BusinessShortCode: MPESA.shortcode,
      Password: password,
      Timestamp: timestamp,
      CheckoutRequestID: checkoutRequestID
    })
  });
  return await res.json();
}

module.exports = { stkPush, stkQuery, formatPhoneNumber };