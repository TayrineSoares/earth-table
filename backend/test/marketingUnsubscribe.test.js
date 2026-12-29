const { describe, it, before, after, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');
const {
  createUnsubscribeToken,
  createMarketingUnsubscribeToken,
  marketingUnsubscribeApiUrl,
} = require('../src/emails/unsubscribeToken');
const emailRoutes = require('../src/routes/emailRoutes');

describe('marketing List-Unsubscribe', () => {
  let app;
  const previousSecret = process.env.CRON_SECRET;
  const previousMarketingSecret = process.env.MARKETING_UNSUBSCRIBE_SECRET;
  const previousApi = process.env.PUBLIC_API_URL;
  const previousSite = process.env.MARKETING_SITE_URL;
  const updates = [];

  before(() => {
    process.env.CRON_SECRET = process.env.CRON_SECRET || 'test-secret';
    process.env.MARKETING_UNSUBSCRIBE_SECRET = 'marketing-test-secret';
    delete process.env.PUBLIC_API_URL;
    delete process.env.MARKETING_SITE_URL;
    app = require('../app');
  });

  beforeEach(() => {
    updates.length = 0;
    emailRoutes.__setEmailRouteDepsForTests({
      getUserByAuthId: async (userId) => ({
        auth_user_id: userId,
        email: 'customer@example.com',
        email_prefs: { wednesday_reminder: true, pause_reminder: true },
      }),
      updateUserByAuthId: async (userId, patch) => {
        updates.push({ userId, patch });
        return { auth_user_id: userId, ...patch };
      },
    });
  });

  afterEach(() => {
    emailRoutes.__resetEmailRouteDepsForTests();
  });

  after(() => {
    if (previousSecret == null) delete process.env.CRON_SECRET;
    else process.env.CRON_SECRET = previousSecret;
    if (previousMarketingSecret == null) delete process.env.MARKETING_UNSUBSCRIBE_SECRET;
    else process.env.MARKETING_UNSUBSCRIBE_SECRET = previousMarketingSecret;
    if (previousApi == null) delete process.env.PUBLIC_API_URL;
    else process.env.PUBLIC_API_URL = previousApi;
    if (previousSite == null) delete process.env.MARKETING_SITE_URL;
    else process.env.MARKETING_SITE_URL = previousSite;
  });

  it('points List-Unsubscribe at the live API and includes the token', () => {
    const userId = '11111111-1111-1111-1111-111111111111';
    const token = createMarketingUnsubscribeToken(userId);
    const url = marketingUnsubscribeApiUrl(userId);
    assert.equal(
      url,
      `https://earth-table-backend-earth-table.vercel.app/api/email/unsubscribe/marketing?token=${encodeURIComponent(token)}`
    );
    assert.match(url, /^https:\/\//);
    assert.match(url, /[?&]token=/);
  });

  it('redirects GET to the marketing unsubscribe page and does not opt out', async () => {
    const token = createMarketingUnsubscribeToken('11111111-1111-1111-1111-111111111111');
    const res = await request(app)
      .get(`/api/email/unsubscribe/marketing?token=${encodeURIComponent(token)}`)
      .redirects(0);
    assert.equal(res.status, 302);
    assert.equal(
      res.headers.location,
      `https://earthtableco.ca/unsubscribe/marketing?token=${encodeURIComponent(token)}`
    );
    assert.equal(updates.length, 0);
  });

  it('accepts the urlencoded one-click POST that mail apps send', async () => {
    const userId = '11111111-1111-1111-1111-111111111111';
    const token = createMarketingUnsubscribeToken(userId);
    const res = await request(app)
      .post(`/api/email/unsubscribe/marketing?token=${encodeURIComponent(token)}`)
      .set('Content-Type', 'application/x-www-form-urlencoded')
      .send('List-Unsubscribe=One-Click');
    assert.equal(res.status, 200);
    assert.equal(res.body.ok, true);
    assert.equal(updates.length, 1);
    assert.equal(updates[0].userId, userId);
    assert.equal(updates[0].patch.email_prefs.marketing, false);
    assert.equal(updates[0].patch.email_prefs.wednesday_reminder, true);
  });

  it('accepts a multipart one-click POST with the token in the URL', async () => {
    const userId = '11111111-1111-1111-1111-111111111111';
    const token = createMarketingUnsubscribeToken(userId);
    const res = await request(app)
      .post(`/api/email/unsubscribe/marketing?token=${encodeURIComponent(token)}`)
      .field('List-Unsubscribe', 'One-Click');
    assert.equal(res.status, 200);
    assert.equal(updates.length, 1);
    assert.equal(updates[0].patch.email_prefs.marketing, false);
  });

  it('returns email and marketing status without opting out', async () => {
    const userId = '11111111-1111-1111-1111-111111111111';
    const token = createMarketingUnsubscribeToken(userId);
    const res = await request(app)
      .get(`/api/email/unsubscribe/marketing/status?token=${encodeURIComponent(token)}`);
    assert.equal(res.status, 200);
    assert.equal(res.body.ok, true);
    assert.equal(res.body.email, 'customer@example.com');
    assert.equal(res.body.marketingOptedOut, false);
    assert.equal(updates.length, 0);
  });

  it('reports already unsubscribed on the read-only status lookup', async () => {
    emailRoutes.__setEmailRouteDepsForTests({
      getUserByAuthId: async (userId) => ({
        auth_user_id: userId,
        email: 'customer@example.com',
        email_prefs: { marketing: false, wednesday_reminder: true },
      }),
      updateUserByAuthId: async (userId, patch) => {
        updates.push({ userId, patch });
        return { auth_user_id: userId, ...patch };
      },
    });
    const token = createMarketingUnsubscribeToken('11111111-1111-1111-1111-111111111111');
    const res = await request(app)
      .get(`/api/email/unsubscribe/marketing/status?token=${encodeURIComponent(token)}`);
    assert.equal(res.status, 200);
    assert.equal(res.body.email, 'customer@example.com');
    assert.equal(res.body.marketingOptedOut, true);
    assert.equal(updates.length, 0);
  });

  it('returns no account details for an invalid marketing token', async () => {
    const reminder = createUnsubscribeToken('11111111-1111-1111-1111-111111111111');
    const res = await request(app)
      .get(`/api/email/unsubscribe/marketing/status?token=${encodeURIComponent(reminder)}`);
    assert.equal(res.status, 400);
    assert.equal(res.body.email, undefined);
    assert.equal(res.body.marketingOptedOut, undefined);
    assert.equal(updates.length, 0);

    const missing = await request(app).get('/api/email/unsubscribe/marketing/status');
    assert.equal(missing.status, 400);
    assert.equal(missing.body.email, undefined);
    assert.equal(updates.length, 0);
  });

  it('does not opt out when the status lookup cannot load the account', async () => {
    emailRoutes.__setEmailRouteDepsForTests({
      getUserByAuthId: async () => {
        throw new Error('lookup failed');
      },
      updateUserByAuthId: async (userId, patch) => {
        updates.push({ userId, patch });
        return { auth_user_id: userId, ...patch };
      },
    });
    const token = createMarketingUnsubscribeToken('11111111-1111-1111-1111-111111111111');
    const res = await request(app)
      .get(`/api/email/unsubscribe/marketing/status?token=${encodeURIComponent(token)}`);
    assert.equal(res.status, 500);
    assert.equal(res.body.email, undefined);
    assert.equal(updates.length, 0);
  });
});
