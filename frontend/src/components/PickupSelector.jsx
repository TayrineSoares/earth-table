import '../styles/PickupSelector.css';
import { useEffect, useMemo, useState } from 'react';
import {
  isBlockedHoliday,
  blockedHolidaysLabel,
  formatAsYmd,
  formatLongDate,
  parseLocalYmd,
} from '../helpers/blockedDates';
import FulfillmentDatePicker from './FulfillmentDatePicker';

const PickupSelector = ({
  pickupDate,
  pickupTime,
  onDateChange,
  onTimeChange,
  lockedDate,
  dateLabel = 'Pickup Date',
  showReviewNotes = true,
}) => {
  const [dateError, setDateError] = useState('');
  const [timeError, setTimeError] = useState('');
  const locked = Boolean(lockedDate);

  // Parse YYYY-MM-DD as LOCAL date (no timezone shift)
  const parseLocal = parseLocalYmd;
  const lockedDateLabel = locked ? formatLongDate(lockedDate) : '';

  // --- 24h cutoff ---
  const minDateTime = useMemo(() => {
    const t = new Date();
    t.setMinutes(t.getMinutes() + 24 * 60);
    return t;
  }, []);
  const minDateStr = formatAsYmd(minDateTime);

  useEffect(() => {
    if (!locked) return;
    if (pickupDate !== lockedDate) onDateChange(lockedDate);
    setDateError('');
  }, [locked, lockedDate, pickupDate, onDateChange]);

  // Time helpers
  const timeToMinutes = (hhmm) => {
    const [h, m] = hhmm.split(':').map(Number);
    return h * 60 + m;
  };
  const slotStartMinutes = (slot) =>
    timeToMinutes(slot.split('-')[0]);
  const cutoffMinutes =
    minDateTime.getHours() * 60 + minDateTime.getMinutes();

  const SLOTS = ['10:00-13:00', '14:00-16:30'];

  const sameAsMinDate = pickupDate === minDateStr;

  const isSlotAllowed = (slot) =>
    locked || !sameAsMinDate || slotStartMinutes(slot) >= cutoffMinutes;

  const allowedSlotsForSelected = useMemo(() => {
    if (!pickupDate) return SLOTS;
    if (pickupDate !== minDateStr) return SLOTS;
    return SLOTS.filter(isSlotAllowed);
  }, [pickupDate, minDateStr]);

  // Custom calendar only emits selectable days; keep safety net for stale state
  const handleDateChange = (value) => {
    if (!value) return;

    if (isBlockedHoliday(value)) {
      setDateError(
        `Pickup is unavailable on holidays (${blockedHolidaysLabel()}).`,
      );
      onTimeChange('');
      return;
    }

    const selected = parseLocal(value);
    const minDateOnly = parseLocal(minDateStr);
    if (selected < minDateOnly) {
      setDateError(`Earliest pickup date is ${minDateStr}.`);
      onTimeChange('');
      return;
    }

    setDateError('');
    setTimeError('');
    onDateChange(value);
    onTimeChange('');
  };

  useEffect(() => {
    if (locked || !pickupDate) return;
    if (isBlockedHoliday(pickupDate)) {
      setDateError(
        `Pickup is unavailable on holidays (${blockedHolidaysLabel()}).`,
      );
      onDateChange('');
      onTimeChange('');
    }
  }, [locked, pickupDate, onDateChange, onTimeChange]);

  const handleTimeChange = (e) => {
    const value = e.target.value;
    setTimeError('');

    if (!value) {
      onTimeChange('');
      return;
    }

    if (!isSlotAllowed(value)) {
      onTimeChange('');
      setTimeError(
        'That time slot is not available with 24h notice. Please pick a later slot.'
      );
      return;
    }

    onTimeChange(value);
  };

  const showNoSlotsToday =
    !locked && pickupDate === minDateStr && allowedSlotsForSelected.length === 0;

  return (
    <section className="pickup-section">
      <div className="pickup-grid">
        {locked ? (
          <div className="pickup-field pickup-field-datetime">
            <p className="pickup-label">
              {dateLabel}
              {lockedDateLabel ? (
                <span className="pickup-label-date"> - {lockedDateLabel}</span>
              ) : null}
            </p>
            <select
              id="pickup-time"
              className="pickup-select"
              value={pickupTime}
              onChange={handleTimeChange}
              disabled={!pickupDate || !!dateError}
              aria-label="Pickup time"
            >
              <option value="">Select a time slot</option>
              {SLOTS.map((slot) => (
                <option
                  key={slot}
                  value={slot}
                  disabled={!isSlotAllowed(slot)}
                >
                  {slot}
                  {!isSlotAllowed(slot) ? ' — unavailable (<24h)' : ''}
                </option>
              ))}
            </select>
            {timeError ? <p className="pickup-error">{timeError}</p> : null}
            {showNoSlotsToday ? (
              <p className="pickup-hint">No slots left for this date.</p>
            ) : null}
          </div>
        ) : (
          <>
            <div className="pickup-field">
              <label htmlFor="pickup-date" className="pickup-label">
                Pickup Date &amp; Time
              </label>
              <div className="pickup-datetime-controls">
                <FulfillmentDatePicker
                  id="pickup-date"
                  value={pickupDate}
                  min={minDateStr}
                  onChange={handleDateChange}
                  aria-label="Pickup date"
                />
                <select
                  id="pickup-time"
                  className="pickup-select"
                  value={pickupTime}
                  onChange={handleTimeChange}
                  disabled={!pickupDate || !!dateError}
                  aria-label="Pickup time"
                >
                  <option value="">Select a time slot</option>
                  {SLOTS.map((slot) => (
                    <option
                      key={slot}
                      value={slot}
                      disabled={!isSlotAllowed(slot)}
                    >
                      {slot}
                      {!isSlotAllowed(slot) ? ' — unavailable (<24h)' : ''}
                    </option>
                  ))}
                </select>
              </div>
              <p className="pickup-hint">
                Pickups require at least 24 hours&apos; notice. Closed
                Dec 24–28 and Dec 31–Jan 3 for the holidays.
              </p>
              {dateError ? <p className="pickup-error">{dateError}</p> : null}
              {timeError ? <p className="pickup-error">{timeError}</p> : null}
              {showNoSlotsToday ? (
                <p className="pickup-hint">No slots left for this date.</p>
              ) : null}
            </div>
          </>
        )}
      </div>

      {showReviewNotes ? (
        <div className="general-text">
          <p>Please review your order details and pickup time before continuing.</p>
          <p>Once payment is processed, orders cannot be modified or cancelled.</p>
        </div>
      ) : null}
    </section>
  );
};

export default PickupSelector;
