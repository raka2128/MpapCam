import React from 'react';
import { PlusSquare, Share, Smartphone, X } from 'lucide-react';

interface InfoModalProps {
  open: boolean;
  mode: 'about' | 'ios';
  onClose: () => void;
  onRequestInstall?: () => void;
  isInstallable?: boolean;
}

export const InfoModal: React.FC<InfoModalProps> = ({
  open,
  mode,
  onClose,
  onRequestInstall,
  isInstallable,
}) => {
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
      <div className="absolute inset-0" onClick={onClose} />
      <div className="relative w-full max-w-sm rounded-3xl border border-white/15 bg-[#11151B] p-5 shadow-2xl">
        <button
          type="button"
          onClick={onClose}
          className="absolute right-3 top-3 flex h-9 w-9 items-center justify-center rounded-xl bg-white/5 text-zinc-300 hover:bg-white/10"
          aria-label="Tutup dialog"
        >
          <X className="h-4 w-4" />
        </button>

        {mode === 'ios' ? (
          <div className="space-y-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-emerald-400/20 text-emerald-300">
              <Smartphone className="h-5 w-5" />
            </div>
            <h3 className="text-base font-bold text-white">Instal MpapCam di iPhone / iPad</h3>
            <p className="text-xs text-zinc-300 leading-relaxed">
              Safari iOS tidak menampilkan tombol instal otomatis. Ikuti langkah berikut:
            </p>
            <div className="space-y-2 rounded-2xl border border-white/10 bg-[#090B0E] p-3 text-xs text-zinc-200">
              <div className="flex items-start gap-2.5">
                <Share className="mt-0.5 h-4 w-4 text-emerald-300 shrink-0" />
                <span>
                  1. Ketuk tombol <strong>Bagikan (Share)</strong> di bilah bawah Safari.
                </span>
              </div>
              <div className="flex items-start gap-2.5">
                <PlusSquare className="mt-0.5 h-4 w-4 text-emerald-300 shrink-0" />
                <span>
                  2. Gulir ke bawah lalu pilih <strong>Tambahkan ke Layar Utama</strong>.
                </span>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="w-full min-h-[44px] rounded-xl bg-emerald-400 text-xs font-bold text-[#052E1E]"
            >
              Mengerti
            </button>
          </div>
        ) : (
          <div className="space-y-3.5">
            <div className="flex items-center gap-3">
              <img
                src="/icon.svg"
                alt="Logo MpapCam"
                className="h-14 w-14 rounded-2xl border border-emerald-400/40"
              />
              <div>
                <h3 className="text-lg font-bold text-white">MpapCam</h3>
                <p className="text-xs font-mono-tabular font-semibold text-emerald-300">
                  Iman (mpap) V.1.0 – Sumedang 2026
                </p>
              </div>
            </div>

            <p className="text-xs text-zinc-300 leading-relaxed">
              Kamera GPS lapangan berdesain dark premium dengan verifikasi EXIF GPS WGS-84 asli,
              dukungan lensa wide 0,5×, orientasi portrait & landscape, mini-map anti-CORS, serta
              pengukuran bidang luas lahan poligon real-time.
            </p>

            <div className="rounded-2xl border border-white/10 bg-[#090B0E] p-3 text-[11px] text-zinc-300 space-y-1">
              <p className="font-semibold text-emerald-300">Kredit Pengembang</p>
              <p className="font-mono-tabular text-white">Iman (mpap) V.1.0 – Sumedang 2026</p>
            </div>

            {isInstallable && onRequestInstall && (
              <button
                type="button"
                onClick={onRequestInstall}
                className="w-full min-h-[42px] rounded-xl bg-emerald-400 text-xs font-bold text-[#052E1E]"
              >
                Instal MpapCam ke Layar Utama
              </button>
            )}

            <button
              type="button"
              onClick={onClose}
              className="w-full min-h-[42px] rounded-xl border border-white/15 bg-white/5 text-xs font-semibold text-white"
            >
              Tutup
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
