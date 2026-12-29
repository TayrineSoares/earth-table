/**
 * January promo recipient check and send.
 *
 * Dry run (default): prints the approved list. Does not send.
 * Test send: --send-test emails only TEST_RECIPIENTS with campaign january15-2027-test.
 * Live send: --send-live emails the other approved accounts on/after January 4, 2027.
 *
 *   node scripts/january-promo-send.js
 *   node scripts/january-promo-send.js --send-test
 *   node scripts/january-promo-send.js --send-live
 */
require('dotenv').config();
const readline = require('readline');
const supabase = require('../supabase/db');
const {
  marketingOptedOut,
  sendJanuaryPromoEmail,
  TEST_CAMPAIGN,
  LIVE_CAMPAIGN,
  assertCampaignSendAllowed,
} = require('../src/emails/sendMarketingEmail');
const { formatMarketingFirstName, renderJanuaryPromoEmail } = require('../src/utils/emailTemplates');
const {
  marketingUnsubscribeUrl,
  marketingUnsubscribeApiUrl,
  assertMarketingUnsubscribeSecret,
  assertLiveMarketingLinks,
} = require('../src/emails/unsubscribeToken');

const TEST_RECIPIENTS = [
  'tayrinecristina2@gmail.com',
  'tayrine@mykitchenops.com',
];

const REST_RECIPIENTS = [
  'tayrinecristina@hotmail.com',
  'emilylerner0@gmail.com',
  'katherine.abc15@gmail.com',
  'anthony.calamia4@gmail.com',
  'nardella.cn@gmail.com',
  'setareh.hooshmand@gmail.com',
  'wadi.dalia@gmail.com',
  'justinka13@hotmail.com',
  'nenavilla036@gmail.com',
  'alexbarci4@gmail.com',
  'selena@primaeventspace.com',
];

const APPROVED_RECIPIENTS = [...TEST_RECIPIENTS, ...REST_RECIPIENTS];
const LIVE_CONFIRM = 'SEND JANUARY15';

function normalizeEmail(email) {
  return String(email || '').trim().toLowerCase();
}

async function loadUsers(emails) {
  const { data, error } = await supabase
    .from('users')
    .select('auth_user_id, email, first_name, last_name, email_prefs')
    .in('email', emails);
  if (error) throw error;
  const byEmail = Object.fromEntries(
    (data || []).map((row) => [normalizeEmail(row.email), row])
  );
  return emails.map((email) => ({ email, user: byEmail[normalizeEmail(email)] || null }));
}

function printGroup(title, rows) {
  console.log(`\n${title} (${rows.length})`);
  for (const row of rows) {
    if (!row.user) {
      console.log(`- MISSING ${row.email}`);
      continue;
    }
    const optedOut = marketingOptedOut(row.user);
    const greeting = formatMarketingFirstName(row.user.first_name) || 'there';
    console.log(`- ${row.email} | Hi ${greeting} | marketingOptOut=${optedOut}`);
  }
}

function assertApprovedOnly(emails) {
  const approved = new Set(APPROVED_RECIPIENTS.map(normalizeEmail));
  const unknown = emails.map(normalizeEmail).filter((email) => !approved.has(email));
  if (unknown.length) {
    throw new Error(`Stop: recipient is not on the approved list: ${unknown.join(', ')}`);
  }
}

function assertTestRecipientsOnly(emails) {
  const allowed = new Set(TEST_RECIPIENTS.map(normalizeEmail));
  const extra = emails.map(normalizeEmail).filter((email) => !allowed.has(email));
  if (extra.length) {
    throw new Error(`Stop: test send can only email the two test accounts: ${extra.join(', ')}`);
  }
}

function planTestSend(rows) {
  const emails = rows.map((row) => row.email);
  assertTestRecipientsOnly(emails);
  if (rows.length !== TEST_RECIPIENTS.length || rows.some((row) => !row.user)) {
    throw new Error('Stop: test send needs both test accounts.');
  }
  return rows.filter((row) => row.user && !marketingOptedOut(row.user));
}

function planLiveSend(rows, now = new Date()) {
  assertCampaignSendAllowed(LIVE_CAMPAIGN, now);
  const emails = rows.map((row) => row.email);
  assertApprovedOnly(emails);
  const testSet = new Set(TEST_RECIPIENTS.map(normalizeEmail));
  if (emails.some((email) => testSet.has(normalizeEmail(email)))) {
    throw new Error('Stop: live send cannot include the two test accounts.');
  }
  if (rows.some((row) => !row.user)) {
    throw new Error('Stop: live send is missing an approved account.');
  }
  const recipients = rows.filter((row) => row.user && !marketingOptedOut(row.user));
  if (recipients.length > 11) {
    throw new Error(`Stop: live send has ${recipients.length} recipients; the maximum is 11.`);
  }
  return recipients;
}

