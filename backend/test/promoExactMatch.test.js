const { test } = require('node:test');
const assert = require('node:assert/strict');
const { escapeIlikeExact, normalize, isOncePerCustomer, globalMaxUses } = require('../src/queries/promo_code');

test('escapeIlikeExact neutralizes wildcard characters', () => {
  assert.equal(escapeIlikeExact('%'), '\\%');
  assert.equal(escapeIlikeExact('_'), '\\_');
  assert.equal(escapeIlikeExact('A%B_C'), 'A\\%B\\_C');
  assert.equal(escapeIlikeExact('SUMMER20'), 'SUMMER20');
});

test('normalize trims promo input', () => {
  assert.equal(normalize('  summer  '), 'summer');
  assert.equal(normalize(''), '');
});

test('max uses of 1 is once per customer, not a global cap', () => {
  assert.equal(isOncePerCustomer({ max_uses: 1, once_per_customer: false }), true);
  assert.equal(globalMaxUses({ max_uses: 1 }), null);
  assert.equal(isOncePerCustomer({ max_uses: null, once_per_customer: true }), true);
  assert.equal(globalMaxUses({ max_uses: 5 }), 5);
  assert.equal(isOncePerCustomer({ max_uses: 5, once_per_customer: false }), false);
});
