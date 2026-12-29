const { test } = require('node:test');
const assert = require('node:assert/strict');
const {
  isBlockedHoliday,
  isSundayYmd,
} = require('../src/helpers/fulfillmentDates');

test('regular delivery dates must be Sundays and skip holiday Sundays', () => {
  assert.equal(isSundayYmd('2027-01-10'), true);
  assert.equal(isSundayYmd('2026-12-30'), false);
  assert.equal(isSundayYmd('2027-01-03'), true);
  assert.equal(isBlockedHoliday('2027-01-03'), true);
  assert.equal(isBlockedHoliday('2027-01-10'), false);
});

test('pickup weekdays stay open when they are not holidays', () => {
  assert.equal(isBlockedHoliday('2026-12-30'), false);
  assert.equal(isSundayYmd('2026-12-30'), false);
});
