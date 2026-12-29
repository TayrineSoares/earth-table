// Holidays that repeat every year (MM-DD). Checkout blocking and holiday
// banners both read this list — update here when the closed days change.
export const BLOCKED_MMDD = new Set([
  "12-24",
  "12-25",
  "12-26",
  "12-27",
  "12-28",
  "12-31",
  "01-01",
  "01-02",
  "01-03",
]);

const TORONTO_TZ = "America/Toronto";

function pad2(n) {
  return String(n).padStart(2, "0");
}

/** Calendar YYYY-MM-DD in America/Toronto. */
function torontoYmd(now = new Date()) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: TORONTO_TZ,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

function addCalendarDaysYmd(yyyyMmDd, days) {
  const [y, m, d] = yyyyMmDd.split("-").map(Number);
  const utc = new Date(Date.UTC(y, m - 1, d + days));
  return `${utc.getUTCFullYear()}-${pad2(utc.getUTCMonth() + 1)}-${pad2(utc.getUTCDate())}`;
}

/**
 * Winter holiday season that ends in January of `endYear`.
 * December MM-DDs belong to the previous calendar year.
 */
function holidaySeasonYmds(endYear) {
  const dates = [];
  for (const mmdd of BLOCKED_MMDD) {
    const month = Number(mmdd.slice(0, 2));
    dates.push(month >= 7 ? `${endYear - 1}-${mmdd}` : `${endYear}-${mmdd}`);
  }
  dates.sort();
  return dates;
}

/**
 * Holiday notices stay up through the last checkout-blocked day and hide
 * at 12:00 AM America/Toronto the next morning. They come back on the 1st
 * of the month of the first blocked date so next year only BLOCKED_MMDD
 * needs to change.
 */
export function isHolidayNoticeVisible(now = new Date()) {
  if (BLOCKED_MMDD.size === 0) return false;

  const today = torontoYmd(now);
  const year = Number(today.slice(0, 4));
  const month = Number(today.slice(5, 7));
  const seasonEndYear = month >= 7 ? year + 1 : year;
  const season = holidaySeasonYmds(seasonEndYear);
  if (!season.length) return false;

  const showFrom = `${season[0].slice(0, 7)}-01`;
  const hideOn = addCalendarDaysYmd(season[season.length - 1], 1);
  return today >= showFrom && today < hideOn;
}

export function isBlockedHoliday(yyyyMmDd) {
  if (!yyyyMmDd) return false;

  const parts = yyyyMmDd.split("-");
  if (parts.length !== 3) return false;

  const mm = parts[1];
  const dd = parts[2];
  const mmdd = `${mm}-${dd}`;

  return BLOCKED_MMDD.has(mmdd);
}

/** Format a local Date as YYYY-MM-DD (no UTC shift). */
export function formatAsYmd(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

/** Calendar Sunday for a YYYY-MM-DD local date. */
export function isSundayYmd(yyyyMmDd) {
  if (!yyyyMmDd) return false;
  const date = parseLocalYmd(yyyyMmDd);
  return !Number.isNaN(date.getTime()) && date.getDay() === 0;
}

/**
 * Date is open for pickup/delivery: on/after min (YYYY-MM-DD) and not a holiday.
 * Pass { sundaysOnly: true } for regular delivery.
 */
export function isSelectableFulfillmentDate(yyyyMmDd, minYmd, { sundaysOnly = false } = {}) {
  if (!yyyyMmDd) return false;
  if (minYmd && yyyyMmDd < minYmd) return false;
  if (isBlockedHoliday(yyyyMmDd)) return false;
  if (sundaysOnly && !isSundayYmd(yyyyMmDd)) return false;
  return true;
}

/** Short label for date-field errors */
export function blockedHolidaysLabel() {
  return "Dec 24–28 and Dec 31–Jan 3";
}

/** Cart / checkout notice copy. Null after the holiday break. */
export function holidayClosureBanner(now = new Date()) {
  if (!isHolidayNoticeVisible(now)) return null;
  return {
    title: "We're taking a holiday break",
    body: "No pickups or deliveries Dec 24–28 and Dec 31–Jan 3. Happy holidays!",
  };
}

/** Subscribe & Save / My Plans / admin notice. Null after the holiday break. */
export function subscriptionHolidayBanner(now = new Date()) {
  if (!isHolidayNoticeVisible(now)) return null;
  return {
    title: "Subscription boxes are on a holiday break",
    body: "There won't be any boxes Dec 24–28 or Dec 31–Jan 3. Weekly box starts again after the holidays. Dec 20 still ships; next open Sunday after the break is January 10.",
  };
}

/** Parse YYYY-MM-DD as a local calendar date (no UTC shift). */
export function parseLocalYmd(yyyyMmDd) {
  const [y, m, d] = (yyyyMmDd || "").split("-").map(Number);
  return new Date(y, m - 1, d);
}

/** Sunday, September 27th */
export function formatLongDate(yyyyMmDd) {
  if (!yyyyMmDd) return "";
  const date = parseLocalYmd(yyyyMmDd);
  if (Number.isNaN(date.getTime())) return "";
  const n = date.getDate();
  const v = n % 100;
  const ordinal =
    v >= 11 && v <= 13
      ? `${n}th`
      : n % 10 === 1
        ? `${n}st`
        : n % 10 === 2
          ? `${n}nd`
          : n % 10 === 3
            ? `${n}rd`
            : `${n}th`;
  const weekday = date.toLocaleDateString("en-US", { weekday: "long" });
  const month = date.toLocaleDateString("en-US", { month: "long" });
  return `${weekday}, ${month} ${ordinal}`;
}
