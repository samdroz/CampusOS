import React from 'react';

interface CardProps {
  title?: string;
  headerRight?: React.ReactNode;
  footer?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}

export const Card: React.FC<CardProps> = ({
  title,
  headerRight,
  footer,
  children,
  className = '',
}) => {
  return (
    <section
      className={`bg-[var(--surface)] border border-[var(--border)] rounded-[22px] p-6 ${className}`}
    >
      {(title || headerRight) && (
        <div className="flex items-center justify-between gap-3 mb-4">
          {title && (
            <h3 className="text-[13px] font-semibold uppercase tracking-[0.06em] text-[var(--muted)]">
              {title}
            </h3>
          )}
          {headerRight && <div className="shrink-0">{headerRight}</div>}
        </div>
      )}
      <div>{children}</div>
      {footer && (
        <div className="mt-4 pt-3 border-t border-[var(--border)] text-[13px] text-[var(--ink-2)]">
          {footer}
        </div>
      )}
    </section>
  );
};

interface HeroCardProps {
  eyebrow?: string;
  headline: string;
  supporting?: string;
  rightContent?: React.ReactNode;
  children?: React.ReactNode;
  className?: string;
}

export const HeroCard: React.FC<HeroCardProps> = ({
  eyebrow,
  headline,
  supporting,
  rightContent,
  children,
  className = '',
}) => {
  return (
    <section
      className={`bg-[var(--surface)] border border-[var(--border)] rounded-[22px] p-7 ${className}`}
    >
      <div className="flex flex-col md:flex-row md:items-start justify-between gap-4">
        <div className="min-w-0">
          {eyebrow && (
            <p className="text-[13px] font-semibold uppercase tracking-[0.06em] text-[var(--muted)] mb-1.5">
              {eyebrow}
            </p>
          )}
          <h2 className="font-display text-[24px] font-bold leading-[1.25] text-[var(--ink)]">
            {headline}
          </h2>
          {supporting && (
            <p className="text-[14px] text-[var(--ink-2)] mt-1">{supporting}</p>
          )}
        </div>
        {rightContent && <div className="shrink-0">{rightContent}</div>}
      </div>
      {children && <div className="mt-5">{children}</div>}
    </section>
  );
};

interface StatProps {
  value: string | number;
  label: string;
  className?: string;
}

export const Stat: React.FC<StatProps> = ({ value, label, className = '' }) => {
  return (
    <div className={className}>
      <div className="font-display text-[44px] font-bold leading-none tabular-nums text-[var(--ink)]">
        {value}
      </div>
      <p className="text-[14px] text-[var(--ink-2)] mt-2">{label}</p>
    </div>
  );
};
