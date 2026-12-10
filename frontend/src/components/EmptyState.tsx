import React from 'react';
import { LucideIcon } from 'lucide-react';
import { Button } from './ui/Controls';

interface EmptyStateProps {
  icon?: LucideIcon;
  title: string;
  description?: string;
  actionText?: string;
  onAction?: () => void;
  compact?: boolean;
}

export const EmptyState: React.FC<EmptyStateProps> = ({
  title,
  description,
  actionText,
  onAction,
  compact = false,
}) => {
  return (
    <div
      className={`rounded-[22px] bg-[var(--surface)] border border-[var(--border)] flex flex-col sm:flex-row sm:items-center justify-between gap-4 ${
        compact ? 'p-4' : 'p-6'
      }`}
    >
      <div className="min-w-0">
        <p className="text-[15px] font-semibold text-[var(--ink)]">{title}</p>
        {description && (
          <p className="text-[14px] text-[var(--ink-2)] mt-0.5">{description}</p>
        )}
      </div>
      {actionText && onAction && (
        <Button variant="secondary" size="compact" onClick={onAction} className="shrink-0">
          {actionText}
        </Button>
      )}
    </div>
  );
};
