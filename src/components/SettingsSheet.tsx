import React, { useRef, useState } from 'react';
import {
  Camera,
  Download,
  FolderOpen,
  Info,
  Layers,
  RotateCcw,
  Share2,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type {
  AppOrientation,
  AppSettings,
  AspectRatioMode,
  CoordFormat,
  JpgQuality,
  MapProvider,
  OverlayPosition,
  OverlayTemplate,
  ResolutionPreset,
  SaveMode,
  TextSizePreset,
  TimezoneCode,
} from '../types';
import {
  isFileSystemAccessSupported,
  isNativeCapacitorPlatform,
  isRunningInCrossOriginIframe,
} from '../utils/fileSave';

interface SettingsSheetProps {
  open: boolean;
  onClose: () => void;
  settings: AppSettings;
  onUpdate: (patch: Partial<AppSettings>) => void;
  onToggleShow: (key: keyof AppSettings['show']) => void;
  onResetDefaults: () => void;
  folderName: string | null;
  onPickFolder: () => void;
  onClearFolder: () => void;
  isInstallable: boolean;
  isInstalled: boolean;
  isIOS: boolean;
  onInstallPWA: () => void;
  onShowIOSGuide: () => void;
  onToast: (type: 'info' | 'success' | 'warning' | 'error', title: string, message?: string) => void;
  orientation?: AppOrientation;
}

const TEXT_COLORS = ['#F4F7F6', '#6EE7B7', '#FDE047', '#BAE6FD', '#FDBA74'];

export const SettingsSheet: React.FC<SettingsSheetProps> = ({
  open,
  onClose,
  settings,
  onUpdate,
  onToggleShow,
  onResetDefaults,
  folderName,
  onPickFolder,
  onClearFolder,
  isInstallable,
  isInstalled,
  isIOS,
  onInstallPWA,
  onShowIOSGuide,
  onToast,
  orientation = 'portrait',
}) => {
  const isLandscape = orientation === 'landscape';
  const [tab, setTab] = useState<'overlay' | 'kamera' | 'simpan' | 'tentang'>('overlay');
  const [confirmReset, setConfirmReset] = useState(false);
  const logoInputRef = useRef<HTMLInputElement | null>(null);

  if (!open) return null;

  const handleLogoFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      onToast('error', 'Format tidak didukung', 'Pilih file gambar PNG, JPG, atau WebP.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const maxDim = 260;
        const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(img.width * scale));
        canvas.height = Math.max(1, Math.round(img.height * scale));
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
          const dataUrl = canvas.toDataURL('image/png');
          onUpdate({ logoDataUrl: dataUrl });
          onToast('success', 'Logo instansi tersimpan', 'Otomatis aktif pada overlay kamera.');
        }
      };
      img.src = reader.result as string;
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const fsSupported = isFileSystemAccessSupported();
  const inIframe = isRunningInCrossOriginIframe();
  const isNative = isNativeCapacitorPlatform();

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/65 backdrop-blur-sm md:items-center md:p-4">
      <div className="absolute inset-0" onClick={onClose} />
      <div className="animate-sheet-up relative flex max-h-[88dvh] w-full max-w-lg flex-col overflow-hidden rounded-t-3xl border border-white/10 bg-[#11151B] shadow-2xl md:rounded-3xl">
        {/* Grab handle */}
        <div className="mx-auto mt-2.5 h-1.5 w-10 rounded-full bg-white/20 md:hidden" />

        {/* Header */}
        <div className="flex items-center justify-between border-b border-white/10 px-4 py-3">
          <div>
            <h2 className="text-base font-bold text-white">Pengaturan MpapCam</h2>
            <p className="text-[11px] text-zinc-400">
              Seluruh perubahan tersimpan otomatis di perangkat
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-10 w-10 items-center justify-center rounded-xl border border-white/10 bg-white/5 text-zinc-200 hover:bg-white/10"
            aria-label="Tutup pengaturan"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Tabs */}
        <div className="grid grid-cols-4 gap-1 border-b border-white/10 bg-[#090B0E]/60 p-2">
          {[
            { id: 'overlay' as const, label: 'Overlay', icon: Layers },
            { id: 'kamera' as const, label: 'Kamera', icon: Camera },
            { id: 'simpan' as const, label: 'Simpan', icon: FolderOpen },
            { id: 'tentang' as const, label: 'Tentang', icon: Info },
          ].map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl text-xs font-semibold transition ${
                  active
                    ? 'bg-emerald-400 text-[#052E1E]'
                    : 'text-zinc-300 hover:bg-white/5 hover:text-white'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto px-4 py-3.5 space-y-4 no-scrollbar">
          {tab === 'overlay' && (
            <>
              {/* Template */}
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-zinc-300">Template Overlay</label>
                <div className="grid grid-cols-3 gap-2">
                  {(
                    [
                      ['pro', 'Pro'],
                      ['minimalis', 'Minimalis'],
                      ['compact', 'Compact'],
                    ] as [OverlayTemplate, string][]
                  ).map(([val, label]) => (
                    <button
                      key={val}
                      type="button"
                      onClick={() => onUpdate({ template: val })}
                      className={`min-h-[42px] rounded-xl text-xs font-semibold transition ${
                        settings.template === val
                          ? 'bg-emerald-400 text-[#052E1E]'
                          : 'border border-white/10 bg-[#090B0E] text-zinc-200'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Position & Map Provider */}
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-zinc-300">Posisi Kartu</label>
                  <div className="grid grid-cols-2 gap-1.5">
                    {(
                      [
                        ['top', 'Atas'],
                        ['bottom', 'Bawah'],
                      ] as [OverlayPosition, string][]
                    ).map(([val, label]) => (
                      <button
                        key={val}
                        type="button"
                        onClick={() => onUpdate({ position: val })}
                        className={`min-h-[40px] rounded-xl text-xs font-semibold ${
                          settings.position === val
                            ? 'bg-emerald-400 text-[#052E1E]'
                            : 'border border-white/10 bg-[#090B0E] text-zinc-200'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-zinc-300">Jenis Peta</label>
                  <div className="grid grid-cols-2 gap-1.5">
                    {(
                      [
                        ['esri', 'Satelit'],
                        ['osm', 'OSM'],
                      ] as [MapProvider, string][]
                    ).map(([val, label]) => (
                      <button
                        key={val}
                        type="button"
                        onClick={() => onUpdate({ mapProvider: val })}
                        className={`min-h-[40px] rounded-xl text-xs font-semibold ${
                          settings.mapProvider === val
                            ? 'bg-emerald-400 text-[#052E1E]'
                            : 'border border-white/10 bg-[#090B0E] text-zinc-200'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* Coord Format & Timezone */}
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-zinc-300">Format Koordinat</label>
                  <div className="grid grid-cols-2 gap-1.5">
                    {(['DMS', 'DD'] as CoordFormat[]).map((val) => (
                      <button
                        key={val}
                        type="button"
                        onClick={() => onUpdate({ coordFormat: val })}
                        className={`min-h-[40px] rounded-xl text-xs font-mono-tabular font-semibold ${
                          settings.coordFormat === val
                            ? 'bg-emerald-400 text-[#052E1E]'
                            : 'border border-white/10 bg-[#090B0E] text-zinc-200'
                        }`}
                      >
                        {val}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-zinc-300">Zona Waktu</label>
                  <div className="grid grid-cols-3 gap-1">
                    {(['WIB', 'WITA', 'WIT'] as TimezoneCode[]).map((val) => (
                      <button
                        key={val}
                        type="button"
                        onClick={() => onUpdate({ timezone: val })}
                        className={`min-h-[40px] rounded-xl text-[11px] font-mono-tabular font-semibold ${
                          settings.timezone === val
                            ? 'bg-emerald-400 text-[#052E1E]'
                            : 'border border-white/10 bg-[#090B0E] text-zinc-200'
                        }`}
                      >
                        {val}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* Element Toggles */}
              <div className="space-y-2">
                <label className="text-xs font-semibold text-zinc-300">Tampilkan Elemen</label>
                <div className="grid grid-cols-2 gap-2">
                  {(
                    [
                      ['map', 'Mini-Map'],
                      ['address', 'Alamat'],
                      ['coordinates', 'Koordinat'],
                      ['datetime', 'Tanggal & Jam'],
                      ['altitude', 'Altitude'],
                      ['accuracy', 'Akurasi GPS'],
                      ['compass', 'Kompas'],
                      ['notes', 'Catatan'],
                      ['logo', 'Logo Instansi'],
                      ['polygon', 'Bidang Poligon'],
                    ] as [keyof AppSettings['show'], string][]
                  ).map(([key, label]) => {
                    const checked = settings.show[key];
                    return (
                      <button
                        key={key}
                        type="button"
                        onClick={() => onToggleShow(key)}
                        className={`flex min-h-[40px] items-center justify-between rounded-xl border px-3 text-xs font-medium transition ${
                          checked
                            ? 'border-emerald-400/50 bg-emerald-500/15 text-emerald-200'
                            : 'border-white/10 bg-[#090B0E] text-zinc-400'
                        }`}
                      >
                        <span>{label}</span>
                        <span
                          className={`h-2.5 w-2.5 rounded-full ${
                            checked ? 'bg-emerald-400' : 'bg-zinc-600'
                          }`}
                        />
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Manual Address */}
              <div className="space-y-2 rounded-2xl border border-white/10 bg-[#090B0E]/70 p-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-zinc-200">Edit Alamat Manual</span>
                  <button
                    type="button"
                    onClick={() => onUpdate({ useManualAddress: !settings.useManualAddress })}
                    className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold ${
                      settings.useManualAddress
                        ? 'bg-emerald-400 text-[#052E1E]'
                        : 'bg-white/10 text-zinc-300'
                    }`}
                  >
                    {settings.useManualAddress ? 'Manual Aktif' : 'Otomatis GPS'}
                  </button>
                </div>
                <textarea
                  rows={2}
                  value={settings.manualAddress}
                  onChange={(e) =>
                    onUpdate({ manualAddress: e.target.value, useManualAddress: true })
                  }
                  placeholder="Ketik alamat desa / dusun / patokan lokasi..."
                  className="w-full resize-none rounded-xl border border-white/10 bg-[#11151B] px-3 py-2 text-xs text-white placeholder:text-zinc-500 focus:border-emerald-400 focus:outline-none"
                />
              </div>

              {/* Activity note, officer & institution */}
              <div className="space-y-2">
                <input
                  type="text"
                  value={settings.institutionName}
                  onChange={(e) => onUpdate({ institutionName: e.target.value })}
                  placeholder="Nama instansi / desa (opsional)"
                  className="w-full rounded-xl border border-white/10 bg-[#090B0E] px-3 py-2.5 text-xs text-white placeholder:text-zinc-500 focus:border-emerald-400 focus:outline-none"
                />
                <input
                  type="text"
                  value={settings.activityNote}
                  onChange={(e) => onUpdate({ activityNote: e.target.value })}
                  placeholder="Catatan kegiatan lapangan (cth: Monitoring Jalan Desa)"
                  className="w-full rounded-xl border border-white/10 bg-[#090B0E] px-3 py-2.5 text-xs text-white placeholder:text-zinc-500 focus:border-emerald-400 focus:outline-none"
                />
                <input
                  type="text"
                  value={settings.officerName}
                  onChange={(e) => onUpdate({ officerName: e.target.value })}
                  placeholder="Nama petugas lapangan"
                  className="w-full rounded-xl border border-white/10 bg-[#090B0E] px-3 py-2.5 text-xs text-white placeholder:text-zinc-500 focus:border-emerald-400 focus:outline-none"
                />
              </div>

              {/* Agency Logo */}
              <div className="space-y-2 rounded-2xl border border-white/10 bg-[#090B0E]/70 p-3">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <p className="text-xs font-semibold text-white">Logo Instansi</p>
                    <p className="text-[10.5px] text-zinc-400">
                      {settings.logoDataUrl ? 'Logo kustom aktif' : 'Kosong sampai diunggah'}
                    </p>
                  </div>
                  <div className="flex gap-1.5">
                    <input
                      ref={logoInputRef}
                      type="file"
                      accept="image/*"
                      onChange={handleLogoFile}
                      className="hidden"
                    />
                    <button
                      type="button"
                      onClick={() => logoInputRef.current?.click()}
                      className="flex min-h-[38px] items-center gap-1.5 rounded-xl bg-emerald-400 px-3 text-xs font-bold text-[#052E1E]"
                    >
                      <Upload className="h-3.5 w-3.5" />
                      Unggah
                    </button>
                    {settings.logoDataUrl && (
                      <button
                        type="button"
                        onClick={() => onUpdate({ logoDataUrl: null })}
                        className="flex h-[38px] w-[38px] items-center justify-center rounded-xl border border-red-400/35 bg-red-500/15 text-red-300"
                        aria-label="Hapus logo"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    )}
                  </div>
                </div>
                {settings.logoDataUrl && (
                  <img
                    src={settings.logoDataUrl}
                    alt="Pratinjau logo instansi"
                    className="h-12 max-w-[160px] object-contain rounded-lg bg-black/40 p-1.5"
                  />
                )}
              </div>

              {/* Typography & Opacity */}
              <div className="space-y-3 rounded-2xl border border-white/10 bg-[#090B0E]/70 p-3">
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-zinc-300">Ukuran Teks Overlay</label>
                  <div className="grid grid-cols-3 gap-1.5">
                    {(
                      [
                        ['kecil', 'Kecil'],
                        ['sedang', 'Sedang'],
                        ['besar', 'Besar'],
                      ] as [TextSizePreset, string][]
                    ).map(([val, label]) => (
                      <button
                        key={val}
                        type="button"
                        onClick={() => onUpdate({ textSize: val })}
                        className={`min-h-[38px] rounded-xl text-xs font-semibold ${
                          settings.textSize === val
                            ? 'bg-emerald-400 text-[#052E1E]'
                            : 'border border-white/10 bg-[#11151B] text-zinc-200'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-zinc-300">Warna Teks</label>
                  <div className="flex items-center gap-2.5">
                    {TEXT_COLORS.map((hex) => (
                      <button
                        key={hex}
                        type="button"
                        onClick={() => onUpdate({ textColor: hex })}
                        style={{ backgroundColor: hex }}
                        className={`h-8 w-8 rounded-full border-2 transition ${
                          settings.textColor === hex
                            ? 'border-emerald-400 scale-110'
                            : 'border-white/20'
                        }`}
                        aria-label={`Pilih warna teks ${hex}`}
                      />
                    ))}
                  </div>
                </div>

                <div className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-zinc-300">Transparansi Kartu</span>
                    <span className="font-mono-tabular text-emerald-300">
                      {Math.round(settings.cardOpacity * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0.25}
                    max={0.95}
                    step={0.05}
                    value={settings.cardOpacity}
                    onChange={(e) => onUpdate({ cardOpacity: Number(e.target.value) })}
                    className="mint-slider w-full"
                  />
                </div>
              </div>
            </>
          )}

          {tab === 'kamera' && (
            <>
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-zinc-300">
                  Rasio Foto ({isLandscape ? 'Landscape' : 'Portrait'})
                </label>
                <div className="grid grid-cols-4 gap-2">
                  {(
                    [
                      ['4:3', isLandscape ? '4:3' : '3:4'],
                      ['16:9', isLandscape ? '16:9' : '9:16'],
                      ['1:1', '1:1'],
                      ['full', 'Full'],
                    ] as [AspectRatioMode, string][]
                  ).map(([val, label]) => (
                    <button
                      key={val}
                      type="button"
                      onClick={() => onUpdate({ aspectRatio: val })}
                      className={`min-h-[42px] rounded-xl text-xs font-mono-tabular font-semibold ${
                        settings.aspectRatio === val
                          ? 'bg-emerald-400 text-[#052E1E]'
                          : 'border border-white/10 bg-[#090B0E] text-zinc-200'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-zinc-300">Resolusi Kamera</label>
                <div className="grid grid-cols-3 gap-2">
                  {(
                    [
                      ['720p', '720p'],
                      ['1080p', '1080p'],
                      ['max', 'Maks Sensor'],
                    ] as [ResolutionPreset, string][]
                  ).map(([val, label]) => (
                    <button
                      key={val}
                      type="button"
                      onClick={() => onUpdate({ resolution: val })}
                      className={`min-h-[42px] rounded-xl text-xs font-semibold ${
                        settings.resolution === val
                          ? 'bg-emerald-400 text-[#052E1E]'
                          : 'border border-white/10 bg-[#090B0E] text-zinc-200'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-zinc-300">Kualitas JPG</label>
                <div className="grid grid-cols-3 gap-2">
                  {([0.95, 0.85, 0.7] as JpgQuality[]).map((val) => (
                    <button
                      key={val}
                      type="button"
                      onClick={() => onUpdate({ jpgQuality: val })}
                      className={`min-h-[42px] rounded-xl text-xs font-mono-tabular font-semibold ${
                        settings.jpgQuality === val
                          ? 'bg-emerald-400 text-[#052E1E]'
                          : 'border border-white/10 bg-[#090B0E] text-zinc-200'
                      }`}
                    >
                      {Math.round(val * 100)}%
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-2">
                {(
                  [
                    ['showGrid', 'Tampilkan Grid Bantu (3×3)'],
                    ['shutterSound', 'Suara Shutter Kamera'],
                    ['screenFlash', 'Efek Flash Layar'],
                  ] as ['showGrid' | 'shutterSound' | 'screenFlash', string][]
                ).map(([key, label]) => {
                  const active = settings[key];
                  return (
                    <button
                      key={key}
                      type="button"
                      onClick={() => onUpdate({ [key]: !active })}
                      className="flex min-h-[46px] w-full items-center justify-between rounded-xl border border-white/10 bg-[#090B0E] px-3.5 text-xs font-medium text-white"
                    >
                      <span>{label}</span>
                      <span
                        className={`rounded-lg px-2.5 py-1 text-[11px] font-bold ${
                          active
                            ? 'bg-emerald-400 text-[#052E1E]'
                            : 'bg-white/10 text-zinc-400'
                        }`}
                      >
                        {active ? 'Aktif' : 'Mati'}
                      </span>
                    </button>
                  );
                })}
              </div>
            </>
          )}

          {tab === 'simpan' && (
            <>
              <div className="space-y-2">
                <label className="text-xs font-semibold text-zinc-300">Mode Penyimpanan</label>
                {(
                  [
                    {
                      id: 'auto' as SaveMode,
                      title: 'Auto-Download / Galeri HP (DCIM)',
                      desc: 'Langsung simpan otomatis ke DCIM/' + (settings.saveFolderName || 'MpapCam') + ' & Galeri HP (atau Download di browser).',
                      icon: Download,
                    },
                    {
                      id: 'preview' as SaveMode,
                      title: 'Pratinjau Sebelum Simpan',
                      desc: 'Tinjau hasil foto dan verifikasi EXIF GPS sebelum menyimpan ke Galeri HP.',
                      icon: Layers,
                    },
                    {
                      id: 'share' as SaveMode,
                      title: 'Share Sheet Native HP',
                      desc: 'Langsung buka menu bagikan WhatsApp, Telegram, atau Drive.',
                      icon: Share2,
                    },
                  ]
                ).map((item) => {
                  const Icon = item.icon;
                  const active = settings.saveMode === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => onUpdate({ saveMode: item.id })}
                      className={`flex w-full items-start gap-3 rounded-2xl border p-3 text-left transition ${
                        active
                          ? 'border-emerald-400 bg-emerald-500/15'
                          : 'border-white/10 bg-[#090B0E]'
                      }`}
                    >
                      <div
                        className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${
                          active
                            ? 'bg-emerald-400 text-[#052E1E]'
                            : 'bg-white/10 text-zinc-300'
                        }`}
                      >
                        <Icon className="h-4 w-4" />
                      </div>
                      <div>
                        <p className="text-xs font-bold text-white">{item.title}</p>
                        <p className="mt-0.5 text-[11px] text-zinc-400 leading-snug">{item.desc}</p>
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* Android DCIM Album / Folder Name Selector */}
              <div className="space-y-2 rounded-2xl border border-emerald-400/30 bg-[#090B0E]/85 p-3">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-semibold text-white">Folder / Album Galeri HP</p>
                  <span className="font-mono-tabular text-[10.5px] text-emerald-300">
                    DCIM/{settings.saveFolderName || 'MpapCam'}
                  </span>
                </div>
                <input
                  type="text"
                  value={settings.saveFolderName}
                  onChange={(e) => onUpdate({ saveFolderName: e.target.value })}
                  placeholder="MpapCam"
                  className="w-full rounded-xl border border-white/10 bg-[#11151B] px-3 py-2 text-xs font-mono-tabular text-white placeholder:text-zinc-500 focus:border-emerald-400 focus:outline-none"
                />
                <div className="flex flex-wrap gap-1.5">
                  {['MpapCam', 'MpapCam/Proyek', 'MpapCam/Survei'].map((preset) => {
                    const active = (settings.saveFolderName || 'MpapCam') === preset;
                    return (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => onUpdate({ saveFolderName: preset })}
                        className={`rounded-lg px-2.5 py-1 text-[10.5px] font-mono-tabular font-semibold transition ${
                          active
                            ? 'bg-emerald-400 text-[#052E1E]'
                            : 'border border-white/10 bg-white/5 text-zinc-300'
                        }`}
                      >
                        {preset}
                      </button>
                    );
                  })}
                </div>
                <p className="text-[10.5px] text-zinc-400 leading-snug">
                  {isNative
                    ? 'Foto JPG (ber-EXIF GPS) & hasil Potong PNG langsung tersimpan ke folder DCIM di atas dan muncul otomatis di Galeri HP.'
                    : 'Pada APK Android, foto dan PNG langsung disimpan ke folder DCIM di atas dan tampil di Galeri HP.'}
                </p>
              </div>

              {/* Desktop File System Access API Folder Picker */}
              {!isNative && (
                <div className="space-y-2 rounded-2xl border border-white/10 bg-[#090B0E]/80 p-3">
                  <p className="text-xs font-semibold text-white">Folder Browser Desktop</p>
                  <p className="text-[11px] text-zinc-400 leading-snug">
                    {fsSupported
                      ? folderName
                        ? `Folder aktif: ${folderName} (tersimpan otomatis di browser ini)`
                        : 'Pilih folder tujuan penyimpanan otomatis (didukung di Chrome/Edge desktop).'
                      : inIframe
                      ? 'Pemilih folder desktop tidak tersedia di pratinjau/iframe. Gunakan mode Auto-Download.'
                      : 'Browser HP ini memakai mode Auto-Download (folder Download) atau APK Android untuk simpan langsung ke DCIM.'}
                  </p>
                  {fsSupported && (
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={onPickFolder}
                        className="flex min-h-[40px] flex-1 items-center justify-center gap-1.5 rounded-xl bg-emerald-400 px-3 text-xs font-bold text-[#052E1E]"
                      >
                        <FolderOpen className="h-4 w-4" />
                        {folderName ? 'Ganti Folder' : 'Pilih Folder'}
                      </button>
                      {folderName && (
                        <button
                          type="button"
                          onClick={onClearFolder}
                          className="min-h-[40px] rounded-xl border border-white/15 bg-white/5 px-3 text-xs font-semibold text-zinc-200"
                        >
                          Lepas
                        </button>
                      )}
                    </div>
                  )}
                </div>
              )}

              {/* PWA Install */}
              {!isInstalled && (
                <div className="space-y-2 rounded-2xl border border-emerald-400/35 bg-emerald-500/10 p-3">
                  <p className="text-xs font-bold text-emerald-300">Instal MpapCam sebagai Aplikasi</p>
                  <p className="text-[11px] text-zinc-300 leading-snug">
                    Pasang ke layar utama HP untuk akses layar penuh tanpa bilah alamat browser.
                  </p>
                  {isInstallable ? (
                    <button
                      type="button"
                      onClick={onInstallPWA}
                      className="w-full min-h-[42px] rounded-xl bg-emerald-400 text-xs font-bold text-[#052E1E]"
                    >
                      Instal Sekarang
                    </button>
                  ) : isIOS ? (
                    <button
                      type="button"
                      onClick={onShowIOSGuide}
                      className="w-full min-h-[42px] rounded-xl bg-emerald-400 text-xs font-bold text-[#052E1E]"
                    >
                      Panduan Instal di iPhone / iPad
                    </button>
                  ) : (
                    <p className="text-[11px] text-zinc-400">
                      Buka menu titik tiga browser Anda lalu pilih Tambahkan ke Layar Utama.
                    </p>
                  )}
                </div>
              )}

              {/* Reset */}
              <div className="pt-1">
                {confirmReset ? (
                  <div className="flex items-center justify-between gap-2 rounded-xl border border-red-400/40 bg-red-500/10 p-3">
                    <span className="text-xs text-red-200">Kembalikan pengaturan awal?</span>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => setConfirmReset(false)}
                        className="rounded-lg bg-white/10 px-3 py-1.5 text-xs font-medium text-white"
                      >
                        Batal
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          onResetDefaults();
                          setConfirmReset(false);
                        }}
                        className="rounded-lg bg-red-500 px-3 py-1.5 text-xs font-bold text-white"
                      >
                        Reset
                      </button>
                    </div>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmReset(true)}
                    className="flex min-h-[42px] w-full items-center justify-center gap-1.5 rounded-xl border border-white/10 bg-white/5 text-xs font-medium text-zinc-300"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    Reset Pengaturan ke Bawaan
                  </button>
                )}
              </div>
            </>
          )}

          {tab === 'tentang' && (
            <div className="space-y-3">
              <div className="rounded-2xl border border-emerald-400/35 bg-gradient-to-br from-emerald-500/15 to-[#090B0E] p-4">
                <div className="flex items-center gap-3">
                  <img
                    src="/icon.svg"
                    alt="Ikon MpapCam"
                    className="h-14 w-14 rounded-2xl border border-emerald-400/40"
                  />
                  <div>
                    <h3 className="text-lg font-bold text-white">MpapCam</h3>
                    <p className="text-xs font-mono-tabular font-semibold text-emerald-300">
                      Iman (mpap) V.1.0 – Sumedang 2026
                    </p>
                  </div>
                </div>
                <p className="mt-3 text-xs text-zinc-300 leading-relaxed">
                  Aplikasi kamera GPS lapangan mobile dengan verifikasi EXIF GPS WGS-84 asli,
                  mini-map anti-CORS, serta pengukuran bidang luas lahan poligon dalam satuan meter
                  persegi (m²), Hektar (ha), dan Bata/Tumbak (14 m²).
                </p>
              </div>

              <div className="space-y-2 rounded-2xl border border-white/10 bg-[#090B0E] p-3.5 text-xs text-zinc-300">
                <p className="font-semibold text-white">Spesifikasi & Standar</p>
                <ul className="space-y-1.5 text-[11.5px] text-zinc-400 list-disc pl-4">
                  <li>Konversi DMS menggunakan Math.abs() untuk validitas Lintang Selatan (LS) & Bujur Barat (BB).</li>
                  <li>Verifikasi otomatis EXIF GPS asli melalui piexif.load sebelum file disimpan.</li>
                  <li>Nama file standar: GeoCam_YYYYMMDD_HHMMSS.jpg.</li>
                  <li>Standar lokal konversi lahan: 1 Bata / Tumbak = 14 m².</li>
                  <li>Seluruh pengaturan, logo instansi, dan poligon disimpan lokal di perangkat Anda.</li>
                </ul>
              </div>
            </div>
          )}
        </div>

        {/* Footer Credit */}
        <div className="pb-safe border-t border-white/10 bg-[#090B0E] px-4 py-2.5 text-center">
          <p className="text-[11px] font-mono-tabular text-zinc-400">
            Pengembang: <span className="font-semibold text-emerald-300">Iman (mpap) V.1.0 – Sumedang 2026</span>
          </p>
        </div>
      </div>
    </div>
  );
};
