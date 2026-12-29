const { test } = require('node:test');
const assert = require('node:assert/strict');
const {
  TEST_RECIPIENTS,
  REST_RECIPIENTS,
  planTestSend,
  planLiveSend,
  assertTestRecipientsOnly,
  assertReadyToSend,
} = require('../scripts/january-promo-send');
const {
  marketingUnsubscribeUrl,
  marketingUnsubscribeApiUrl,
} = require('../src/emails/unsubscribeToken');

function row(email, extras = {}) {
  return {
    email,
    user: {
      auth_user_id: `id-${email}`,
      email,
      first_name: 'Test',
      email_prefs: extras.email_prefs || {},
    },
  };
}

test('test send can only include the two test accounts', () => {
  assert.deepEqual(TEST_RECIPIENTS, [
    'tayrinecristina2@gmail.com',
    'tayrine@mykitchenops.com',
  ]);
  assert.throws(
    () => assertTestRecipientsOnly(['tayrinecristina2@gmail.com', 'selena@primaeventspace.com']),
    /only email the two test accounts/
  );
  const planned = planTestSend(TEST_RECIPIENTS.map((email) => row(email)));
  assert.equal(planned.length, 2);
});

test('live send skips test accounts and opt-outs, and stops above 11', () => {
  const liveRows = REST_RECIPIENTS.map((email) => row(email));
  const planned = planLiveSend(liveRows, new Date('2027-01-04T15:00:00.000Z'));
  assert.equal(planned.length, 11);
  assert.ok(planned.every((item) => !TEST_RECIPIENTS.includes(item.email)));

  const withOptOut = REST_RECIPIENTS.map((email, index) => (
    row(email, { email_prefs: index === 0 ? { marketing: false } : {} })
  ));
  assert.equal(planLiveSend(withOptOut, new Date('2027-01-04T15:00:00.000Z')).length, 10);

  assert.throws(
    () => planLiveSend(liveRows, new Date('2027-01-03T20:00:00.000Z')),
    /blocked until Monday, January 4, 2027/
  );
  assert.throws(
    () => planLiveSend([...liveRows, row('extra@example.com')], new Date('2027-01-04T15:00:00.000Z')),
    /not on the approved list|maximum is 11/
  );
});

test('send refuses a missing marketing secret and localhost links', () => {
  const previousMarketing = process.env.MARKETING_UNSUBSCRIBE_SECRET;
  const previousSite = process.env.MARKETING_SITE_URL;
  const previousApi = process.env.PUBLIC_API_URL;
  try {
    delete process.env.MARKETING_UNSUBSCRIBE_SECRET;
    delete process.env.MARKETING_SITE_URL;
    delete process.env.PUBLIC_API_URL;
    assert.throws(() => assertReadyToSend(), /MARKETING_UNSUBSCRIBE_SECRET is missing/);

    process.env.MARKETING_UNSUBSCRIBE_SECRET = 'marketing-test-secret';
    process.env.MARKETING_SITE_URL = 'http://localhost:5173';
    assert.throws(() => assertReadyToSend(), /live site and live API/);

    delete process.env.MARKETING_SITE_URL;
    process.env.PUBLIC_API_URL = 'http://localhost:8080';
    assert.throws(() => assertReadyToSend(), /live site and live API/);

    delete process.env.PUBLIC_API_URL;
    assert.doesNotThrow(() => assertReadyToSend());
    const href = marketingUnsubscribeUrl('user-123');
    const api = marketingUnsubscribeApiUrl('user-123');
    assert.match(href, /^https:\/\/earthtableco\.ca\/unsubscribe\/marketing\?token=/);
    assert.match(api, /^https:\/\/earth-table-backend-earth-table\.vercel\.app\/api\/email\/unsubscribe\/marketing\?token=/);
    assert.doesNotMatch(href, /localhost/);
    assert.doesNotMatch(api, /localhost/);
  } finally {
    if (previousMarketing == null) delete process.env.MARKETING_UNSUBSCRIBE_SECRET;
    else process.env.MARKETING_UNSUBSCRIBE_SECRET = previousMarketing;
    if (previousSite == null) delete process.env.MARKETING_SITE_URL;
    else process.env.MARKETING_SITE_URL = previousSite;
    if (previousApi == null) delete process.env.PUBLIC_API_URL;
    else process.env.PUBLIC_API_URL = previousApi;
  }
});
