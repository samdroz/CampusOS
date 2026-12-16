import React from 'react';
import { Check } from 'lucide-react';
import { Chip, ChipVariant } from './Controls';

export type SlotVariant = 'done' | 'break' | 'now' | 'next' | 'upcoming';

interface PeriodSlotProps {
  variant: SlotVariant;
  timeLabel: string;
  title: string;
  subtitle?: string;
  unmarked?: boolean;
  onMarkPresent?: () => void;
  onMarkAbsent?: () => void;
  onClick?: () => void;
}

export const PeriodSlot: React.FC<PeriodSlotProps> = ({
  variant,
  timeLabel,
  title,
  subtitle,
  unmarked = false,
  onMarkPresent,
  onMarkAbsent,
  onClick,
}) => {
  const flexCls =
    variant === 'break'
      ? 'flex-[0.6] min-w-[100px]'
      : variant === 'now'
      ? 'flex-[1.5] min-w-[180px]'
      : 'flex-1 min-w-[140px]';

  const surfaceCls =
    variant === 'now'
      ? 'bg-[var(--primary)] text-[var(--primary-ink)] border border-[var(--primary)]'
      : variant === 'next'
      ? 'bg-[var(--saffron-bg)] text-[var(--saffron-ink)] border border-[var(--saffron)]/40'
      : variant === 'break'
      ? 'bg-[var(--surface)] text-[var(--muted)] border border-dashed border-[var(--border-strong)]'
      : 'bg-[var(--surface-soft)] text-[var(--ink)] border border-[var(--border)]';

  const mutedCls =
    variant === 'now'
      ? 'text-[var(--primary-ink)]/80'
      : variant === 'next'
      ? 'text-[var(--saffron-ink)]/80'
      : 'text-[var(--muted)]';

  return (
    <div
      className={`group relative rounded-[14px] p-3 min-h-[92px] flex flex-col justify-between transition-colors duration-150 ${flexCls} ${surfaceCls}`}
    >
      <div className="flex items-center justify-between gap-2">
        <span className={`text-[12px] font-medium tabular-nums ${mutedCls}`}>{timeLabel}</span>
        {variant === 'now' && (
          <span className="px-2 py-0.5 rounded-full text-[12px] font-semibold bg-[var(--surface)]/20 text-[var(--primary-ink)]">
            Now
          </span>
        )}
        {variant === 'next' && (
          <span className="px-2 py-0.5 rounded-full text-[12px] font-semibold bg-[var(--saffron)]/25 text-[var(--saffron-ink)]">
            Next
          </span>
        )}
        {unmarked && variant === 'done' && (
          <span
            className="inline-flex items-center gap-1 text-[12px] font-medium text-[var(--warn)]"
            title="Attendance not marked yet"
          >
            <span className="w-2 h-2 rounded-full bg-[var(--saffron)]" aria-hidden="true" />
            <span>Mark</span>
          </span>
        )}
      </div>

      <div className="mt-1.5">
        {onClick ? (
          <button
            type="button"
            onClick={onClick}
            className="text-left font-semibold text-[14px] leading-snug hover:underline focus:outline-none"
          >
            {title}
          </button>
        ) : (
          <div className="font-semibold text-[14px] leading-snug">{title}</div>
        )}
        {subtitle && <div className={`text-[12px] mt-0.5 ${mutedCls}`}>{subtitle}</div>}
      </div>

      {variant === 'done' && (onMarkPresent || onMarkAbsent) && (
        <div className="mt-2 flex items-center gap-1.5 opacity-100 sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100 transition-opacity">
          {onMarkPresent && (
            <button
              type="button"
              onClick={onMarkPresent}
              className="px-2.5 py-1 rounded-full text-[12px] font-semibold bg-[var(--good-bg)] text-[var(--good)] hover:opacity-90"
            >
              Present
            </button>
          )}
          {onMarkAbsent && (
            <button
              type="button"
              onClick={onMarkAbsent}
              className="px-2.5 py-1 rounded-full text-[12px] font-semibold bg-[var(--risk-bg)] text-[var(--risk)] hover:opacity-90"
            >
              Absent
            </button>
          )}
        </div>
      )}
    </div>
  );
};

