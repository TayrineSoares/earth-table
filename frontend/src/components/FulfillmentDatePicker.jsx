import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import {
  blockedHolidaysLabel,
  formatAsYmd,
  formatLongDate,
  isBlockedHoliday,
  isSelectableFulfillmentDate,
  isSundayYmd,
  parseLocalYmd,
} from '../helpers/blockedDates';
import '../styles/FulfillmentDatePicker.css';

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

function monthStart(year, monthIndex) {
  return new Date(year, monthIndex, 1);
}

function shiftMonth(year, monthIndex, delta) {
  return new Date(year, monthIndex + delta, 1);
}

function sameMonth(a, b) {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth();
}

/**
 * Custom calendar so holidays can be disabled (native input type=date cannot).
 * Mobile-safe: tap targets, no spinner onChange races, click-outside + Escape.
 */
export default function FulfillmentDatePicker({
  id,
  value = '',
  min,
  onChange,
  disabled = false,
  sundaysOnly = false,
  'aria-label': ariaLabel = 'Select a date',
}) {
  const autoId = useId();
  const fieldId = id || autoId;
  const rootRef = useRef(null);
  const [open, setOpen] = useState(false);

  const minDate = useMemo(
    () => (min ? parseLocalYmd(min) : new Date()),
    [min],
  );

  const selectedDate = value ? parseLocalYmd(value) : null;

  const [view, setView] = useState(() =>
    monthStart(
      (selectedDate && !Number.isNaN(selectedDate.getTime())
        ? selectedDate
        : minDate
      ).getFullYear(),
      (selectedDate && !Number.isNaN(selectedDate.getTime())
        ? selectedDate
        : minDate
      ).getMonth(),
    ),
  );

  useEffect(() => {
    if (!open) return;
    const anchor =
      selectedDate && !Number.isNaN(selectedDate.getTime())
        ? selectedDate
        : minDate;
    setView(monthStart(anchor.getFullYear(), anchor.getMonth()));
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps -- only re-sync when opening

  useEffect(() => {
    if (!open) return undefined;

    const onPointerDown = (event) => {
      if (!rootRef.current?.contains(event.target)) {
        setOpen(false);
      }
    };
    const onKeyDown = (event) => {
      if (event.key === 'Escape') setOpen(false);
    };

    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('touchstart', onPointerDown, { passive: true });
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('touchstart', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  const viewYear = view.getFullYear();
  const viewMonth = view.getMonth();
  const firstWeekday = monthStart(viewYear, viewMonth).getDay();
  const daysCount = new Date(viewYear, viewMonth + 1, 0).getDate();

  const minMonth = monthStart(minDate.getFullYear(), minDate.getMonth());
  const canGoPrev = view > minMonth;
  // Allow booking a few months ahead without an open-ended scroll
  const maxMonth = monthStart(minDate.getFullYear(), minDate.getMonth() + 4);
  const canGoNext = view < maxMonth;

  const cells = useMemo(() => {
    const list = [];
    for (let i = 0; i < firstWeekday; i += 1) {
      list.push({ key: `pad-${i}`, empty: true });
    }
    for (let day = 1; day <= daysCount; day += 1) {
      const ymd = formatAsYmd(new Date(viewYear, viewMonth, day));
      const holiday = isBlockedHoliday(ymd);
      const weekdayBlocked = sundaysOnly && !isSundayYmd(ymd);
      const selectable = isSelectableFulfillmentDate(ymd, min, { sundaysOnly });
      list.push({
        key: ymd,
        day,
        ymd,
        holiday,
        weekdayBlocked,
        selectable,
        selected: value === ymd,
      });
    }
    return list;
  }, [daysCount, firstWeekday, min, sundaysOnly, value, viewMonth, viewYear]);

  const displayLabel = value ? formatLongDate(value) : 'Select a date';
  const monthTitle = view.toLocaleDateString('en-US', {
    month: 'long',
    year: 'numeric',
  });

  const pickDay = (cell) => {
    if (!cell.selectable || cell.empty) return;
    onChange?.(cell.ymd);
    setOpen(false);
  };

  return (
    <div className="fulfillment-date-picker" ref={rootRef}>
      <button
        type="button"
        id={fieldId}
        className={`fulfillment-date-trigger${open ? ' is-open' : ''}${value ? '' : ' is-placeholder'}`}
        aria-label={ariaLabel}
        aria-haspopup="dialog"
        aria-expanded={open}
        disabled={disabled}
        onClick={() => setOpen((prev) => !prev)}
      >
        <span className="fulfillment-date-trigger-text">{displayLabel}</span>
        <span className="fulfillment-date-trigger-hint" aria-hidden="true">
          {open ? 'Hide' : 'Pick'}
        </span>
      </button>

      {open ? (
        <div
          className="fulfillment-date-popover"
          role="dialog"
          aria-modal="false"
          aria-label="Choose a date"
        >
          <div className="fulfillment-date-nav">
            <button
              type="button"
              className="fulfillment-date-nav-btn"
              aria-label="Previous month"
              disabled={!canGoPrev}
              onClick={() =>
                setView(shiftMonth(viewYear, viewMonth, -1))
              }
            >
              <ChevronLeft size={22} strokeWidth={1.75} aria-hidden="true" />
            </button>
            <p className="fulfillment-date-month">{monthTitle}</p>
            <button
              type="button"
              className="fulfillment-date-nav-btn"
              aria-label="Next month"
              disabled={!canGoNext}
              onClick={() =>
                setView(shiftMonth(viewYear, viewMonth, 1))
              }
            >
              <ChevronRight size={22} strokeWidth={1.75} aria-hidden="true" />
            </button>
          </div>

          <div className="fulfillment-date-weekdays" aria-hidden="true">
            {WEEKDAYS.map((label) => (
              <span key={label} className="fulfillment-date-weekday">
                {label}
              </span>
            ))}
          </div>

          <div className="fulfillment-date-grid">
            {cells.map((cell) => {
              if (cell.empty) {
                return (
                  <span
                    key={cell.key}
                    className="fulfillment-date-cell is-empty"
                  />
                );
              }

              const className = [
                'fulfillment-date-cell',
                cell.selected ? 'is-selected' : '',
                !cell.selectable ? 'is-disabled' : '',
                cell.holiday ? 'is-holiday' : '',
              ]
                .filter(Boolean)
                .join(' ');

              const title = cell.holiday
                ? `Closed (${blockedHolidaysLabel()})`
                : cell.weekdayBlocked
                  ? 'Delivery is available on Sundays.'
                  : !cell.selectable
                    ? 'Unavailable'
                    : undefined;

              return (
                <button
                  key={cell.key}
                  type="button"
                  className={className}
                  disabled={!cell.selectable}
                  aria-label={
                    cell.holiday
                      ? `${formatLongDate(cell.ymd)} — closed for holidays`
                      : cell.weekdayBlocked
                        ? `${formatLongDate(cell.ymd)} — delivery is available on Sundays`
                        : formatLongDate(cell.ymd)
                  }
                  aria-pressed={cell.selected}
                  title={title}
                  onClick={() => pickDay(cell)}
                >
                  {cell.day}
                </button>
              );
            })}
          </div>

          <p className="fulfillment-date-legend">
            {sundaysOnly
              ? 'Grey dates are closed (weekdays, holidays, or under 24h notice). Delivery is available on Sundays.'
              : 'Grey dates are closed (holidays or under 24h notice).'}
          </p>
        </div>
      ) : null}
    </div>
  );
}
