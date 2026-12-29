const crypto = require('crypto');

function hmacSecret() {
  return String(process.env.CRON_SECRET || '');
}

function marketingHmacSecret() {
  return String(process.env.MARKETING_UNSUBSCRIBE_SECRET || '');
}

function assertMarketingUnsubscribeSecret() {
  if (!marketingHmacSecret()) {
    throw new Error('MARKETING_UNSUBSCRIBE_SECRET is missing. Marketing emails cannot be sent.');
  }
}

function sign(value) {
  return crypto.createHmac('sha256', hmacSecret()).update(`unsubscribe:${value}`).digest('base64url');
}

function createUnsubscribeToken(userId) {
  const id = String(userId || '');
  if (!id || !hmacSecret()) return '';
  const payload = Buffer.from(id, 'utf8').toString('base64url');
  return `${payload}.${sign(id)}`;
}

function verifyUnsubscribeToken(token) {
  const raw = String(token || '').trim();
  const dot = raw.lastIndexOf('.');
  if (dot < 1 || !hmacSecret()) return null;
  const payload = raw.slice(0, dot);
  const sig = raw.slice(dot + 1);
  let userId;
  try {
    userId = Buffer.from(payload, 'base64url').toString('utf8');
  } catch {
    return null;
  }
  if (!userId) return null;
  const expected = sign(userId);
  const a = Buffer.from(String(sig));
  const b = Buffer.from(expected);
  if (a.length !== b.length) return null;
  if (!crypto.timingSafeEqual(a, b)) return null;
  return userId;
}

function unsubscribeUrl(userId) {
  const token = createUnsubscribeToken(userId);
  if (!token) return '';
  const base = String(process.env.FRONTEND_URL || 'http://localhost:5173').replace(/\/+$/, '');
  return `${base}/unsubscribe?token=${encodeURIComponent(token)}`;
}

function marketingSign(value) {
  return crypto.createHmac('sha256', marketingHmacSecret()).update(`marketing-unsubscribe:${value}`).digest('base64url');
}

function createMarketingUnsubscribeToken(userId) {
  const id = String(userId || '');
  if (!id || !marketingHmacSecret()) return '';
  const payload = Buffer.from(id, 'utf8').toString('base64url');
  return `${payload}.${marketingSign(id)}`;
}

function verifyMarketingUnsubscribeToken(token) {
  const raw = String(token || '').trim();
  const dot = raw.lastIndexOf('.');
  if (dot < 1 || !marketingHmacSecret()) return null;
  const payload = raw.slice(0, dot);
  const sig = raw.slice(dot + 1);
  let userId;
  try {
    userId = Buffer.from(payload, 'base64url').toString('utf8');
  } catch {
    return null;
  }
  if (!userId) return null;
  const expected = marketingSign(userId);
  const a = Buffer.from(String(sig));
  const b = Buffer.from(expected);
  if (a.length !== b.length) return null;
  if (!crypto.timingSafeEqual(a, b)) return null;
  return userId;
}

const LIVE_MARKETING_SITE = 'https://earthtableco.ca';
const LIVE_MARKETING_API = 'https://earth-table-backend-earth-table.vercel.app';

function marketingPublicBase() {
  const explicit = String(process.env.MARKETING_SITE_URL || '').replace(/\/+$/, '');
  if (explicit) return explicit;
  return LIVE_MARKETING_SITE;
}

function marketingApiBase() {
  return String(process.env.PUBLIC_API_URL || LIVE_MARKETING_API).replace(/\/+$/, '');
}

function isLocalOrInsecureUrl(url) {
  const value = String(url || '').toLowerCase();
  return !value.startsWith('https://')
    || value.includes('localhost')
    || value.includes('127.0.0.1');
}

function assertLiveMarketingLinks() {
  const site = marketingPublicBase();
  const api = marketingApiBase();
  if (site !== LIVE_MARKETING_SITE || api !== LIVE_MARKETING_API) {
    throw new Error('Marketing links must use the live site and live API, never localhost.');
  }
  if (isLocalOrInsecureUrl(site) || isLocalOrInsecureUrl(api)) {
    throw new Error('Marketing links must use the live site and live API, never localhost.');
  }
}

function marketingUnsubscribeUrl(userId) {
  const token = createMarketingUnsubscribeToken(userId);
  if (!token) return '';
  return `${marketingPublicBase()}/unsubscribe/marketing?token=${encodeURIComponent(token)}`;
}

function marketingUnsubscribeApiUrl(userId) {
  const token = createMarketingUnsubscribeToken(userId);
  if (!token) return '';
  return `${marketingApiBase()}/api/email/unsubscribe/marketing?token=${encodeURIComponent(token)}`;
}

module.exports = {
  createUnsubscribeToken,
  verifyUnsubscribeToken,
  unsubscribeUrl,
  createMarketingUnsubscribeToken,
  verifyMarketingUnsubscribeToken,
  marketingUnsubscribeUrl,
  marketingUnsubscribeApiUrl,
  marketingPublicBase,
  marketingHmacSecret,
  assertMarketingUnsubscribeSecret,
  assertLiveMarketingLinks,
  LIVE_MARKETING_SITE,
  LIVE_MARKETING_API,
};
