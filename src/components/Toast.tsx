'use client';

import React, { useEffect } from 'react';
import { AlertTriangle, CheckCircle2, Info, X } from 'lucide-react';

export interface ToastMessage {
  id: string;
  type: 'ok' | 'err' | 'warn' | 'info';
  text: string;
}

interface ToastProps {
  toast: ToastMessage | null;
  onDismiss: () => void;
}

export function Toast({ toast, onDismiss }: ToastProps) {
  useEffect(() => {
    if (!toast) return;
    const delay = toast.type === 'err' || toast.type === 'warn' ? 6000 : 4000;
    const timer = setTimeout(() => {
      onDismiss();
    }, delay);
    return () => clearTimeout(timer);
  }, [toast, onDismiss]);

  if (!toast) return null;

  const styles: Record<ToastMessage['type'], { container: string; icon: React.ReactNode }> = {
    ok: {
      container: 'border-emerald-200 bg-emerald-50 text-emerald-900',
      icon: <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />,
    },
    err: {
      container: 'border-rose-200 bg-rose-50 text-rose-900',
      icon: <AlertTriangle className="h-4 w-4 shrink-0 text-rose-600" />,
    },
    warn: {
      container: 'border-amber-200 bg-amber-50 text-amber-900',
      icon: <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600" />,
    },
    info: {
      container: 'border-sky-200 bg-sky-50 text-sky-900',
      icon: <Info className="h-4 w-4 shrink-0 text-sky-600" />,
    },
  };

  const current = styles[toast.type];

  return (
    <div
      className="pointer-events-none fixed inset-x-3 top-16 z-50 flex justify-end sm:inset-x-auto sm:right-6 sm:top-20"
      style={{ paddingTop: 'env(safe-area-inset-top, 0px)' }}
    >
      <div
        role={toast.type === 'err' ? 'alert' : 'status'}
        aria-live={toast.type === 'err' ? 'assertive' : 'polite'}
        className={`pointer-events-auto flex w-full max-w-md items-start gap-2.5 rounded-xl border px-4 py-3 text-sm shadow-lg ${current.container}`}
      >
        <span className="mt-0.5">{current.icon}</span>
        <p className="min-w-0 flex-1 break-words leading-snug">{toast.text}</p>
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Fermer la notification"
          className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md opacity-70 hover:bg-black/5 hover:opacity-100"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}
