import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { Calendar as CalendarIcon, ChevronLeft, ChevronRight } from 'lucide-react';

export interface DatePickerProps {
  value: string; // ISO YYYY-MM-DD or ''
  onChange: (isoDate: string) => void;
  id?: string;
  ariaLabel?: string;
  placeholder?: string;
  required?: boolean;
  disabled?: boolean;
  className?: string;
}

const MONTHS = [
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

export function isoToDisplay(iso: string): string {
  if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return '';
  const [y, m, d] = iso.split('-');
  return `${d}/${m}/${y}`;
}

export function parseDisplayToIso(raw: string): { valid: boolean; iso: string | null; error?: string } {
  const clean = raw.trim();
  if (!clean) return { valid: true, iso: '' };

  const match = clean.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (!match) {
    return { valid: false, iso: null, error: 'Use DD/MM/YYYY format' };
  }

  const day = parseInt(match[1], 10);
  const month = parseInt(match[2], 10);
  const year = parseInt(match[3], 10);

  if (year < 1900 || year > 2100) {
    return { valid: false, iso: null, error: 'Year must be between 1900 and 2100' };
  }
  if (month < 1 || month > 12) {
    return { valid: false, iso: null, error: 'Month must be between 01 and 12' };
  }

  const dt = new Date(year, month - 1, day);
  if (dt.getFullYear() !== year || dt.getMonth() !== month - 1 || dt.getDate() !== day) {
    return { valid: false, iso: null, error: 'Invalid calendar date' };
  }

  const iso = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  return { valid: true, iso };
}

function getTodayIso(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
    d.getDate()
  ).padStart(2, '0')}`;
}

export const DatePicker: React.FC<DatePickerProps> = ({
  value,
  onChange,
  id,
  ariaLabel = 'Date',
  placeholder = 'DD/MM/YYYY',
  required = false,
  disabled = false,
  className = '',
}) => {
  const [text, setText] = useState<string>(() => isoToDisplay(value));
  const [isEditing, setIsEditing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [open, setOpen] = useState(false);

  const [viewDate, setViewDate] = useState<Date>(() => {
    if (value && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
      const [y, m, d] = value.split('-').map(Number);
      return new Date(y, m - 1, d);
    }
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), 1);
  });

  const containerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLDivElement>(null);
  const popupRef = useRef<HTMLDivElement>(null);
  const [popupPos, setPopupPos] = useState<{ top: number; left: number }>({ top: 0, left: 0 });

  const updatePopupPosition = useCallback(() => {
    const trigger = triggerRef.current;
    if (!trigger) return;
    const rect = trigger.getBoundingClientRect();
    const margin = 12;
    const popupWidth = popupRef.current?.offsetWidth || 288;
    const popupHeight = popupRef.current?.offsetHeight || 320;
    const vw = window.innerWidth;
    const vh = window.innerHeight;

    let left = rect.left;
    if (left + popupWidth > vw - margin) {
      left = rect.right - popupWidth;
    }
    left = Math.max(margin, Math.min(left, vw - popupWidth - margin));

    let top = rect.bottom + 8;
    if (top + popupHeight > vh - margin && rect.top - 8 - popupHeight >= margin) {
      top = rect.top - 8 - popupHeight;
    } else {
      top = Math.max(margin, Math.min(top, vh - popupHeight - margin));
    }

    setPopupPos({ top, left });
  }, []);

  useEffect(() => {
    if (!isEditing) {
      setText(isoToDisplay(value));
      setErrorMsg(null);
    }
    if (value && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
      const [y, m] = value.split('-').map(Number);
      setViewDate(new Date(y, m - 1, 1));
    }
  }, [value, isEditing]);

  useEffect(() => {
    if (!open) return;
    updatePopupPosition();
    const raf = window.requestAnimationFrame(updatePopupPosition);
    const onOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        containerRef.current &&
        !containerRef.current.contains(target) &&
        (!popupRef.current || !popupRef.current.contains(target))
      ) {
        setOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setOpen(false);
      }
    };
    window.addEventListener('resize', updatePopupPosition);
    window.addEventListener('scroll', updatePopupPosition, true);
    document.addEventListener('mousedown', onOutside);
    document.addEventListener('keydown', onKey, true);
    return () => {
      window.cancelAnimationFrame(raf);
      window.removeEventListener('resize', updatePopupPosition);
      window.removeEventListener('scroll', updatePopupPosition, true);
      document.removeEventListener('mousedown', onOutside);
      document.removeEventListener('keydown', onKey, true);
    };
  }, [open, updatePopupPosition]);

  const calendarCells = useMemo(() => {
    const year = viewDate.getFullYear();
    const month = viewDate.getMonth();
    const first = new Date(year, month, 1);
    const startPad = (first.getDay() + 6) % 7;
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const cells: Array<{ iso: string; day: number; inMonth: boolean }> = [];

    for (let i = startPad - 1; i >= 0; i--) {
      const dt = new Date(year, month, -i);
      cells.push({
        iso: `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(
          dt.getDate()
        ).padStart(2, '0')}`,
        day: dt.getDate(),
        inMonth: false,
      });
    }
    for (let d = 1; d <= daysInMonth; d++) {
      cells.push({
        iso: `${year}-${String(month + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`,
        day: d,
        inMonth: true,
      });
    }
    while (cells.length % 7 !== 0) {
      const dt = new Date(year, month, daysInMonth + (cells.length - startPad - daysInMonth) + 1);
      cells.push({
        iso: `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(
          dt.getDate()
        ).padStart(2, '0')}`,
        day: dt.getDate(),
        inMonth: false,
      });
    }
    return cells;
  }, [viewDate]);

  const handleTextChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const next = e.target.value;
    setText(next);
    setErrorMsg(null);
    const parsed = parseDisplayToIso(next);
    if (parsed.valid && parsed.iso !== null) {
      onChange(parsed.iso);
    }
  };

  const handleBlur = () => {
    setIsEditing(false);
    const parsed = parseDisplayToIso(text);
    if (!parsed.valid) {
      setErrorMsg(parsed.error || 'Invalid date');
      return;
    }
    if (parsed.iso !== null) {
      onChange(parsed.iso);
      setText(isoToDisplay(parsed.iso));
      setErrorMsg(null);
    }
  };

  const todayIso = getTodayIso();
  const years = useMemo(() => {
    const cur = new Date().getFullYear();
    const list: number[] = [];
    for (let y = cur - 10; y <= cur + 10; y++) list.push(y);
    return list;
  }, []);

  return (
    <div className={`relative ${className}`} ref={containerRef}>
      <div className="relative flex items-center" ref={triggerRef}>
        <input
          id={id}
          type="text"
          inputMode="numeric"
          required={required}
          disabled={disabled}
          value={text}
          placeholder={placeholder}
          aria-label={ariaLabel}
          aria-invalid={Boolean(errorMsg)}
          onFocus={() => setIsEditing(true)}
          onChange={handleTextChange}
          onBlur={handleBlur}
          className={`w-full pl-3.5 pr-10 text-[14px] tabular-nums app-input ${
            errorMsg ? 'border-[var(--risk)]' : ''
          }`}
        />
        <button
          type="button"
          disabled={disabled}
          onClick={() => setOpen((v) => !v)}
          aria-label={`Open calendar for ${ariaLabel}`}
          aria-expanded={open}
          className="absolute right-2 w-7 h-7 rounded-[10px] flex items-center justify-center text-[var(--muted)] hover:text-[var(--ink)] hover:bg-[var(--surface-hover)] transition-colors disabled:opacity-40"
        >
          <CalendarIcon className="w-4 h-4" />
        </button>
      </div>

      {errorMsg && (
        <p className="text-[12px] text-[var(--risk)] mt-1" role="alert">
          {errorMsg}
        </p>
      )}

      {open &&
        !disabled &&
        createPortal(
          <div
            ref={popupRef}
            role="dialog"
            aria-label={`${ariaLabel} calendar`}
            onMouseDown={(e) => e.stopPropagation()}
            onClick={(e) => e.stopPropagation()}
            style={{
              boxShadow: 'var(--shadow-pop)',
              position: 'fixed',
              top: `${popupPos.top}px`,
              left: `${popupPos.left}px`,
              zIndex: 70,
            }}
            className="w-72 max-w-[calc(100vw-24px)] rounded-[18px] bg-[var(--surface)] border border-[var(--border)] p-3.5 animate-modal-in"
          >
          <div className="flex items-center justify-between gap-1.5 mb-3">
            <button
              type="button"
              aria-label="Previous month"
              onClick={() =>
                setViewDate((d) => new Date(d.getFullYear(), d.getMonth() - 1, 1))
              }
              className="w-8 h-8 rounded-full flex items-center justify-center hover:bg-[var(--surface-hover)] text-[var(--ink-2)]"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>

            <div className="flex items-center gap-1.5">
              <select
                aria-label="Select month"
                value={viewDate.getMonth()}
                onChange={(e) =>
                  setViewDate((d) => new Date(d.getFullYear(), parseInt(e.target.value, 10), 1))
                }
                className="px-2 py-1 rounded-[10px] bg-[var(--surface-soft)] border border-[var(--border)] text-[12px] font-semibold text-[var(--ink)]"
              >
                {MONTHS.map((m, idx) => (
                  <option key={m} value={idx}>
                    {m.slice(0, 3)}
                  </option>
                ))}
              </select>
              <select
                aria-label="Select year"
                value={viewDate.getFullYear()}
                onChange={(e) =>
                  setViewDate((d) => new Date(parseInt(e.target.value, 10), d.getMonth(), 1))
                }
                className="px-2 py-1 rounded-[10px] bg-[var(--surface-soft)] border border-[var(--border)] text-[12px] font-semibold text-[var(--ink)] tabular-nums"
              >
                {years.map((y) => (
                  <option key={y} value={y}>
                    {y}
                  </option>
                ))}
              </select>
            </div>

            <button
              type="button"
              aria-label="Next month"
              onClick={() =>
                setViewDate((d) => new Date(d.getFullYear(), d.getMonth() + 1, 1))
              }
              className="w-8 h-8 rounded-full flex items-center justify-center hover:bg-[var(--surface-hover)] text-[var(--ink-2)]"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-7 gap-1 text-center text-[11px] font-semibold text-[var(--muted)] mb-1">
            {['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'].map((d) => (
              <div key={d}>{d}</div>
            ))}
          </div>

          <div className="grid grid-cols-7 gap-1">
            {calendarCells.map((cell) => {
              const isSelected = value === cell.iso;
              const isToday = todayIso === cell.iso;
              return (
                <button
                  key={cell.iso}
                  type="button"
                  onClick={() => {
                    onChange(cell.iso);
                    setText(isoToDisplay(cell.iso));
                    setErrorMsg(null);
                    setOpen(false);
                  }}
                  className={`h-8 rounded-[10px] text-[12px] tabular-nums flex items-center justify-center transition-colors ${
                    isSelected
                      ? 'bg-[var(--primary)] text-[var(--primary-ink)] font-semibold'
                      : isToday
                      ? 'bg-[var(--primary-bg)] text-[var(--primary)] font-semibold'
                      : cell.inMonth
                      ? 'text-[var(--ink)] hover:bg-[var(--surface-hover)]'
                      : 'text-[var(--muted)] opacity-55 hover:bg-[var(--surface-hover)]'
                  }`}
                >
                  {cell.day}
                </button>
              );
            })}
          </div>

          <div className="flex items-center justify-between pt-2.5 mt-2.5 border-t border-[var(--border)]">
            <button
              type="button"
              onClick={() => {
                onChange(todayIso);
                setText(isoToDisplay(todayIso));
                setErrorMsg(null);
                setOpen(false);
              }}
              className="text-[12px] font-semibold text-[var(--primary)] hover:underline"
            >
              Today
            </button>
            {!required && value && (
              <button
                type="button"
                onClick={() => {
                  onChange('');
                  setText('');
                  setErrorMsg(null);
                  setOpen(false);
                }}
                className="text-[12px] text-[var(--muted)] hover:text-[var(--ink)]"
              >
                Clear
              </button>
            )}
          </div>
        </div>,
          document.body
        )}
    </div>
  );
};
