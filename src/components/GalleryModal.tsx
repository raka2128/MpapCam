import React from 'react';
import {
  CheckCircle2,
  Download,
  Image as ImageIcon,
  Share2,
  ShieldAlert,
  Trash2,
  X,
} from 'lucide-react';
import type { GalleryPhoto } from '../types';
import { formatFileSize } from '../utils/geo';

interface GalleryModalProps {
  open: boolean;
  onClose: () => void;
  photos: GalleryPhoto[];
  onPreview: (photo: GalleryPhoto) => void;
  onDownload: (photo: GalleryPhoto) => void;
  onShare: (photo: GalleryPhoto) => void;
  onDelete: (id: string) => void;
}

export const GalleryModal: React.FC<GalleryModalProps> = ({
  open,
  onClose,
  photos,
  onPreview,
  onDownload,
  onShare,
  onDelete,
}) => {
  const [confirmId, setConfirmId] = React.useState<string | null>(null);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-[#090B0E] text-[#F4F7F6]">
      <div className="pt-safe flex items-center justify-between border-b border-white/10 bg-[#11151B] px-4 pb-3">
        <div>
          <h2 className="text-base font-bold text-white">Galeri Sesi</h2>
          <p className="text-[11px] font-mono-tabular text-zinc-400">
            {photos.length} foto diambil pada sesi ini
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="flex h-10 w-10 items-center justify-center rounded-xl border border-white/10 bg-white/5 text-zinc-200"
          aria-label="Tutup galeri"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      <div className="pb-safe flex-1 overflow-y-auto p-3">
        {photos.length === 0 ? (
          <div className="flex h-72 flex-col items-center justify-center rounded-2xl border border-white/10 bg-[#11151B] p-6 text-center">
            <ImageIcon className="h-9 w-9 text-emerald-400/70 mb-2" />
            <p className="text-sm font-semibold text-white">Belum ada foto di sesi ini</p>
            <p className="mt-1 text-xs text-zinc-400 max-w-xs">
              Ambil foto lapangan dari kamera untuk melihat thumbnail, ukuran, dan hasil verifikasi
              EXIF GPS asli.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
            {photos.map((photo) => (
              <div
                key={photo.id}
                className="overflow-hidden rounded-2xl border border-white/10 bg-[#11151B]"
              >
                <div className="flex gap-3 p-2.5">
                  <button
                    type="button"
                    onClick={() => onPreview(photo)}
                    className="h-24 w-24 shrink-0 overflow-hidden rounded-xl border border-white/10 bg-black"
                  >
                    <img
                      src={photo.thumbnailUrl}
                      alt={photo.fileName}
                      className="h-full w-full object-cover"
                    />
                  </button>
                  <div className="min-w-0 flex-1 flex flex-col justify-between">
                    <div>
                      <p className="text-xs font-bold text-white truncate">{photo.fileName}</p>
                      <p className="mt-0.5 text-[10.5px] font-mono-tabular text-zinc-400">
                        {photo.width}×{photo.height} · {formatFileSize(photo.fileSize)}
                      </p>
                      <div className="mt-1 flex items-center gap-1 text-[10.5px] font-semibold">
                        {photo.exif.verified ? (
                          <>
                            <CheckCircle2 className="h-3.5 w-3.5 text-emerald-300 shrink-0" />
                            <span className="text-emerald-300">EXIF GPS Valid</span>
                          </>
                        ) : (
                          <>
                            <ShieldAlert className="h-3.5 w-3.5 text-yellow-300 shrink-0" />
                            <span className="text-yellow-300">Tanpa GPS</span>
                          </>
                        )}
                      </div>
                    </div>

                    <div className="mt-2 flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => onDownload(photo)}
                        className="flex h-8 flex-1 items-center justify-center gap-1 rounded-lg bg-emerald-400 text-[11px] font-bold text-[#052E1E]"
                      >
                        <Download className="h-3.5 w-3.5" />
                        Unduh
                      </button>
                      <button
                        type="button"
                        onClick={() => onShare(photo)}
                        className="flex h-8 w-8 items-center justify-center rounded-lg border border-white/15 bg-white/5 text-zinc-200"
                        aria-label="Bagikan foto"
                      >
                        <Share2 className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmId(confirmId === photo.id ? null : photo.id)}
                        className="flex h-8 w-8 items-center justify-center rounded-lg border border-red-400/25 bg-red-500/10 text-red-300"
                        aria-label="Hapus foto"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                </div>

                {confirmId === photo.id && (
                  <div className="flex items-center justify-between gap-2 border-t border-red-400/30 bg-red-500/10 px-3 py-2">
                    <span className="text-[11px] text-red-200">Hapus foto ini?</span>
                    <div className="flex gap-1.5">
                      <button
                        type="button"
                        onClick={() => setConfirmId(null)}
                        className="rounded-lg bg-white/10 px-2.5 py-1 text-[11px] text-white"
                      >
                        Batal
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          onDelete(photo.id);
                          setConfirmId(null);
                        }}
                        className="rounded-lg bg-red-500 px-2.5 py-1 text-[11px] font-bold text-white"
                      >
                        Hapus
                      </button>
                    </div>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