interface MeterBarProps {
  value: number;
  target?: number;
  status?: 'good' | 'warn' | 'risk';
  caption?: string;
}

export const MeterBar: React.FC<MeterBarProps> = ({
  value,
  target = 75,
  status = 'good',
  caption,
}) => {
  const clamped = Math.max(0, Math.min(100, value));
  const fillVar =
    status === 'risk'
      ? 'var(--risk)'
      : status === 'warn'
      ? 'var(--warn)'
      : 'var(--good)';

  return (
    <div className="space-y-2">
      <div
        className="relative w-full h-3 rounded-full bg-[var(--surface-soft)] overflow-visible"
        role="progressbar"
        aria-valuenow={Math.round(clamped)}
        aria-valuemin={0}
        aria-valuemax={100}
      >
        <div
          className="h-full rounded-full transition-all duration-[var(--dur-progress)] ease-[var(--ease-out)]"
          style={{ width: `${clamped}%`, backgroundColor: fillVar }}
        />
        {target > 0 && target < 100 && (
          <div
            aria-hidden="true"
            title={`Target ${target}%`}
            className="absolute -top-1 -bottom-1 w-[2px] bg-[var(--ink)] rounded-full"
            style={{ left: `${target}%` }}
          />
        )}
      </div>
      {caption && <p className="text-[13px] text-[var(--ink-2)]">{caption}</p>}
    </div>
  );
};

export interface MilestoneItem {
  id: string | number;
  title: string;
  dateLabel?: string | null;
  status: 'done' | 'current' | 'upcoming';
  onToggle?: () => void;
}

export const MilestoneList: React.FC<{ items: MilestoneItem[] }> = ({ items }) => {
  return (
    <ul className="space-y-3">
      {items.map((item) => {
        const dotCls =
          item.status === 'done'
            ? 'bg-[var(--good)] border-[var(--good)] text-white'
            : item.status === 'current'
            ? 'bg-[var(--primary)] border-[var(--primary)] ring-4 ring-[var(--primary-tint)]'
            : 'bg-transparent border-[var(--border-strong)]';

        return (
          <li key={item.id} className="flex items-center justify-between gap-3 min-h-[32px]">
            <div className="flex items-center gap-3 min-w-0">
              {item.onToggle ? (
                <button
                  type="button"
                  onClick={item.onToggle}
                  aria-label={`Toggle ${item.title}`}
                  className={`w-5 h-5 rounded-full border-2 flex items-center justify-center shrink-0 transition-colors ${dotCls}`}
                >
                  {item.status === 'done' && <Check className="w-3 h-3" strokeWidth={2.5} />}
                </button>
              ) : (
                <span
                  aria-hidden="true"
                  className={`w-4 h-4 rounded-full border-2 flex items-center justify-center shrink-0 ${dotCls}`}
                >
                  {item.status === 'done' && <Check className="w-2.5 h-2.5" strokeWidth={2.5} />}
                </span>
              )}
              <span
                className={`text-[14px] truncate ${
                  item.status === 'done'
                    ? 'text-[var(--muted)] line-through'
                    : 'text-[var(--ink)] font-medium'
                }`}
              >
                {item.title}
              </span>
            </div>
            <span className="text-[12px] text-[var(--muted)] shrink-0 tabular-nums">
              {item.dateLabel || 'Add date'}
            </span>
          </li>
        );
      })}
    </ul>
  );
};

interface NoticeCardProps {
  title: string;
  body?: string;
  source?: string;
  color?: 'yellow' | 'blue' | 'green' | null;
  pinned?: boolean;
  onClick?: () => void;
}

