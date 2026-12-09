import React from 'react';
import { RefreshCw, AlertCircle } from 'lucide-react';

export type ModuleType =
  | 'dashboard'
  | 'subjects'
  | 'timetable'
  | 'assignments'
  | 'exams'
  | 'attendance'
  | 'notes'
  | 'semesters'
  | 'regulations'
  | 'performance'
  | 'internal-marks'
  | 'settings';

interface AcademicLoaderProps {
  module: ModuleType;
  message?: string;
  error?: string | null;
  onRetry?: () => void;
  size?: 'sm' | 'md' | 'lg' | 'fullscreen';
  className?: string;
}

const defaultMessages: Record<ModuleType, string> = {
  dashboard: 'Loading workspace...',
  subjects: 'Loading courses and credits...',
  timetable: 'Loading schedule...',
  assignments: 'Loading assignments...',
  exams: 'Loading examination calendar...',
  attendance: 'Calculating attendance...',
  notes: 'Loading notes...',
  semesters: 'Loading academic semesters...',
  regulations: 'Loading academic rules...',
  performance: 'Loading academic performance...',
  'internal-marks': 'Loading internal assessments...',
  settings: 'Loading settings...',
};

export const AcademicLoader: React.FC<AcademicLoaderProps> = ({
  module,
  message,
  error,
  onRetry,
  size = 'md',
  className = '',
}) => {
  const displayMessage = message || defaultMessages[module] || 'Loading...';

  // Error state
  if (error) {
    return (
      <div className={`flex flex-col items-center justify-center p-6 text-center rounded-xl bg-surface border border-border-subtle ${className}`}>
        <div className="w-10 h-10 rounded-lg bg-semantic-danger-subtle text-semantic-danger border border-semantic-danger/20 flex items-center justify-center mb-3">
          <AlertCircle className="w-5 h-5" />
        </div>
        <h4 className="text-sm font-medium text-txt-primary mb-1">Unable to load {module} data</h4>
        <p className="text-xs text-txt-secondary max-w-sm mb-4 leading-relaxed">{error}</p>
        {onRetry && (
          <button
            onClick={onRetry}
            className="inline-flex items-center space-x-1.5 px-3 py-1.5 text-xs font-medium text-white bg-accent hover:bg-accent-hover rounded-lg transition-colors"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Retry Connection</span>
          </button>
        )}
      </div>
    );
  }

  const containerSizes = {
    sm: 'p-4 min-h-[120px]',
    md: 'p-6 min-h-[200px]',
    lg: 'p-8 min-h-[300px]',
    fullscreen: 'fixed inset-0 z-50 bg-app/95 flex items-center justify-center',
  }[size];

  return (
    <div
      role="status"
      aria-live="polite"
      aria-label={displayMessage}
      className={`flex flex-col items-center justify-center text-center select-none ${containerSizes} ${className}`}
    >
      <div className="relative mb-3 flex items-center justify-center" aria-hidden="true">
        <ContextualModuleAnimation module={module} />
      </div>

      <p className="text-xs font-normal text-txt-muted flex items-center space-x-2">
        <span className="inline-block w-1.5 h-1.5 rounded-full bg-accent" />
        <span>{displayMessage}</span>
      </p>
      {size !== 'sm' && (
        <div className="mt-4 w-48 space-y-2" aria-hidden="true">
          <div className="h-2 rounded-full app-skeleton" />
          <div className="h-2 w-36 mx-auto rounded-full app-skeleton" />
        </div>
      )}
    </div>
  );
};

/* -------------------------------------------------------------------------
 * Restrained academic indicator: clean geometric lines without looping noise
 * ------------------------------------------------------------------------- */
export const ContextualModuleAnimation: React.FC<{ module: ModuleType }> = () => {
  return (
    <div className="w-8 h-8 rounded-lg bg-surface-elevated border border-border-subtle flex items-center justify-center">
      <div className="w-3.5 h-3.5 border-2 border-border-default border-t-accent rounded-full animate-spin" />
    </div>
  );
};
