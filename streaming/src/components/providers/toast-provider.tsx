'use client';

import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from 'react';
import { cn } from '@/lib/cn';
import { IconAlert, IconCheck, IconClose, IconInfo } from '@/components/ui/icon';

type Tone = 'success' | 'error' | 'info';

interface Toast {
  id: number;
  tone: Tone;
  message: string;
  action?: { label: string; href: string };
}

interface ToastContextValue {
  notify: (message: string, tone?: Tone, action?: Toast['action']) => void;
}

const ToastContext = createContext<ToastContextValue | null>(null);

const TONE_ICON = {
  success: <IconCheck size={16} />,
  error: <IconAlert size={16} />,
  info: <IconInfo size={16} />,
} as const;

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const counter = useRef(0);

  const dismiss = useCallback((id: number) => {
    setToasts((current) => current.filter((toast) => toast.id !== id));
  }, []);

  const notify = useCallback(
    (message: string, tone: Tone = 'success', action?: Toast['action']) => {
      counter.current += 1;
      const id = counter.current;
      setToasts((current) => [...current.slice(-2), { id, tone, message, action }]);
      setTimeout(() => dismiss(id), 4200);
    },
    [dismiss],
  );

  const value = useMemo(() => ({ notify }), [notify]);

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div
        className="pointer-events-none fixed inset-x-0 bottom-4 z-[90] flex flex-col items-center gap-2 px-4 sm:bottom-6"
        role="status"
        aria-live="polite"
      >
        {toasts.map((toast) => (
          <div
            key={toast.id}
            className={cn(
              'pointer-events-auto flex w-full max-w-md items-center gap-2.5 rounded-lg border px-3.5 py-2.5',
              'bg-elevated/95 shadow-pop backdrop-blur-md',
              toast.tone === 'error' ? 'border-danger/40' : 'border-line-strong',
            )}
          >
            <span
              className={cn(
                'shrink-0',
                toast.tone === 'success' && 'text-positive',
                toast.tone === 'error' && 'text-danger',
                toast.tone === 'info' && 'text-accent',
              )}
            >
              {TONE_ICON[toast.tone]}
            </span>
            <p className="min-w-0 flex-1 text-[13px] leading-snug text-fg">{toast.message}</p>
            {toast.action ? (
              <a
                href={toast.action.href}
                className="shrink-0 text-[12.5px] font-semibold text-accent hover:underline"
              >
                {toast.action.label}
              </a>
            ) : null}
            <button
              type="button"
              aria-label="Dismiss"
              onClick={() => dismiss(toast.id)}
              className="shrink-0 text-faint transition-colors hover:text-fg"
            >
              <IconClose size={14} />
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast(): ToastContextValue {
  const context = useContext(ToastContext);
  if (!context) throw new Error('useToast must be used inside <ToastProvider>');
  return context;
}