const express = require('express');
const router = express.Router();
const userQueries = require('../queries/user');
const {
  verifyUnsubscribeToken,
  verifyMarketingUnsubscribeToken,
  marketingPublicBase,
} = require('../emails/unsubscribeToken');

let emailRouteDeps = {
  getUserByAuthId: (...args) => userQueries.getUserByAuthId(...args),
  updateUserByAuthId: (...args) => userQueries.updateUserByAuthId(...args),
};

function __setEmailRouteDepsForTests(next = {}) {
  emailRouteDeps = { ...emailRouteDeps, ...next };
}

function __resetEmailRouteDepsForTests() {
  emailRouteDeps = {
    getUserByAuthId: (...args) => userQueries.getUserByAuthId(...args),
    updateUserByAuthId: (...args) => userQueries.updateUserByAuthId(...args),
  };
}

function readUnsubscribeToken(req) {
  return req.body?.token || req.query?.token;
}

async function unsubscribeReminders(userId) {
  const user = await emailRouteDeps.getUserByAuthId(userId);
  if (!user) {
    const err = new Error('Account not found.');
    err.status = 404;
    throw err;
  }
  const prefs = user.email_prefs && typeof user.email_prefs === 'object' && !Array.isArray(user.email_prefs)
    ? { ...user.email_prefs }
    : {};
  prefs.wednesday_reminder = false;
  prefs.pause_reminder = false;
  await emailRouteDeps.updateUserByAuthId(userId, { email_prefs: prefs });
  return { ok: true };
}

router.post('/unsubscribe', async (req, res) => {
  const token = readUnsubscribeToken(req);
  const userId = verifyUnsubscribeToken(token);
  if (!userId) {
    return res.status(400).json({ error: 'This unsubscribe link is invalid.' });
  }
  try {
    await unsubscribeReminders(userId);
    return res.json({ ok: true });
  } catch (err) {
    const status = err.status || 500;
    if (status >= 500) console.error('[email/unsubscribe]', err.message);
    return res.status(status).json({
      error: status === 404 ? 'Account not found.' : 'Could not unsubscribe.',
    });
  }
});

async function unsubscribeMarketing(userId) {
  const user = await emailRouteDeps.getUserByAuthId(userId);
  if (!user) {
    const err = new Error('Account not found.');
    err.status = 404;
    throw err;
  }
  const prefs = user.email_prefs && typeof user.email_prefs === 'object' && !Array.isArray(user.email_prefs)
    ? { ...user.email_prefs }
    : {};
  prefs.marketing = false;
  await emailRouteDeps.updateUserByAuthId(userId, { email_prefs: prefs });
  return { ok: true };
}

router.get('/unsubscribe/marketing', (req, res) => {
  const token = String(req.query?.token || '').trim();
  const base = marketingPublicBase();
  const dest = token
    ? `${base}/unsubscribe/marketing?token=${encodeURIComponent(token)}`
    : `${base}/unsubscribe/marketing`;
  return res.redirect(302, dest);
});

router.get('/unsubscribe/marketing/status', async (req, res) => {
  const token = String(req.query?.token || '').trim();
  const userId = verifyMarketingUnsubscribeToken(token);
  if (!userId) {
    return res.status(400).json({ error: 'This unsubscribe link is invalid.' });
  }
  try {
    const user = await emailRouteDeps.getUserByAuthId(userId);
    if (!user) {
      return res.json({ ok: true });
    }
    const prefs = user.email_prefs && typeof user.email_prefs === 'object' && !Array.isArray(user.email_prefs)
      ? user.email_prefs
      : {};
    return res.json({
      ok: true,
      email: user.email || '',
      marketingOptedOut: prefs.marketing === false,
    });
  } catch (err) {
    console.error('[email/unsubscribe/marketing/status]', err.message);
    return res.status(500).json({ error: 'Could not load unsubscribe details.' });
  }
});

router.post('/unsubscribe/marketing', async (req, res) => {
  const token = readUnsubscribeToken(req);
  const userId = verifyMarketingUnsubscribeToken(token);
  if (!userId) {
    return res.status(400).json({ error: 'This unsubscribe link is invalid.' });
  }
  try {
    await unsubscribeMarketing(userId);
    return res.json({ ok: true });
  } catch (err) {
    const status = err.status || 500;
    if (status >= 500) console.error('[email/unsubscribe/marketing]', err.message);
    return res.status(status).json({
      error: status === 404 ? 'Account not found.' : 'Could not unsubscribe.',
    });
  }
});

module.exports = router;
module.exports.__setEmailRouteDepsForTests = __setEmailRouteDepsForTests;
module.exports.__resetEmailRouteDepsForTests = __resetEmailRouteDepsForTests;
