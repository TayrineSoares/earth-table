const { test } = require('node:test');
const assert = require('node:assert/strict');
const {
  renderPartnerCodeUsedEmail,
  renderPartnerMonthlyInvoiceEmail,
  renderAdminMonthlyInvoiceEmail,
  renderOwnerOrderEmail,
} = require('../src/utils/emailTemplates');
const { stripCardholderFromPartner } = require('../src/queries/partner');

const referredOrder = {
  id: 42,
  item_subtotal_cents: 5000,
  user: { first_name: 'Alex', last_name: 'Kim' },
  buyer_name: 'Jordan Lee',
  cardholder_name: 'Jordan Lee',
  customer_name: 'Alex Kim',
  order_date: '2026-08-04T15:00:00.000Z',
  amount_cents: 500,
  payout_type: 'cash',
};

test('partner code-used and monthly emails omit the cardholder name', () => {
  const codeUsed = renderPartnerCodeUsedEmail({
    partner: { referral_code: 'JOSH15' },
    partnerUser: { first_name: 'Tayrine' },
    order: referredOrder,
    earn: { amount_cents: 500, payout_type: 'cash' },
  });
  assert.match(codeUsed.html, /Alex Kim/);
  assert.doesNotMatch(codeUsed.html, /Jordan Lee/);
  assert.doesNotMatch(codeUsed.html, /Cardholder/);
  assert.doesNotMatch(codeUsed.text, /Jordan Lee/);

  const monthly = renderPartnerMonthlyInvoiceEmail({
    invoice: { cash_cents: 500, credit_cents: 0, total_cents: 500 },
    partner: { referral_code: 'JOSH15' },
    user: { first_name: 'Tayrine' },
    periodLabel: 'August 2026',
    orders: [referredOrder],
  });
  assert.match(monthly.html, /Alex Kim/);
  assert.doesNotMatch(monthly.html, /Jordan Lee/);
  assert.doesNotMatch(monthly.text, /Jordan Lee/);
});

test('admin partner statement and owner order email still show the cardholder', () => {
  const adminMonthly = renderAdminMonthlyInvoiceEmail({
    invoice: { cash_cents: 500, credit_cents: 0, total_cents: 500 },
    partner: { referral_code: 'JOSH15' },
    user: { first_name: 'Tayrine', last_name: 'Soares', email: 'partner@example.com' },
    periodLabel: 'August 2026',
    orders: [referredOrder],
  });
  assert.match(adminMonthly.html, /Jordan Lee/);
  assert.match(adminMonthly.text, /Jordan Lee/);

  const owner = renderOwnerOrderEmail({
    id: 42,
    status: 'paid',
    total_cents: 5650,
    buyer_email: 'alex@example.com',
    buyer_phone_number: '4165550199',
    user: { first_name: 'Alex', last_name: 'Kim' },
    buyer_name: 'Jordan Lee',
    cardholder_name: 'Jordan Lee',
    items: [],
  });
  assert.match(owner.html, /Jordan Lee/);
});

test('partner Profile payload drops cardholder_name', () => {
  const stripped = stripCardholderFromPartner({
    months: [{ orders: [{ customer_name: 'Alex Kim', cardholder_name: 'Jordan Lee' }] }],
  });
  assert.equal(stripped.months[0].orders[0].customer_name, 'Alex Kim');
  assert.equal(stripped.months[0].orders[0].cardholder_name, undefined);
});
