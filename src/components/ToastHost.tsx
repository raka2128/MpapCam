import React from 'react';
import { AlertCircle, CheckCircle2, Info, TriangleAlert, X } from 'lucide-react';
import type { ToastItem } from '../types';

interface ToastHostProps {
  toasts: ToastItem[];
  onDismiss: (id: string) => void;
}

export const ToastHost: React.FC<ToastHostProps> = ({ toasts, onDismiss }) => {
  if (toasts.length === 0) return null;

  return (
    <div className="pointer-events-none fixed inset-x-3 top-16 z-[80] flex flex-col items-center gap-2">
      {toasts.map((t) => {
        const icon =
          t.type === 'success' ? (
            <CheckCircle2 className="h-4 w-4 text-emerald-300 shrink-0" />
          ) : t.type === 'error' ? (
            <AlertCircle className="h-4 w-4 text-red-400 shrink-0" />
          ) : t.type === 'warning' ? (
            <TriangleAlert className="h-4 w-4 text-yellow-300 shrink-0" />
          ) : (
            <Info className="h-4 w-4 text-emerald-300 shrink-0" />
          );

        const borderClass =
          t.type === 'success'
            ? 'border-emerald-400/40'
            : t.type === 'error'
            ? 'border-red-400/45'
            : t.type === 'warning'
            ? 'border-yellow-400/40'
            : 'border-white/15';

        return (
          <div
            key={t.id}
            className={`animate-toast-in pointer-events-auto flex w-full max-w-sm items-start gap-2.5 rounded-2xl border ${borderClass} bg-[#11151B]/95 px-3.5 py-2.5 shadow-2xl backdrop-blur-md`}
          >
            <div className="mt-0.5">{icon}</div>
            <div className="min-w-0 flex-1">
              <p className="text-[12.5px] font-semibold text-[#F4F7F6] leading-tight">
                {t.title}
              </p>
              {t.message && (
                <p className="mt-0.5 text-[11px] text-zinc-300 leading-snug">{t.message}</p>
              )}
            </div>
            <button
              type="button"
              onClick={() => onDismiss(t.id)}
              className="flex h-7 w-7 items-center justify-center rounded-lg text-zinc-400 hover:bg-white/10 hover:text-white"
              aria-label="Tutup notifikasi"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        );
      })}
    </div>
  );
};
