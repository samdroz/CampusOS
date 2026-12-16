import React, { createContext, useContext, useState, useCallback } from 'react';
import { CheckCircle2, AlertTriangle, XCircle, Info, X } from 'lucide-react';

export type ToastType = 'success' | 'error' | 'warning' | 'info';

export interface ToastAction {
  label: string;
  onClick: () => void;
}

export interface ToastItem {
  id: string;
  type: ToastType;
  title: string;
  message?: string;
  action?: ToastAction;
}

interface ToastContextType {
  showToast: (type: ToastType, title: string, message?: string, action?: ToastAction) => void;
  success: (title: string, message?: string, action?: ToastAction) => void;
  error: (title: string, message?: string) => void;
  warning: (title: string, message?: string) => void;
  info: (title: string, message?: string) => void;
}

const ToastContext = createContext<ToastContextType | undefined>(undefined);

export const ToastProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const removeToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const showToast = useCallback(
    (type: ToastType, title: string, message?: string, action?: ToastAction) => {
      const id = Math.random().toString(36).substring(2, 9);
      setToasts((prev) => [...prev, { id, type, title, message, action }]);
      setTimeout(() => {
        removeToast(id);
      }, 4000);
    },
    [removeToast]
  );

  const success = useCallback(
    (title: string, message?: string, action?: ToastAction) =>
      showToast('success', title, message, action),
    [showToast]
  );
  const error = useCallback((title: string, message?: string) => showToast('error', title, message), [showToast]);
  const warning = useCallback((title: string, message?: string) => showToast('warning', title, message), [showToast]);
  const info = useCallback((title: string, message?: string) => showToast('info', title, message), [showToast]);

  return (
    <ToastContext.Provider value={{ showToast, success, error, warning, info }}>
      {children}
      <div
        role="status"
        aria-live="polite"
        className="fixed bottom-20 lg:bottom-5 left-1/2 -translate-x-1/2 z-50 flex flex-col items-center gap-2 max-w-md w-[calc(100%-2rem)] pointer-events-none"
      >
        {toasts.map((toast) => {
          let icon = <Info className="w-4 h-4 text-[var(--primary)] shrink-0" />;
          let accentDot = 'bg-[var(--primary)]';

          if (toast.type === 'success') {
            icon = <CheckCircle2 className="w-4 h-4 text-[var(--good)] shrink-0" />;
            accentDot = 'bg-[var(--good)]';
          } else if (toast.type === 'error') {
            icon = <XCircle className="w-4 h-4 text-[var(--risk)] shrink-0" />;
            accentDot = 'bg-[var(--risk)]';
          } else if (toast.type === 'warning') {
            icon = <AlertTriangle className="w-4 h-4 text-[var(--warn)] shrink-0" />;
            accentDot = 'bg-[var(--warn)]';
          }

          return (
            <div
              key={toast.id}
              style={{ boxShadow: 'var(--shadow-pop)' }}
              className="pointer-events-auto w-full flex items-center gap-3 px-4 py-3 rounded-[16px] border border-[var(--border)] bg-[var(--surface)] text-[var(--ink)] campus-toast-enter"
            >
              <span className={`w-1.5 h-6 rounded-full shrink-0 ${accentDot}`} aria-hidden="true" />
              <div>{icon}</div>
              <div className="flex-1 min-w-0">
                <p className="text-[13px] font-semibold text-[var(--ink)] leading-snug">{toast.title}</p>
                {toast.message && (
                  <p className="text-[12px] text-[var(--muted)] mt-0.5 leading-snug">{toast.message}</p>
                )}
              </div>
              {toast.action && (
                <button
                  type="button"
                  onClick={() => {
                    toast.action?.onClick();
                    removeToast(toast.id);
                  }}
                  className="px-3 py-1 rounded-full text-[12px] font-semibold bg-[var(--primary-tint)] text-[var(--primary)] hover:opacity-90 transition-opacity shrink-0"
                >
                  {toast.action.label}
                </button>
              )}
              <button
                type="button"
                onClick={() => removeToast(toast.id)}
                className="text-[var(--muted)] hover:text-[var(--ink)] transition-colors p-1 rounded-full"
                aria-label="Close notification"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
};

export const useToast = () => {
  const context = useContext(ToastContext);
  if (!context) {
    throw new Error('useToast must be used within a ToastProvider');
  }
  return context;
};
