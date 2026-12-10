import React from 'react';

type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger';

interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: 'default' | 'compact';
}

export const Button: React.FC<ButtonProps> = ({
  variant = 'primary',
  size = 'default',
  className = '',
  children,
  ...rest
}) => {
  const heightCls = size === 'compact' ? 'min-h-[36px] px-3.5 text-[13px]' : 'min-h-[44px] px-5 text-[14px]';
  const variantCls: Record<ButtonVariant, string> = {
    primary:
      'bg-[var(--primary)] text-[var(--primary-ink)] hover:bg-[var(--primary-hover)] font-semibold',
    secondary:
      'bg-[var(--surface)] text-[var(--ink)] border border-[var(--border-strong)] hover:bg-[var(--surface-hover)] font-semibold',
    ghost:
      'bg-transparent text-[var(--ink-2)] hover:text-[var(--ink)] hover:bg-[var(--surface-hover)] font-medium',
    danger:
      'bg-[var(--risk-bg)] text-[var(--risk)] border border-[var(--risk)]/30 hover:opacity-90 font-semibold',
  };

  return (
    <button
      {...rest}
      className={`inline-flex items-center justify-center gap-2 rounded-full transition-[background-color,border-color,color,transform,opacity] duration-[var(--dur-instant)] ease-[var(--ease-out)] active:scale-[0.98] disabled:opacity-45 disabled:cursor-not-allowed disabled:active:scale-100 ${heightCls} ${variantCls[variant]} ${className}`}
    >
      {children}
    </button>
  );
};

export type ChipVariant = 'neutral' | 'primary' | 'saffron' | 'good' | 'warn' | 'risk';

interface ChipProps {
  variant?: ChipVariant;
  dotColor?: string | null;
  children: React.ReactNode;
  className?: string;
}

export const Chip: React.FC<ChipProps> = ({
  variant = 'neutral',
  dotColor,
  children,
  className = '',
}) => {
  const styles: Record<ChipVariant, string> = {
    neutral: 'bg-[var(--surface-soft)] text-[var(--ink-2)]',
    primary: 'bg-[var(--primary-bg)] text-[var(--primary)]',
    saffron: 'bg-[var(--saffron-bg)] text-[var(--saffron-ink)]',
    good: 'bg-[var(--good-bg)] text-[var(--good)]',
    warn: 'bg-[var(--warn-bg)] text-[var(--warn)]',
    risk: 'bg-[var(--risk-bg)] text-[var(--risk)]',
  };

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[13px] font-medium leading-none ${styles[variant]} ${className}`}
    >
      {dotColor && (
        <span
          aria-hidden="true"
          className="w-2 h-2 rounded-full shrink-0"
          style={{ backgroundColor: dotColor }}
        />
      )}
      {children}
    </span>
  );
};

export interface TabOption<T extends string = string> {
  id: T;
  label: string;
}

interface SegmentedTabsProps<T extends string = string> {
  tabs: Array<TabOption<T>>;
  activeId: T;
  onChange: (id: T) => void;
  ariaLabel?: string;
  className?: string;
}

export function SegmentedTabs<T extends string = string>({
  tabs,
  activeId,
  onChange,
  ariaLabel = 'Section tabs',
  className = '',
}: SegmentedTabsProps<T>) {
  const handleKeyDown = (e: React.KeyboardEvent, idx: number) => {
    if (e.key === 'ArrowRight') {
      e.preventDefault();
      onChange(tabs[(idx + 1) % tabs.length].id);
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      onChange(tabs[(idx - 1 + tabs.length) % tabs.length].id);
    }
  };

  return (
    <div
      role="tablist"
      aria-label={ariaLabel}
      className={`inline-flex items-center gap-1 p-1 rounded-full bg-[var(--surface-soft)] border border-[var(--border)] overflow-x-auto max-w-full ${className}`}
    >
      {tabs.map((tab, idx) => {
        const active = tab.id === activeId;
        return (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={active}
            tabIndex={active ? 0 : -1}
            onClick={() => onChange(tab.id)}
            onKeyDown={(e) => handleKeyDown(e, idx)}
            className={`min-h-[38px] px-4 rounded-full text-[14px] font-medium whitespace-nowrap transition-[background-color,color,transform] duration-[var(--dur-micro)] ease-[var(--ease-out)] active:scale-[0.98] ${
              active
                ? 'bg-[var(--primary)] text-[var(--primary-ink)] font-semibold'
                : 'text-[var(--ink-2)] hover:text-[var(--ink)] hover:bg-[var(--surface-hover)]'
            }`}
          >
            {tab.label}
          </button>
        );
      })}
    </div>
  );
}
