// Holidays that repeat every year (MM-DD)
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

/**
 * Date is open for pickup/delivery: on/after min (YYYY-MM-DD) and not a holiday.
 */
export function isSelectableFulfillmentDate(yyyyMmDd, minYmd) {
  if (!yyyyMmDd) return false;
  if (minYmd && yyyyMmDd < minYmd) return false;
  if (isBlockedHoliday(yyyyMmDd)) return false;
  return true;
}

/** Short label for date-field errors */
export function blockedHolidaysLabel() {
  return "Dec 24–28 and Dec 31–Jan 3";
}

/** Cart / checkout notice copy */
export function holidayClosureBanner() {
  return {
    title: "We're taking a holiday break",
    body: "No pickups or deliveries Dec 24–28 and Dec 31–Jan 3. Happy holidays!",
  };
}

/** Subscribe & Save / My Plans / admin notice */
export function subscriptionHolidayBanner() {
  return {
    title: "Subscription boxes will be on a holiday break",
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
