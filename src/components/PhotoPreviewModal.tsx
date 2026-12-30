import React from 'react';
import {
  CheckCircle2,
  Download,
  Share2,
  ShieldAlert,
  Trash2,
  X,
} from 'lucide-react';
import type { GalleryPhoto } from '../types';
import { formatFileSize } from '../utils/geo';
import { formatAreaBata, formatAreaM2 } from '../utils/polygon';

interface PhotoPreviewModalProps {
  photo: GalleryPhoto | null;
  onClose: () => void;
  onDownload: (photo: GalleryPhoto) => void;
  onShare: (photo: GalleryPhoto) => void;
  onDelete: (id: string) => void;
  isNewCapture?: boolean;
}

export const PhotoPreviewModal: React.FC<PhotoPreviewModalProps> = ({
  photo,
  onClose,
  onDownload,
  onShare,
  onDelete,
  isNewCapture = false,
}) => {
  const [confirmDelete, setConfirmDelete] = React.useState(false);

  if (!photo) return null;

  const exif = photo.exif;

  return (
    <div className="fixed inset-0 z-[60] flex flex-col bg-[#090B0E] text-[#F4F7F6]">
      {/* Header */}
      <div className="pt-safe flex items-center justify-between gap-2 border-b border-white/10 bg-[#11151B] px-3 pb-2.5">
        <div className="min-w-0">
          <h2 className="text-sm font-bold text-white truncate">
            {isNewCapture ? 'Pratinjau Sebelum Simpan' : photo.fileName}
          </h2>
          <p className="text-[10.5px] font-mono-tabular text-zinc-400">
            {photo.width} × {photo.height} px · {formatFileSize(photo.fileSize)}
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            setConfirmDelete(false);
            onClose();
          }}
          className="flex h-10 w-10 items-center justify-center rounded-xl border border-white/10 bg-white/5 text-zinc-200"
          aria-label="Tutup pratinjau"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      {/* Body */}
      <div className="flex-1 overflow-y-auto p-3 space-y-3">
        <div className="space-y-1.5">
          <div className="flex items-center justify-center overflow-hidden rounded-2xl border border-white/10 bg-black">
            <img
              src={photo.objectUrl}
              alt={photo.fileName}
              className="max-h-[55dvh] w-auto object-contain"
            />
          </div>
          <p className="text-center text-[10.5px] text-zinc-400">
            Tekan <span className="text-emerald-300 font-semibold">Simpan</span> untuk unduh ke HP,
            atau tekan & tahan gambar jika unduhan dibatasi browser.
          </p>
        </div>

        {/* EXIF Verification Card */}
        <div
          className={`rounded-2xl border p-3 ${
            exif.verified
              ? 'border-emerald-400/45 bg-emerald-500/10'
              : 'border-yellow-400/45 bg-yellow-500/10'
          }`}
        >
          <div className="flex items-center gap-2">
            {exif.verified ? (
              <CheckCircle2 className="h-4 w-4 text-emerald-300 shrink-0" />
            ) : (
              <ShieldAlert className="h-4 w-4 text-yellow-300 shrink-0" />
            )}
            <p className="text-xs font-bold text-white">
              {exif.verified
                ? 'EXIF GPS Asli Terverifikasi (piexif.load)'
                : 'EXIF GPS Belum Terverifikasi Penuh'}
            </p>
          </div>
          {exif.reason && (
            <p className="mt-1 text-[11px] text-yellow-200">{exif.reason}</p>
          )}

          <div className="mt-2.5 grid grid-cols-2 gap-x-3 gap-y-1.5 text-[10.5px] font-mono-tabular">
            <div>
              <span className="text-zinc-400">Latitude: </span>
              <span className="text-white">
                {exif.latitude !== null && exif.latitude !== undefined
                  ? `${exif.latitude.toFixed(6)} (${exif.latitudeRef})`
                  : '--'}
              </span>
            </div>
            <div>
              <span className="text-zinc-400">Longitude: </span>
              <span className="text-white">
                {exif.longitude !== null && exif.longitude !== undefined
                  ? `${exif.longitude.toFixed(6)} (${exif.longitudeRef})`
                  : '--'}
              </span>
            </div>
            <div>
              <span className="text-zinc-400">Altitude: </span>
              <span className="text-white">
                {exif.altitude !== null && exif.altitude !== undefined
                  ? `${exif.altitude.toFixed(1)} m`
                  : '--'}
              </span>
            </div>
            <div>
              <span className="text-zinc-400">Datum: </span>
              <span className="text-emerald-300">{exif.gpsMapDatum || '--'}</span>
            </div>
            <div>
              <span className="text-zinc-400">GPS Date: </span>
              <span className="text-white">{exif.gpsDateStamp || '--'}</span>
            </div>
            <div>
              <span className="text-zinc-400">GPS Time: </span>
              <span className="text-white">{exif.gpsTimeStamp || '--'} UTC</span>
            </div>
            <div className="col-span-2 truncate">
              <span className="text-zinc-400">Original: </span>
              <span className="text-zinc-200">{exif.dateTimeOriginal || '--'}</span>
            </div>
            <div className="col-span-2 truncate">
              <span className="text-zinc-400">Software: </span>
              <span className="text-zinc-200">{exif.software || '--'}</span>
            </div>
          </div>

          {photo.plotSnapshot && (
            <div className="mt-2 border-t border-white/10 pt-2 text-[11px] font-mono-tabular text-emerald-300">
              Bidang terlampir: {photo.plotSnapshot.name} ·{' '}
              {formatAreaM2(photo.plotSnapshot.areaM2)} ·{' '}
              {formatAreaBata(photo.plotSnapshot.areaBata)}
            </div>
          )}
        </div>
      </div>

      {/* Actions Footer */}
      <div className="pb-safe border-t border-white/10 bg-[#11151B] px-3 pt-2.5 space-y-2">
        {confirmDelete ? (
          <div className="flex items-center justify-between gap-2 rounded-xl border border-red-400/40 bg-red-500/15 px-3 py-2">
            <span className="text-xs text-red-200">Hapus foto dari galeri sesi?</span>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setConfirmDelete(false)}
                className="rounded-lg bg-white/10 px-3 py-1.5 text-xs font-semibold text-white"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={() => {
                  setConfirmDelete(false);
                  onDelete(photo.id);
                }}
                className="rounded-lg bg-red-500 px-3 py-1.5 text-xs font-bold text-white"
              >
                Hapus
              </button>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-3 gap-2">
            <button
              type="button"
              onClick={() => onDownload(photo)}
              className="flex min-h-[46px] items-center justify-center gap-1.5 rounded-xl bg-emerald-400 text-xs font-bold text-[#052E1E]"
            >
              <Download className="h-4 w-4" />
              <span>Simpan</span>
            </button>
            <button
              type="button"
              onClick={() => onShare(photo)}
              className="flex min-h-[46px] items-center justify-center gap-1.5 rounded-xl border border-emerald-300/40 bg-white/10 text-xs font-semibold text-white"
            >
              <Share2 className="h-4 w-4 text-emerald-300" />
              <span>Bagikan</span>
            </button>
            <button
              type="button"
              onClick={() => setConfirmDelete(true)}
              className="flex min-h-[46px] items-center justify-center gap-1.5 rounded-xl border border-red-400/30 bg-red-500/10 text-xs font-semibold text-red-300"
            >
              <Trash2 className="h-4 w-4" />
              <span>Hapus</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