export const NoticeCard: React.FC<NoticeCardProps> = ({
  title,
  body,
  source,
  color = 'yellow',
  pinned = false,
  onClick,
}) => {
  const bgVar =
    color === 'blue'
      ? 'var(--note-blue)'
      : color === 'green'
      ? 'var(--note-green)'
      : 'var(--note-yellow)';

  const Tag = onClick ? 'button' : 'div';

  return (
    <Tag
      {...(onClick ? { type: 'button' as const, onClick } : {})}
      style={{ backgroundColor: bgVar }}
      className={`w-full text-left rounded-[18px] p-5 border border-[var(--border)] transition-colors duration-150 ${
        onClick ? 'hover:border-[var(--border-strong)] cursor-pointer' : ''
      }`}
    >
      <div className="flex items-center justify-between gap-2 mb-2">
        {pinned ? (
          <span
            aria-label="Pinned notice"
            className="w-2.5 h-2.5 rounded-full bg-[var(--pin)] inline-block"
          />
        ) : (
          <span className="w-2 h-2 rounded-full bg-[var(--border-strong)] inline-block" />
        )}
        {source && (
          <span className="text-[12px] font-medium text-[var(--ink-2)] truncate">{source}</span>
        )}
      </div>
      <h4 className="font-semibold text-[15px] text-[var(--ink)] line-clamp-2">{title}</h4>
      {body && (
        <p className="text-[13px] text-[var(--ink-2)] mt-1.5 line-clamp-3 leading-relaxed">
          {body}
        </p>
      )}
    </Tag>
  );
};

interface ListRowProps {
  checked?: boolean;
  onToggle?: () => void;
  title: string;
  subjectLabel?: string | null;
  subjectColor?: string | null;
  rightText?: string | null;
  rightVariant?: ChipVariant;
  onClick?: () => void;
}

export const ListRow: React.FC<ListRowProps> = ({
  checked,
  onToggle,
  title,
  subjectLabel,
  subjectColor,
  rightText,
  rightVariant = 'neutral',
  onClick,
}) => {
  return (
    <div className="min-h-[44px] rounded-[14px] px-3 py-2 flex items-center justify-between gap-3 bg-[var(--surface-soft)] hover:bg-[var(--surface-hover)] transition-colors duration-150">
      <div className="flex items-center gap-2.5 min-w-0 flex-1">
        {onToggle && (
          <button
            type="button"
            onClick={onToggle}
            aria-label={checked ? `Mark ${title} open` : `Mark ${title} done`}
            className={`w-5 h-5 rounded-full border-2 flex items-center justify-center shrink-0 transition-colors ${
              checked
                ? 'bg-[var(--good)] border-[var(--good)] text-white'
                : 'border-[var(--border-strong)] bg-[var(--surface)] hover:border-[var(--primary)]'
            }`}
          >
            {checked && <Check className="w-3 h-3" strokeWidth={2.5} />}
          </button>
        )}
        {onClick ? (
          <button
            type="button"
            onClick={onClick}
            className={`text-left text-[14px] font-medium truncate min-w-[80px] hover:underline ${
              checked ? 'line-through text-[var(--muted)]' : 'text-[var(--ink)]'
            }`}
          >
            {title}
          </button>
        ) : (
          <span
            className={`text-[14px] font-medium truncate min-w-[80px] ${
              checked ? 'line-through text-[var(--muted)]' : 'text-[var(--ink)]'
            }`}
          >
            {title}
          </span>
        )}
        {subjectLabel && (
          <Chip variant="neutral" dotColor={subjectColor} className="hidden sm:inline-flex min-w-0 max-w-[110px] overflow-hidden">
            <span className="truncate">{subjectLabel}</span>
          </Chip>
        )}
      </div>

      {rightText && (
        <Chip variant={rightVariant} className="shrink-0">
          {rightText}
        </Chip>
      )}
    </div>
  );
};

interface EmptyNoticeProps {
  message: string;
  actionLabel?: string;
  onAction?: () => void;
}

export const EmptyNotice: React.FC<EmptyNoticeProps> = ({
  message,
  actionLabel,
  onAction,
}) => {
  return (
    <div className="py-3 flex flex-wrap items-center justify-between gap-3">
      <p className="text-[14px] text-[var(--ink-2)]">{message}</p>
      {actionLabel && onAction && (
        <button
          type="button"
          onClick={onAction}
          className="min-h-[36px] px-4 rounded-full text-[13px] font-semibold bg-[var(--surface-soft)] text-[var(--ink)] border border-[var(--border-strong)] hover:bg-[var(--surface-hover)] transition-colors"
        >
          {actionLabel}
        </button>
      )}
    </div>
  );
};

export const SkeletonBlock: React.FC<{ className?: string }> = ({ className = 'h-24 w-full' }) => (
  <div className={`app-skeleton rounded-[14px] ${className}`} aria-hidden="true" />
);