function assertReadyToSend() {
  assertMarketingUnsubscribeSecret();
  assertLiveMarketingLinks();
}

async function askLiveConfirm() {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  const answer = await new Promise((resolve) => {
    rl.question(`Type ${LIVE_CONFIRM} to continue: `, resolve);
  });
  rl.close();
  return String(answer || '').trim() === LIVE_CONFIRM;
}

async function sendRows(campaign, rows) {
  const results = [];
  for (const row of rows) {
    const result = await sendJanuaryPromoEmail({
      campaign,
      userId: row.user.auth_user_id,
    });
    results.push({ email: row.email, ...result });
    console.log(`- ${row.email}: ${result.skipped ? `skipped (${result.reason})` : 'sent'}`);
  }
  return results;
}

async function dryRun() {
  const testRows = await loadUsers(TEST_RECIPIENTS);
  const restRows = await loadUsers(REST_RECIPIENTS);
  const all = [...testRows, ...restRows];
  const missing = all.filter((row) => !row.user);
  const optedOut = all.filter((row) => row.user && marketingOptedOut(row.user));

  console.log('No emails sent.');
  console.log(`Test campaign: ${TEST_CAMPAIGN}`);
  console.log(`Live campaign: ${LIVE_CAMPAIGN}`);
  console.log(`Approved total: ${all.length} (expect 13)`);
  console.log(`Second send: ${restRows.length} (expect 11; test-account opt-outs do not change this count)`);

  printGroup('Test first', testRows);
  printGroup('Then the other 11', restRows);

  if (all.length !== 13 || restRows.length !== 11 || missing.length) {
    console.error('\nStop: recipient count or lookup does not match the approved list.');
    process.exit(1);
  }

  const sampleUser = restRows.find((row) => row.user)?.user;
  if (sampleUser) {
    const href = marketingUnsubscribeUrl(sampleUser.auth_user_id);
    const msg = renderJanuaryPromoEmail({
      firstName: sampleUser.first_name,
      unsubscribeHref: href,
    });
    console.log('\nSample subject:', msg.subject);
    console.log('Sample greeting uses capitalized first name.');
    if (href) {
      console.log('Sample marketing page:', href.split('?')[0]);
      console.log('Sample List-Unsubscribe API:', marketingUnsubscribeApiUrl(sampleUser.auth_user_id).split('?')[0]);
    }
  }

  if (optedOut.length) {
    console.log(`\nMarketing opt-outs on the approved list: ${optedOut.map((row) => row.email).join(', ')}`);
  } else {
    console.log('\nNo marketing opt-outs on the approved list.');
  }
}

async function sendTest() {
  assertReadyToSend();
  const rows = await loadUsers(TEST_RECIPIENTS);
  const recipients = planTestSend(rows);
  printGroup('Test send', recipients);
  console.log(`\nSending test campaign ${TEST_CAMPAIGN} to ${recipients.length} account(s).`);
  await sendRows(TEST_CAMPAIGN, recipients);
}

async function sendLive() {
  assertReadyToSend();
  const rows = await loadUsers(REST_RECIPIENTS);
  const recipients = planLiveSend(rows);
  printGroup('Live send', recipients);
  console.log(`\nLive recipient count: ${recipients.length}`);
  const confirmed = await askLiveConfirm();
  if (!confirmed) {
    console.error('Stop: confirmation did not match SEND JANUARY15.');
    process.exit(1);
  }
  await sendRows(LIVE_CAMPAIGN, recipients);
}

async function main() {
  if (process.argv.includes('--send')) {
    console.error('Refusing --send. Use --send-test or --send-live.');
    process.exit(1);
  }
  if (process.argv.includes('--send-test') && process.argv.includes('--send-live')) {
    console.error('Stop: choose either --send-test or --send-live.');
    process.exit(1);
  }
  if (process.argv.includes('--send-test')) {
    await sendTest();
    return;
  }
  if (process.argv.includes('--send-live')) {
    await sendLive();
    return;
  }
  await dryRun();
}

module.exports = {
  TEST_RECIPIENTS,
  REST_RECIPIENTS,
  APPROVED_RECIPIENTS,
  TEST_CAMPAIGN,
  LIVE_CAMPAIGN,
  LIVE_CONFIRM,
  assertApprovedOnly,
  assertTestRecipientsOnly,
  planTestSend,
  planLiveSend,
  assertReadyToSend,
};

if (require.main === module) {
  main().catch((err) => {
    console.error(err.message || err);
    process.exit(1);
  });
}
