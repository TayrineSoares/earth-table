const BLOCKED_MMDD = new Set([
  '12-24',
  '12-25',
  '12-26',
  '12-27',
  '12-28',
  '12-31',
  '01-01',
  '01-02',
  '01-03',
]);

function isBlockedHoliday(yyyyMmDd) {
  if (!yyyyMmDd) return false;
  const parts = String(yyyyMmDd).split('-');
  if (parts.length !== 3) return false;
  return BLOCKED_MMDD.has(`${parts[1]}-${parts[2]}`);
}

function isSundayYmd(yyyyMmDd) {
  if (!yyyyMmDd) return false;
  const parts = String(yyyyMmDd).split('-');
  if (parts.length !== 3) return false;
  const year = Number(parts[0]);
  const month = Number(parts[1]);
  const day = Number(parts[2]);
  if (!year || !month || !day) return false;
  return new Date(Date.UTC(year, month - 1, day, 12)).getUTCDay() === 0;
}

function holidayError(type) {
  return `${type} is unavailable on holidays (Dec 24–28 and Dec 31–Jan 3).`;
}

module.exports = {
  BLOCKED_MMDD,
  isBlockedHoliday,
  isSundayYmd,
  holidayError,
};
