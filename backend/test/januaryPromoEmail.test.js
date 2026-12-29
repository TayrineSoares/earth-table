const { test } = require('node:test');
const assert = require('node:assert/strict');
const {
  renderJanuaryPromoEmail,
  formatMarketingFirstName,
  renderSubscriptionHolidayBreakEmail,
  renderSubscriptionManageEmail,
  renderSubscriptionChargeEmail,
  renderSubscriptionDeadlineEmail,
  renderSubscriptionLockEmail,
} = require('../src/utils/emailTemplates');
const { promoNowMs } = require('../src/queries/promo_code');
const {
  LIVE_CAMPAIGN,
  TEST_CAMPAIGN,
  assertCampaignSendAllowed,
} = require('../src/emails/sendMarketingEmail');
const {
  createUnsubscribeToken,
  verifyUnsubscribeToken,
  createMarketingUnsubscribeToken,
  verifyMarketingUnsubscribeToken,
} = require('../src/emails/unsubscribeToken');

test('marketing greeting capitalizes saved first names', () => {
  assert.equal(formatMarketingFirstName('emily'), 'Emily');
  assert.equal(formatMarketingFirstName('alexandria'), 'Alexandria');
  assert.equal(formatMarketingFirstName(''), '');
});

test('january promo email uses the approved copy and marketing footer', () => {
  const msg = renderJanuaryPromoEmail({
    firstName: 'emily',
    unsubscribeHref: 'https://earthtableco.ca/unsubscribe/marketing?token=abc',
  });
  assert.equal(msg.subject, '15% off your January orders');
  assert.equal(msg.preheader, 'Use code JANUARY15 on orders of $50 or more.');
  assert.match(msg.html, /Hi Emily,/);
  assert.match(msg.html, />Happy New Year!</);
  assert.match(msg.text, /^Hi Emily,\n\nHappy New Year!\n/m);
  assert.match(msg.html, /As a thank you for being part of Earth Table, here's <strong>15% off regular menu orders of \$50 or more, all January<\/strong>\./);
  assert.match(msg.text, /As a thank you for being part of Earth Table, here's 15% off regular menu orders of \$50 or more, all January\./);
  assert.match(msg.html, /<strong>Your code: JANUARY15<\/strong>/);
  assert.match(msg.text, /^Your code: JANUARY15$/m);
  assert.match(msg.html, /Sign in, add your meals to the cart and enter the code at checkout\./);
  assert.match(msg.text, /Sign in, add your meals to the cart and enter the code at checkout\./);
  assert.match(msg.html, /href="https:\/\/earthtableco\.ca\/products\/category"/);
  assert.match(msg.html, />Order now</);
  assert.match(msg.text, /Order now: https:\/\/earthtableco\.ca\/products\/category/);
  assert.match(msg.html, /See you at the table,/);
  assert.match(msg.html, /The Earth Table team/);
  assert.match(msg.text, /See you at the table,\nThe Earth Table team/);
  assert.match(msg.html, /Valid on orders placed January 1 to 31, 2027\. \$50 minimum before discount, taxes and delivery\. Can be used multiple times\. Not valid on subscriptions or custom meals, or with referral codes\./);
  assert.match(msg.text, /Valid on orders placed January 1 to 31, 2027\. \$50 minimum before discount, taxes and delivery\. Can be used multiple times\. Not valid on subscriptions or custom meals, or with referral codes\./);
  assert.match(msg.html, /You're receiving this email because you're an Earth Table customer\./);
  assert.match(msg.text, /You're receiving this email because you're an Earth Table customer\./);
  assert.match(msg.html, /Earth Table Co\., 77 Woodstream Blvd, Vaughan, ON/);
  assert.match(msg.text, /Earth Table Co\., 77 Woodstream Blvd, Vaughan, ON \| earthtableco\.ca \| Unsubscribe: https:\/\/earthtableco\.ca\/unsubscribe\/marketing\?token=abc/);
  assert.match(msg.html, /unsubscribe\/marketing\?token=abc/);
  assert.match(msg.text, /Hi Emily,/);
  assert.doesNotMatch(msg.html, /Hi emily,/);
  assert.doesNotMatch(msg.html, /We're back from our holiday break/);
  assert.doesNotMatch(msg.text, /We're back from our holiday break/);
  assert.doesNotMatch(msg.html, /Use it as many times as you like/);
  assert.doesNotMatch(msg.text, /Use it as many times as you like/);
});

test('january promo greeting falls back when first name is missing', () => {
  const msg = renderJanuaryPromoEmail({ firstName: '  ' });
  assert.match(msg.html, /Hi there,/);
  assert.match(msg.text, /Hi there,/);
  assert.match(msg.html, /Happy New Year!/);
  assert.match(msg.text, /Happy New Year!/);
});

test('promo clock override is ignored in production', () => {
  const previousNow = process.env.PROMO_NOW_ISO;
  const previousNode = process.env.NODE_ENV;
  const previousVercel = process.env.VERCEL_ENV;
  process.env.PROMO_NOW_ISO = '2027-01-15T17:00:00.000Z';
  process.env.NODE_ENV = 'production';
  delete process.env.VERCEL_ENV;
  try {
    const now = promoNowMs();
    assert.ok(Math.abs(now - Date.now()) < 5000);
  } finally {
    if (previousNow == null) delete process.env.PROMO_NOW_ISO;
    else process.env.PROMO_NOW_ISO = previousNow;
    if (previousNode == null) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = previousNode;
    if (previousVercel == null) delete process.env.VERCEL_ENV;
    else process.env.VERCEL_ENV = previousVercel;
  }
});

test('holiday break announcement stays operational and has no a la carte invite', () => {
  const msg = renderSubscriptionHolidayBreakEmail({ firstName: 'Alex' });
  assert.match(msg.html, /holiday break/i);
  assert.doesNotMatch(msg.html, /à la carte|a la carte|regular menu/i);
  assert.doesNotMatch(msg.text, /à la carte|a la carte|regular menu/i);
  assert.match(msg.html, /77 Woodstream Blvd, Vaughan, ON/);
});

test('pause nudge and unpaid Tuesday reminder keep the reminder unsubscribe link', () => {
  const href = 'https://earthtableco.ca/unsubscribe?token=reminder';
  const pause = renderSubscriptionManageEmail({
    kind: 'pause_nudge',
    firstName: 'Alex',
    unsubscribeHref: href,
  });
  const unpaid = renderSubscriptionChargeEmail({
    firstName: 'Alex',
    mealCount: 10,
    deliveryLabel: 'Sunday, January 10',
    charged: false,
    unsubscribeHref: href,
  });
  assert.match(pause.html, /unsubscribe\?token=reminder/);
  assert.match(unpaid.html, /unsubscribe\?token=reminder/);
  assert.doesNotMatch(pause.html, /unsubscribe\/marketing/);
  assert.doesNotMatch(unpaid.html, /unsubscribe\/marketing/);
});

test('deadline notice and unpaid Wednesday lock stay transactional', () => {
  const deadline = renderSubscriptionDeadlineEmail({ firstName: 'Alex' });
  const lock = renderSubscriptionLockEmail({
    firstName: 'Alex',
    mealCount: 10,
    deliveryLabel: 'Sunday, January 10',
    chargedAddons: false,
  });
  assert.doesNotMatch(deadline.html, /unsubscribe\/marketing/);
  assert.doesNotMatch(lock.html, /unsubscribe\/marketing/);
  assert.doesNotMatch(deadline.html, /Unsubscribe from reminder emails/);
  assert.doesNotMatch(lock.html, /Unsubscribe from reminder emails/);
});

test('live January send is blocked before January 4, 2027 Toronto', () => {
  assert.throws(
    () => assertCampaignSendAllowed(LIVE_CAMPAIGN, new Date('2027-01-03T20:00:00.000Z')),
    /blocked until Monday, January 4, 2027/
  );
  assert.doesNotThrow(() => assertCampaignSendAllowed(LIVE_CAMPAIGN, new Date('2027-01-04T15:00:00.000Z')));
  assert.doesNotThrow(() => assertCampaignSendAllowed(TEST_CAMPAIGN, new Date('2026-12-29T20:00:00.000Z')));
});

test('marketing unsubscribe tokens are distinct from reminder tokens', () => {
  const previous = process.env.CRON_SECRET;
  const previousMarketing = process.env.MARKETING_UNSUBSCRIBE_SECRET;
  process.env.CRON_SECRET = 'test-secret';
  process.env.MARKETING_UNSUBSCRIBE_SECRET = 'marketing-test-secret';
  try {
    const userId = 'user-123';
    const reminder = createUnsubscribeToken(userId);
    const marketing = createMarketingUnsubscribeToken(userId);
    assert.equal(verifyUnsubscribeToken(reminder), userId);
    assert.equal(verifyMarketingUnsubscribeToken(marketing), userId);
    assert.equal(verifyMarketingUnsubscribeToken(reminder), null);
    assert.equal(verifyUnsubscribeToken(marketing), null);
  } finally {
    if (previous == null) delete process.env.CRON_SECRET;
    else process.env.CRON_SECRET = previous;
    if (previousMarketing == null) delete process.env.MARKETING_UNSUBSCRIBE_SECRET;
    else process.env.MARKETING_UNSUBSCRIBE_SECRET = previousMarketing;
  }
});

test('marketing tokens do not fall back to CRON_SECRET', () => {
  const previous = process.env.CRON_SECRET;
  const previousMarketing = process.env.MARKETING_UNSUBSCRIBE_SECRET;
  process.env.CRON_SECRET = 'test-secret';
  delete process.env.MARKETING_UNSUBSCRIBE_SECRET;
  try {
    assert.equal(createMarketingUnsubscribeToken('user-123'), '');
    assert.equal(verifyMarketingUnsubscribeToken('anything'), null);
    assert.equal(verifyUnsubscribeToken(createUnsubscribeToken('user-123')), 'user-123');
  } finally {
    if (previous == null) delete process.env.CRON_SECRET;
    else process.env.CRON_SECRET = previous;
    if (previousMarketing == null) delete process.env.MARKETING_UNSUBSCRIBE_SECRET;
    else process.env.MARKETING_UNSUBSCRIBE_SECRET = previousMarketing;
  }
});
