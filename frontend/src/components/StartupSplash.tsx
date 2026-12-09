import React, { useState, useEffect } from 'react';
import { AlertCircle, RefreshCw } from 'lucide-react';
import { CampusOSLogo } from './CampusOSLogo';
import { api } from '../api/client';

interface StartupSplashProps {
  isDataReady: boolean;
  onFinished: () => void;
  loadError?: string | null;
  onRetry?: () => void;
}

export const StartupSplash: React.FC<StartupSplashProps> = ({
  isDataReady,
  onFinished,
  loadError,
  onRetry,
}) => {
  const [phase, setPhase] = useState<number>(0);
  const [isClosing, setIsClosing] = useState<boolean>(false);
  const [minTimeElapsed, setMinTimeElapsed] = useState<boolean>(false);

  // Progressive messages during initialization
  const messages = [
    'Preparing workspace...',
    'Organizing semester records...',
    'Aligning academic data...',
    'Ready.',
  ];

  // Diagnostic mount log
  useEffect(() => {
    api.debug.log('STARTUP_SPLASH_MOUNT', 'Startup splash mounted', { isDataReady, loadError });
  }, []);

  // Timing: Cycle messages smoothly every 500ms
  useEffect(() => {
    const timer1 = setTimeout(() => setPhase(1), 500);
    const timer2 = setTimeout(() => setPhase(2), 1100);
    const timer3 = setTimeout(() => {
      setPhase(3);
      setMinTimeElapsed(true);
      api.debug.log('STARTUP_SPLASH_MIN_TIME_ELAPSED', '1.6s minimum splash animation elapsed');
    }, 1600);

    return () => {
      clearTimeout(timer1);
      clearTimeout(timer2);
      clearTimeout(timer3);
    };
  }, []);

  // 1. When min animation time (1.6s) has elapsed AND actual data is ready, trigger fade-out
  useEffect(() => {
    if (minTimeElapsed && isDataReady && !loadError && !isClosing) {
      api.debug.log('STARTUP_SPLASH_BEGIN_FADE_OUT', 'Triggering 350ms fade-out transition', {
        minTimeElapsed,
        isDataReady,
      });
      setIsClosing(true);
    }
  }, [minTimeElapsed, isDataReady, loadError, isClosing]);

  // 2. Separate timer effect: after 350ms CSS fade-out finishes, invoke onFinished
  useEffect(() => {
    if (isClosing) {
      const closeTimer = setTimeout(() => {
        api.debug.log('STARTUP_SPLASH_COMPLETE', 'Invoking onFinished to unmount splash screen');
        onFinished();
      }, 350);
      return () => clearTimeout(closeTimer);
    }
  }, [isClosing, onFinished]);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="CampusOS Startup"
      className={`fixed inset-0 z-50 flex flex-col items-center justify-center bg-app text-txt-primary select-none transition-opacity duration-300 ease-out ${isClosing ? 'opacity-0 pointer-events-none' : 'opacity-100'
        }`}
    >
      <div className="relative z-10 flex flex-col items-center max-w-sm w-full px-6 text-center">
        {/* Brand Logo & Wordmark */}
        <div className="flex items-center space-x-2.5 mb-8">
          <CampusOSLogo className="w-8 h-8 rounded-lg" size={32} />
          <span className="text-base font-medium tracking-tight text-txt-primary">CampusOS</span>
        </div>

        {/* Minimal status indicator */}
        <div className="w-12 h-12 rounded-xl bg-surface border border-border-subtle flex items-center justify-center mb-6">
          <div className="w-4 h-4 border-2 border-border-default border-t-accent rounded-full animate-spin" />
        </div>

        {/* Dynamic Status Text & Progress */}
        {loadError ? (
          <div className="space-y-3 animate-fadeIn">
            <div className="flex items-center justify-center space-x-1.5 text-xs text-semantic-danger font-medium">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{loadError}</span>
            </div>
            {onRetry && (
              <button
                onClick={onRetry}
                className="inline-flex items-center space-x-2 px-3.5 py-1.5 text-xs font-medium text-white bg-accent hover:bg-accent-hover rounded-lg transition-colors"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Retry Connection</span>
              </button>
            )}
          </div>
        ) : (
          <div className="space-y-3 w-48">
            <p className="text-xs font-normal text-txt-muted h-5 transition-opacity duration-200">
              {messages[phase]}
            </p>

            {/* Restrained progress track */}
            <div className="w-full h-1 bg-surface-elevated rounded-full overflow-hidden border border-border-subtle mx-auto">
              <div
                className="h-full bg-accent transition-all duration-500 ease-out"
                style={{ width: `${Math.min(((phase + 1) / messages.length) * 100, 100)}%` }}
              />
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
