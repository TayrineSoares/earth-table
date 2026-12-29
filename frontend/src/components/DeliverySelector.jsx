import "../styles/PickupSelector.css";
import { useMemo, useEffect, useState } from "react";
import {
  isBlockedHoliday,
  isSundayYmd,
  blockedHolidaysLabel,
  formatAsYmd,
  formatLongDate,
  parseLocalYmd,
} from "../helpers/blockedDates";
import FulfillmentDatePicker from "./FulfillmentDatePicker";

const pcRegex = /^[A-Za-z]\d[A-Za-z][ -]?\d[A-Za-z]\d$/; // Canadian postal code

export default function DeliverySelector({
  deliveryDate,
  onDeliveryDateChange, // (yyyy-mm-dd)
  postalCode,
  onPostalCodeChange,
  feeLine = null,
  onValidate, // ({ valid, normalizedPostal })
  lockedDate,
  showReviewNotes = true,
  onCalculate,
  calculateLoading = false,
  showDateField = true,
  sundaysOnly = false,
}) {
  const [dateError, setDateError] = useState("");
  const locked = Boolean(lockedDate);

  const parseLocal = parseLocalYmd;

  // --- strict 24h cutoff (now + 24h) ---
  const minDateTime = useMemo(() => {
    const t = new Date();
    t.setMinutes(t.getMinutes() + 24 * 60);
    return t;
  }, []);
  const minDateStr = formatAsYmd(minDateTime);

  const lockedDateLabel = locked ? formatLongDate(lockedDate) : "";

  useEffect(() => {
    if (!locked) return;
    if (deliveryDate !== lockedDate) onDeliveryDateChange(lockedDate);
    setDateError("");
  }, [locked, lockedDate, deliveryDate, onDeliveryDateChange]);

  // Delivery window (start/end minutes from midnight)
  const END_MIN = 18 * 60; // 18:00
  const cutoffMinutes = minDateTime.getHours() * 60 + minDateTime.getMinutes();

  // If chosen date is the earliest allowed date, we only have a valid slot
  // if the 24h cutoff is before the window end.
  const isMinDate = deliveryDate && deliveryDate === minDateStr;
  const hasAnyTimeLeftToday = cutoffMinutes < END_MIN;

  // Normalize postal like "M5V3L9" → "M5V 3L9"
  const normalizePostal = (value) => {
    if (!value) return "";
    const v = value.toUpperCase().replace(/\s+/g, "");
    if (v.length >= 6) return `${v.slice(0, 3)} ${v.slice(3, 6)}`;
    return v;
  };

  // Validate postal on change
  useEffect(() => {
    const valid = pcRegex.test(postalCode || "");
    onValidate?.({
      valid,
      normalizedPostal: valid ? normalizePostal(postalCode) : null,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [postalCode]);

  // Custom calendar only emits selectable days; keep safety net for stale state
  const handleDateChange = (selectedStr) => {
    if (!selectedStr) return;

    if (isBlockedHoliday(selectedStr)) {
      setDateError(
        `Delivery is unavailable on holidays (${blockedHolidaysLabel()}).`,
      );
      return;
    }

    if (sundaysOnly && !isSundayYmd(selectedStr)) {
      setDateError("Delivery is available on Sundays.");
      return;
    }

    const selected = parseLocal(selectedStr);
    const minDateOnly = parseLocal(minDateStr);
    if (selected < minDateOnly) {
      setDateError(`Earliest delivery date is ${minDateStr}.`);
      return;
    }

    setDateError("");
    onDeliveryDateChange(selectedStr);
  };

  useEffect(() => {
    if (locked || !deliveryDate) return;
    if (isBlockedHoliday(deliveryDate)) {
      setDateError(
        `Delivery is unavailable on holidays (${blockedHolidaysLabel()}).`,
      );
      onDeliveryDateChange("");
      return;
    }
    if (sundaysOnly && !isSundayYmd(deliveryDate)) {
      setDateError("Delivery is available on Sundays.");
      onDeliveryDateChange("");
    }
  }, [locked, deliveryDate, onDeliveryDateChange, sundaysOnly]);

  return (
    <section className="pickup-section">
      <div className="pickup-grid">
        {/* Postal Code */}
        <div className="pickup-field">
          <label className="pickup-label" htmlFor="delivery-postal">
            Add your postal code for a delivery quote
          </label>
          {onCalculate ? (
            <div className="promo-row">
              <input
                id="delivery-postal"
                className="pickup-input"
                placeholder="e.g., M5V 3L9"
                value={postalCode}
                autoComplete="postal-code"
                onChange={(e) => onPostalCodeChange(e.target.value)}
              />
              <button
                type="button"
                className={`checkout-button promo-apply-btn ${!pcRegex.test(postalCode || "") || calculateLoading ? "is-disabled" : ""}`}
                onClick={onCalculate}
                disabled={!pcRegex.test(postalCode || "") || calculateLoading}
              >
                {calculateLoading ? "Calculating…" : "Calculate"}
              </button>
            </div>
          ) : (
            <input
              id="delivery-postal"
              className="pickup-input"
              placeholder="e.g., M5V 3L9"
              value={postalCode}
              autoComplete="postal-code"
              onChange={(e) => onPostalCodeChange(e.target.value)}
            />
          )}
          {feeLine || null}
        </div>

        <div className="general-text">
          <p>
            Add your full delivery address in the Address box below.
          </p>
        </div>

        {/* Delivery Date */}
        {showDateField ? (
          <div className="pickup-field">
            <label
              className="pickup-label"
              htmlFor={locked ? undefined : "delivery-date"}
            >
              Delivery Date
              {locked && lockedDateLabel ? (
                <span className="pickup-label-date">
                  {" "}
                  - {lockedDateLabel}, between 11:00 AM and 6:00 PM
                </span>
              ) : null}
            </label>
            {locked ? null : (
              <FulfillmentDatePicker
                id="delivery-date"
                value={deliveryDate}
                min={minDateStr}
                onChange={handleDateChange}
                sundaysOnly={sundaysOnly}
                aria-label="Delivery date"
              />
            )}

            {!locked ? (
              <p className="pickup-hint">
                {sundaysOnly ? "Delivery is available on Sundays. " : ""}
                Deliveries require at least 24 hours&apos; notice. Delivery
                window is 11:00 AM – 6:00 PM. Closed Dec 24–28 and
                Dec 31–Jan 3 for the holidays.
              </p>
            ) : null}

            {dateError && (
              <p className="pickup-error" role="alert">
                {dateError}
              </p>
            )}

            {isMinDate && !hasAnyTimeLeftToday && !locked && (
              <div className="pickup-helper">
                <span>No slots left for this date.</span>
              </div>
            )}
          </div>
        ) : null}

        {showReviewNotes ? (
          <div className="general-text">
            <p>Please review your order details before continuing.</p>
            <p>
              Once payment is processed, orders cannot be modified or cancelled.
            </p>
          </div>
        ) : null}
      </div>
    </section>
  );
}
