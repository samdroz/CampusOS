import React from 'react';
import { LucideIcon } from 'lucide-react';

interface EmptyStateProps {
  icon: LucideIcon;
  title: string;
  description: string;
  actionText?: string;
  onAction?: () => void;
  compact?: boolean;
}

export const EmptyState: React.FC<EmptyStateProps> = ({
  icon: Icon,
  title,
  description,
  actionText,
  onAction,
  compact = false,
}) => {
  return (
    <div
      className={`flex flex-col items-center justify-center text-center border border-dashed border-border-default rounded-xl bg-surface ${
        compact ? 'py-4 px-3' : 'py-6 px-4'
      }`}
    >
      <div className="p-2 rounded-lg bg-surface-elevated text-txt-secondary mb-2 border border-border-subtle">
        <Icon className="w-4 h-4" />
      </div>
      <h3 className="text-[13px] font-medium text-txt-primary">{title}</h3>
      <p className="mt-0.5 text-xs text-txt-secondary max-w-sm leading-relaxed">{description}</p>
      {actionText && onAction && (
        <button
          type="button"
          onClick={onAction}
          className="mt-3 inline-flex items-center px-3 py-1.5 text-xs font-medium text-white bg-accent hover:bg-accent-hover rounded-lg transition-colors"
        >
          {actionText}
        </button>
      )}
    </div>
  );
};
