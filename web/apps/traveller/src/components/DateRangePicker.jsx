import React, { useState, useRef, useEffect, useMemo } from 'react';
import { FiCalendar, FiChevronLeft, FiChevronRight, FiX } from 'react-icons/fi';

const WEEKDAYS = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];
const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

function toIsoDate(year, monthIndex, day) {
  const m = String(monthIndex + 1).padStart(2, '0');
  const d = String(day).padStart(2, '0');
  return `${year}-${m}-${d}`;
}

function parseIsoParts(iso) {
  if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return null;
  const [y, m, d] = iso.split('-').map(Number);
  return { year: y, month: m - 1, day: d };
}

function addDaysIso(iso, days) {
  const d = new Date(`${iso}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return '';
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().split('T')[0];
}

export function DateRangePicker({
  startDate = '',
  endDate = '',
  onRangeChange,
  minDate = '',
}) {
  const [open, setOpen] = useState(false);
  const [hoverDate, setHoverDate] = useState('');
  const [draftStart, setDraftStart] = useState(startDate);
  const [draftEnd, setDraftEnd] = useState(endDate);
  const [selectingEnd, setSelectingEnd] = useState(false);
  const containerRef = useRef(null);

  const initialView = useMemo(() => {
    const parsed = parseIsoParts(startDate);
    if (parsed) return { year: parsed.year, month: parsed.month };
    const now = new Date();
    return { year: now.getFullYear(), month: now.getMonth() };
  }, [startDate]);

  const [viewYear, setViewYear] = useState(initialView.year);
  const [viewMonth, setViewMonth] = useState(initialView.month);

  useEffect(() => {
    setDraftStart(startDate);
    setDraftEnd(endDate);
  }, [startDate, endDate]);

  useEffect(() => {
    function handleOutside(e) {
      if (containerRef.current && !containerRef.current.contains(e.target)) {
        setOpen(false);
        setSelectingEnd(false);
      }
    }
    if (open) {
      document.addEventListener('mousedown', handleOutside);
    }
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [open]);

  const todayIso = useMemo(() => {
    const now = new Date();
    return toIsoDate(now.getFullYear(), now.getMonth(), now.getDate());
  }, []);

  const effectiveMin = minDate || todayIso;

  const calendarCells = useMemo(() => {
    const firstDay = new Date(Date.UTC(viewYear, viewMonth, 1)).getUTCDay();
    const daysInMonth = new Date(Date.UTC(viewYear, viewMonth + 1, 0)).getUTCDate();
    const cells = [];
    for (let i = 0; i < firstDay; i += 1) {
      cells.push(null);
    }
    for (let d = 1; d <= daysInMonth; d += 1) {
      cells.push(toIsoDate(viewYear, viewMonth, d));
    }
    return cells;
  }, [viewYear, viewMonth]);

  const goPrevMonth = () => {
    if (viewMonth === 0) {
      setViewMonth(11);
      setViewYear((y) => y - 1);
    } else {
      setViewMonth((m) => m - 1);
    }
  };

  const goNextMonth = () => {
    if (viewMonth === 11) {
      setViewMonth(0);
      setViewYear((y) => y + 1);
    } else {
      setViewMonth((m) => m + 1);
    }
  };

  const handleDayClick = (iso) => {
    if (effectiveMin && iso < effectiveMin) return;

    if (!selectingEnd || !draftStart) {
      setDraftStart(iso);
      setDraftEnd('');
      setSelectingEnd(true);
      onRangeChange?.({ startDate: iso, endDate: '' });
      return;
    }

    let finalStart = draftStart;
    let finalEnd = iso;
    if (finalEnd < finalStart) {
      finalStart = iso;
      finalEnd = draftStart;
    }
    setDraftStart(finalStart);
    setDraftEnd(finalEnd);
    setSelectingEnd(false);
    setHoverDate('');
    onRangeChange?.({ startDate: finalStart, endDate: finalEnd });
    setOpen(false);
  };

  const applyPresetDays = (days) => {
    const baseStart = draftStart && draftStart >= effectiveMin ? draftStart : effectiveMin;
    const nextEnd = addDaysIso(baseStart, days - 1);
    setDraftStart(baseStart);
    setDraftEnd(nextEnd);
    setSelectingEnd(false);
    onRangeChange?.({ startDate: baseStart, endDate: nextEnd });
    setOpen(false);
  };

  const previewEnd = selectingEnd && hoverDate && draftStart ? hoverDate : draftEnd;
  const rangeLow =
    draftStart && previewEnd ? (draftStart <= previewEnd ? draftStart : previewEnd) : draftStart;
  const rangeHigh =
    draftStart && previewEnd ? (draftStart <= previewEnd ? previewEnd : draftStart) : '';

  return (
    <div ref={containerRef} style={{ position: 'relative', marginBottom: '0.75rem' }}>
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: '0.5rem',
        }}
      >
        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '8px',
            padding: '0.5rem 0.9rem',
            borderRadius: '8px',
            border: open ? '1.5px solid #0C4E28' : '1.5px solid #CBD5E1',
            background: open ? '#F0F7F2' : '#F8FAFC',
            color: '#0C4E28',
            fontWeight: 700,
            fontSize: '0.85rem',
            cursor: 'pointer',
          }}
        >
          <FiCalendar size={15} />
          <span>
            {startDate && endDate
              ? `Custom Range: ${startDate} → ${endDate}`
              : 'Pick Custom Date Range (Calendar)'}
          </span>
        </button>

        {startDate && endDate && (
          <button
            type="button"
            onClick={() => {
              setDraftStart('');
              setDraftEnd('');
              setSelectingEnd(false);
              onRangeChange?.({ startDate: '', endDate: '' });
            }}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '4px',
              background: 'none',
              border: 'none',
              color: '#64748B',
              fontSize: '0.8rem',
              fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            <FiX size={13} /> Clear dates
          </button>
        )}
      </div>

      {open && (
        <div
          role="dialog"
          aria-label="Custom Date Range Picker"
          style={{
            position: 'absolute',
            top: 'calc(100% + 6px)',
            left: 0,
            zIndex: 50,
            width: 'min(340px, 92vw)',
            background: '#FFFFFF',
            border: '1px solid #CBD5E1',
            borderRadius: '12px',
            boxShadow: '0 16px 36px -8px rgba(15, 23, 42, 0.22)',
            padding: '1rem',
          }}
        >
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              marginBottom: '0.65rem',
            }}
          >
            <button
              type="button"
              onClick={goPrevMonth}
              aria-label="Previous month"
              style={{
                background: '#F1F5F9',
                border: 'none',
                borderRadius: '6px',
                padding: '5px 7px',
                cursor: 'pointer',
                color: '#1E293B',
              }}
            >
              <FiChevronLeft size={16} />
            </button>
            <span style={{ fontWeight: 700, fontSize: '0.92rem', color: '#0F172A' }}>
              {MONTH_NAMES[viewMonth]} {viewYear}
            </span>
            <button
              type="button"
              onClick={goNextMonth}
              aria-label="Next month"
              style={{
                background: '#F1F5F9',
                border: 'none',
                borderRadius: '6px',
                padding: '5px 7px',
                cursor: 'pointer',
                color: '#1E293B',
              }}
            >
              <FiChevronRight size={16} />
            </button>
          </div>

          <div
            style={{
              fontSize: '0.75rem',
              color: '#0C4E28',
              fontWeight: 600,
              marginBottom: '0.5rem',
              textAlign: 'center',
            }}
          >
            {selectingEnd
              ? `Start: ${draftStart} — now click your End Date`
              : 'Click a Start Date, then click an End Date'}
          </div>

          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(7, 1fr)',
              gap: '3px',
              textAlign: 'center',
              marginBottom: '0.4rem',
            }}
          >
            {WEEKDAYS.map((wd) => (
              <div key={wd} style={{ fontSize: '0.72rem', fontWeight: 700, color: '#64748B', padding: '2px 0' }}>
                {wd}
              </div>
            ))}
            {calendarCells.map((iso, idx) => {
              if (!iso) return <div key={`empty-${idx}`} />;
              const disabled = Boolean(effectiveMin && iso < effectiveMin);
              const isStart = iso === rangeLow;
              const isEnd = iso === rangeHigh;
              const inRange = Boolean(rangeLow && rangeHigh && iso > rangeLow && iso < rangeHigh);
              const dayNum = Number(iso.split('-')[2]);

              return (
                <button
                  key={iso}
                  type="button"
                  disabled={disabled}
                  onClick={() => handleDayClick(iso)}
                  onMouseEnter={() => selectingEnd && setHoverDate(iso)}
                  style={{
                    height: '34px',
                    borderRadius: isStart || isEnd ? '8px' : inRange ? '4px' : '6px',
                    border: 'none',
                    cursor: disabled ? 'not-allowed' : 'pointer',
                    fontSize: '0.82rem',
                    fontWeight: isStart || isEnd ? 800 : 600,
                    background:
                      isStart || isEnd
                        ? '#0C4E28'
                        : inRange
                          ? '#DCFCE7'
                          : 'transparent',
                    color: disabled
                      ? '#CBD5E1'
                      : isStart || isEnd
                        ? '#FFFFFF'
                        : inRange
                          ? '#0C4E28'
                          : '#1E293B',
                  }}
                >
                  {dayNum}
                </button>
              );
            })}
          </div>

          <div
            style={{
              borderTop: '1px solid #E2E8F0',
              paddingTop: '0.6rem',
              marginTop: '0.4rem',
              display: 'flex',
              flexWrap: 'wrap',
              gap: '0.35rem',
              alignItems: 'center',
            }}
          >
            <span style={{ fontSize: '0.72rem', color: '#64748B', fontWeight: 700 }}>Quick:</span>
            {[3, 5, 7, 10, 14].map((d) => (
              <button
                key={d}
                type="button"
                onClick={() => applyPresetDays(d)}
                style={{
                  fontSize: '0.74rem',
                  fontWeight: 700,
                  padding: '3px 8px',
                  borderRadius: '999px',
                  border: '1px solid #CBD5E1',
                  background: '#F8FAFC',
                  color: '#0C4E28',
                  cursor: 'pointer',
                }}
              >
                {d}d
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

export default DateRangePicker;
