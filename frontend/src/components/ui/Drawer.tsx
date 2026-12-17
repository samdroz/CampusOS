import React, { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';

interface DrawerProps {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  size?: 'default' | 'wide';
  children: React.ReactNode;
  footer?: React.ReactNode;
}

export const Drawer: React.FC<DrawerProps> = ({
  isOpen,
  onClose,
  title,
  subtitle,
  size = 'default',
  children,
  footer,
}) => {
  const panelRef = useRef<HTMLDivElement>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const onCloseRef = useRef(onClose);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    if (!isOpen) return;
    previousFocusRef.current = document.activeElement as HTMLElement | null;

    const timer = window.setTimeout(() => {
      if (panelRef.current && panelRef.current.contains(document.activeElement)) {
        return;
      }
      const firstFocusable = panelRef.current?.querySelector<HTMLElement>(
        'input, select, textarea, button:not([data-close-btn="true"])'
      );
      firstFocusable?.focus();
    }, 20);

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onCloseRef.current();
        return;
      }
      if (e.key === 'Tab' && panelRef.current) {
        const focusables = Array.from(
          panelRef.current.querySelectorAll<HTMLElement>(
            'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
          )
        );
        if (focusables.length === 0) return;
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };

    document.addEventListener('keydown', onKeyDown);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('keydown', onKeyDown);
      previousFocusRef.current?.focus?.();
    };
  }, [isOpen]);

  if (!isOpen) return null;

  const widthCls =
    size === 'wide' ? 'w-full sm:w-[760px] lg:w-[880px]' : 'w-full sm:w-[440px]';

  // Page transitions transform the page container. Mount the overlay outside it so fixed positioning uses the viewport.
  return createPortal(
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/40 animate-backdrop-in"
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onClick={onClose}
    >
      <div
        ref={panelRef}
        onClick={(e) => e.stopPropagation()}
        style={{ boxShadow: 'var(--shadow-pop)' }}
        className={`${widthCls} max-w-full h-full bg-[var(--surface)] border-l border-[var(--border)] flex flex-col animate-drawer-in`}
      >
        <div className="px-6 py-5 border-b border-[var(--border)] flex items-start justify-between gap-4 shrink-0">
          <div className="min-w-0">
            <h2 className="font-display text-[20px] font-bold text-[var(--ink)] leading-snug">
              {title}
            </h2>
            {subtitle && (
              <p className="text-[13px] text-[var(--muted)] mt-0.5">{subtitle}</p>
            )}
          </div>
          <button
            type="button"
            data-close-btn="true"
            onClick={onClose}
            aria-label="Close drawer"
            className="w-11 h-11 rounded-full flex items-center justify-center text-[var(--ink-2)] hover:text-[var(--ink)] hover:bg-[var(--surface-hover)] transition-colors shrink-0"
          >
            <X className="w-5 h-5" strokeWidth={1.8} />
          </button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto px-6 py-5 space-y-4">{children}</div>

        {footer && (
          <div className="px-6 py-4 border-t border-[var(--border)] bg-[var(--surface)] flex items-center justify-end gap-3 shrink-0">
            {footer}
          </div>
        )}
      </div>
    </div>,
    document.body
  );
};
