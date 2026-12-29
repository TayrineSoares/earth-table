/**
 * January promo recipient check.
 *
 * Prints the approved list from live rows. Does not send.
 * Test sends use campaign january15-2027-test so a test can be resent after a fix.
 * The January 4 send uses january15-2027 and skips the two test accounts.
 * The live campaign is blocked before Monday, January 4, 2027 America/Toronto.
 *
 *   node scripts/january-promo-send.js
 */
require('dotenv').config();
const supabase = require('../supabase/db');
const { marketingOptedOut } = require('../src/emails/sendMarketingEmail');
const { formatMarketingFirstName, renderJanuaryPromoEmail } = require('../src/utils/emailTemplates');
const { marketingUnsubscribeUrl } = require('../src/emails/unsubscribeToken');

const TEST_CAMPAIGN = 'january15-2027-test';
const LIVE_CAMPAIGN = 'january15-2027';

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

async function loadUsers(emails) {
  const { data, error } = await supabase
    .from('users')
    .select('auth_user_id, email, first_name, last_name, email_prefs')
    .in('email', emails);
  if (error) throw error;
  const byEmail = Object.fromEntries(
    (data || []).map((row) => [String(row.email || '').trim().toLowerCase(), row])
  );
  return emails.map((email) => ({ email, user: byEmail[email] || null }));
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

async function main() {
  if (process.argv.includes('--send')) {
    console.error('Refusing to send. Approve the list, then the test send, then the January 4 send.');
    process.exit(1);
  }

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
  }

  if (optedOut.length) {
    console.log(`\nMarketing opt-outs on the approved list: ${optedOut.map((row) => row.email).join(', ')}`);
  } else {
    console.log('\nNo marketing opt-outs on the approved list.');
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
