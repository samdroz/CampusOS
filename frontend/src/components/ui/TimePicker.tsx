import React, { useState, useEffect } from 'react';

export interface TimePickerProps {
  value: string; // 24-hour HH:MM or ''
  onChange: (hhmm: string) => void;
  id?: string;
  ariaLabel?: string;
  use24Hour?: boolean;
  required?: boolean;
  disabled?: boolean;
  className?: string;
}

export function split24HourToParts(
  hhmm: string,
  use24Hour: boolean
): { hour: string; minute: string; period: 'AM' | 'PM' } {
  if (!hhmm || !/^\d{2}:\d{2}$/.test(hhmm)) {
    return { hour: '', minute: '', period: 'AM' };
  }
  const [h24, m] = hhmm.split(':').map((n) => parseInt(n, 10));
  if (use24Hour) {
    return {
      hour: String(h24).padStart(2, '0'),
      minute: String(m).padStart(2, '0'),
      period: h24 >= 12 ? 'PM' : 'AM',
    };
  }
  const period: 'AM' | 'PM' = h24 >= 12 ? 'PM' : 'AM';
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return {
    hour: String(h12).padStart(2, '0'),
    minute: String(m).padStart(2, '0'),
    period,
  };
}

export function partsTo24Hour(
  hourStr: string,
  minuteStr: string,
  period: 'AM' | 'PM',
  use24Hour: boolean
): { valid: boolean; hhmm: string | null; error?: string } {
  const hTrim = hourStr.trim();
  const mTrim = minuteStr.trim();
  if (!hTrim && !mTrim) return { valid: true, hhmm: '' };
  if (!/^\d{1,2}$/.test(hTrim) || !/^\d{1,2}$/.test(mTrim)) {
    return { valid: false, hhmm: null, error: 'Enter valid hour and minute' };
  }

  const h = parseInt(hTrim, 10);
  const m = parseInt(mTrim, 10);
  if (m < 0 || m > 59) {
    return { valid: false, hhmm: null, error: 'Minute must be 00–59' };
  }

  if (use24Hour) {
    if (h < 0 || h > 23) {
      return { valid: false, hhmm: null, error: 'Hour must be 00–23' };
    }
    return {
      valid: true,
      hhmm: `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`,
    };
  }

  if (h < 1 || h > 12) {
    return { valid: false, hhmm: null, error: 'Hour must be 01–12' };
  }
  let h24 = h % 12;
  if (period === 'PM') h24 += 12;
  return {
    valid: true,
    hhmm: `${String(h24).padStart(2, '0')}:${String(m).padStart(2, '0')}`,
  };
}

export const TimePicker: React.FC<TimePickerProps> = ({
  value,
  onChange,
  id,
  ariaLabel = 'Time',
  use24Hour = false,
  required = false,
  disabled = false,
  className = '',
}) => {
  const initial = split24HourToParts(value, use24Hour);
  const [hourText, setHourText] = useState<string>(initial.hour);
  const [minuteText, setMinuteText] = useState<string>(initial.minute);
  const [period, setPeriod] = useState<'AM' | 'PM'>(initial.period);
  const [isEditing, setIsEditing] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (isEditing) return;
    const next = split24HourToParts(value, use24Hour);
    setHourText(next.hour);
    setMinuteText(next.minute);
    setPeriod(next.period);
    setErrorMsg(null);
  }, [value, use24Hour, isEditing]);

  const tryCommit = (hStr: string, mStr: string, p: 'AM' | 'PM', normalizeOnBlur: boolean) => {
    if (!hStr.trim() && !mStr.trim()) {
      setErrorMsg(null);
      onChange('');
      return;
    }
    const res = partsTo24Hour(hStr, mStr, p, use24Hour);
    if (!res.valid) {
      if (normalizeOnBlur) {
        setErrorMsg(res.error || 'Invalid time');
      }
      return;
    }
    setErrorMsg(null);
    if (res.hhmm !== null) {
      onChange(res.hhmm);
      if (normalizeOnBlur) {
        const norm = split24HourToParts(res.hhmm, use24Hour);
        setHourText(norm.hour);
        setMinuteText(norm.minute);
        setPeriod(norm.period);
      }
    }
  };

  return (
    <div className={className}>
      <div
        className={`inline-flex items-center gap-1 rounded-[14px] border bg-[var(--surface)] px-2.5 min-h-[44px] w-full ${
          errorMsg ? 'border-[var(--risk)]' : 'border-[var(--border)] focus-within:border-[var(--primary)]'
        }`}
      >
        <input
          id={id}
          type="text"
          inputMode="numeric"
          maxLength={2}
          required={required}
          disabled={disabled}
          value={hourText}
          placeholder={use24Hour ? 'HH' : '12'}
          aria-label={`${ariaLabel} hour`}
          onFocus={() => setIsEditing(true)}
          onChange={(e) => {
            const digits = e.target.value.replace(/\D/g, '').slice(0, 2);
            setHourText(digits);
            setErrorMsg(null);
            // Allow temporarily incomplete values without stealing focus or committing premature errors
            if (digits && minuteText) {
              tryCommit(digits, minuteText, period, false);
            }
          }}
          onBlur={() => {
            setIsEditing(false);
            tryCommit(hourText, minuteText || (hourText ? '00' : ''), period, true);
          }}
          className="w-8 bg-transparent text-center text-[14px] tabular-nums text-[var(--ink)] focus:outline-none disabled:opacity-50"
        />
        <span className="text-[var(--muted)] font-semibold select-none">:</span>
        <input
          type="text"
          inputMode="numeric"
          maxLength={2}
          required={required}
          disabled={disabled}
          value={minuteText}
          placeholder="MM"
          aria-label={`${ariaLabel} minute`}
          onFocus={() => setIsEditing(true)}
          onChange={(e) => {
            const digits = e.target.value.replace(/\D/g, '').slice(0, 2);
            setMinuteText(digits);
            setErrorMsg(null);
            if (hourText && digits) {
              tryCommit(hourText, digits, period, false);
            }
          }}
          onBlur={() => {
            setIsEditing(false);
            tryCommit(hourText, minuteText, period, true);
          }}
          className="w-8 bg-transparent text-center text-[14px] tabular-nums text-[var(--ink)] focus:outline-none disabled:opacity-50"
        />

        {!use24Hour && (
          <div className="ml-auto inline-flex rounded-full bg-[var(--surface-soft)] p-0.5 border border-[var(--border)]">
            {(['AM', 'PM'] as const).map((p) => (
              <button
                key={p}
                type="button"
                disabled={disabled}
                aria-label={`${ariaLabel} ${p}`}
                aria-pressed={period === p}
                onClick={() => {
                  setPeriod(p);
                  if (hourText && (minuteText || hourText)) {
                    tryCommit(hourText, minuteText || '00', p, false);
                  }
                }}
                className={`px-2 py-0.5 rounded-full text-[11px] font-semibold transition-colors ${
                  period === p
                    ? 'bg-[var(--primary)] text-[var(--primary-ink)]'
                    : 'text-[var(--muted)] hover:text-[var(--ink)]'
                }`}
              >
                {p}
              </button>
            ))}
          </div>
        )}
      </div>

      {errorMsg && (
        <p className="text-[12px] text-[var(--risk)] mt-1" role="alert">
          {errorMsg}
        </p>
      )}
    </div>
  );
};
