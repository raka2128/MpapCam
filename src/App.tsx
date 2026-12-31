import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Camera,
  Download,
  Flashlight,
  FlashlightOff,
  Grid3x3,
  Image as ImageIcon,
  Info,
  MapPin,
  Maximize2,
  Minimize2,
  RefreshCw,
  Ruler,
  SlidersHorizontal,
  SwitchCamera,
  WifiOff,
  Zap,
} from 'lucide-react';
import { GalleryModal } from './components/GalleryModal';
import { GeotagOverlay } from './components/GeotagOverlay';
import { InfoModal } from './components/InfoModal';
import { LandMeasureModal } from './components/LandMeasureModal';
import { PhotoPreviewModal } from './components/PhotoPreviewModal';
import { SettingsSheet } from './components/SettingsSheet';
import { ToastHost } from './components/ToastHost';
import { useCamera } from './hooks/useCamera';
import { useGps } from './hooks/useGps';
import { useOrientation } from './hooks/useOrientation';
import { useOnlineStatus, usePWAInstall } from './hooks/usePWAInstall';
import type {
  AppSettings,
  GalleryPhoto,
  SavedLandPlot,
  ToastItem,
} from './types';
import { captureAndCompositePhoto } from './utils/capture';
import {
  type DirectoryHandleLike,
  loadPersistedDirectoryHandle,
  persistDirectoryHandle,
  pickSaveDirectory,
  saveBlobSmart,
  shareBlobFile,
  triggerBrowserDownload,
} from './utils/fileSave';
import { getGpsQualityMeta } from './utils/geo';
import { playShutterSound, triggerHaptic } from './utils/sound';
import {
  DEFAULT_SETTINGS,
  loadSavedPlots,
  loadSettings,
  persistSavedPlots,
  saveSettings,
} from './utils/storage';

export default function App() {
  const orientation = useOrientation();
  const isLandscape = orientation === 'landscape';
  const isOnline = useOnlineStatus();
  const { isInstallable, isInstalled, isIOS, install: installPWA } = usePWAInstall();

  const [settings, setSettings] = useState<AppSettings>(() => loadSettings());
  const [savedPlots, setSavedPlots] = useState<SavedLandPlot[]>(() => loadSavedPlots());
  const [gallery, setGallery] = useState<GalleryPhoto[]>([]);

  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [galleryOpen, setGalleryOpen] = useState(false);
  const [measureOpen, setMeasureOpen] = useState(false);
  const [infoModal, setInfoModal] = useState<{ open: boolean; mode: 'about' | 'ios' }>({
    open: false,
    mode: 'about',
  });
  const [previewState, setPreviewState] = useState<{
    photo: GalleryPhoto | null;
    isNewCapture: boolean;
  }>({ photo: null, isNewCapture: false });

  const [isCapturing, setIsCapturing] = useState(false);
  const [flashTrigger, setFlashTrigger] = useState(0);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [showZoomSlider, setShowZoomSlider] = useState(false);
  const [dirHandle, setDirHandle] = useState<DirectoryHandleLike | null>(null);

  const viewfinderRef = useRef<HTMLDivElement | null>(null);

  const pushToast = useCallback(
    (type: ToastItem['type'], title: string, message?: string) => {
      const id = `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      setToasts((prev) => [...prev.slice(-2), { id, type, title, message }]);
      window.setTimeout(() => {
        setToasts((prev) => prev.filter((item) => item.id !== id));
      }, 3600);
    },
    []
  );

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const {
    gps,
    geocode,
    compassDeg,
    refreshLocation,
    retryWatch,
    requestCompassPermission,
  } = useGps();

  const camera = useCamera({
    resolution: settings.resolution,
    orientation,
    onNotice: (title, message) => pushToast('info', title, message),
  });

  // Restore persisted save folder handle (desktop Chrome/Edge)
  useEffect(() => {
    loadPersistedDirectoryHandle().then((handle) => {
      if (handle) setDirHandle(handle);
    });
  }, []);

  // Persist settings
  useEffect(() => {
    saveSettings(settings);
  }, [settings]);

  // Persist saved land plots
  useEffect(() => {
    persistSavedPlots(savedPlots);
  }, [savedPlots]);

  // Track fullscreen state
  useEffect(() => {
    const onFs = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFs);
    return () => document.removeEventListener('fullscreenchange', onFs);
  }, []);

  // Clean up object URLs on unmount
  const galleryRef = useRef<GalleryPhoto[]>([]);
  galleryRef.current = gallery;
  useEffect(() => {
    return () => {
      galleryRef.current.forEach((p) => URL.revokeObjectURL(p.objectUrl));
    };
  }, []);

  const activePlot = useMemo(
    () => savedPlots.find((p) => p.id === settings.activePlotId) ?? null,
    [savedPlots, settings.activePlotId]
  );

  const updateSettings = useCallback((patch: Partial<AppSettings>) => {
    setSettings((prev) => ({ ...prev, ...patch }));
  }, []);

  const toggleShow = useCallback((key: keyof AppSettings['show']) => {
    setSettings((prev) => ({
      ...prev,
      show: { ...prev.show, [key]: !prev.show[key] },
    }));
  }, []);

  const handleResetDefaults = useCallback(() => {
    setSettings(DEFAULT_SETTINGS);
    pushToast('success', 'Pengaturan dikembalikan', 'Seluruh konfigurasi kembali ke bawaan.');
  }, [pushToast]);

  const handleSavePlot = useCallback((plot: SavedLandPlot) => {
    setSavedPlots((prev) => {
      const idx = prev.findIndex((p) => p.id === plot.id);
      if (idx >= 0) {
        const next = [...prev];
        next[idx] = plot;
        return next;
      }
      return [plot, ...prev];
    });
  }, []);

  const handleDeletePlot = useCallback(
    (id: string) => {
      setSavedPlots((prev) => prev.filter((p) => p.id !== id));
      setSettings((prev) => (prev.activePlotId === id ? { ...prev, activePlotId: null } : prev));
      pushToast('info', 'Bidang ukur dihapus');
    },
    [pushToast]
  );

  const handleToggleFullscreen = async () => {
    try {
      if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen();
      } else {
        await document.exitFullscreen();
      }
    } catch {
      pushToast('info', 'Fullscreen dibatasi', 'Browser atau iframe membatasi mode layar penuh.');
    }
  };

  const handlePickFolder = async () => {
    try {
      const handle = await pickSaveDirectory();
      if (handle) {
        setDirHandle(handle);
        pushToast('success', 'Folder penyimpanan dipilih', handle.name);
      }
    } catch (err) {
      pushToast(
        'warning',
        'Pilih folder tidak tersedia',
        err instanceof Error
          ? err.message
          : 'Gunakan mode Simpan Otomatis agar foto langsung masuk ke folder Download HP.'
      );
    }
  };

  const handleClearFolder = useCallback(() => {
    setDirHandle(null);
    persistDirectoryHandle(null).catch(() => {});
    pushToast('info', 'Folder penyimpanan dilepas', 'Kembali menggunakan unduhan standar HP.');
  }, [pushToast]);

  const handleDownloadPhoto = useCallback(
    async (photo: GalleryPhoto) => {
      const result = await saveBlobSmart(
        photo.blob,
        photo.fileName,
        dirHandle,
        settings.saveFolderName
      );
      if (result.method === 'native' || result.method === 'folder') {
        setGallery((prev) =>
          prev.map((p) =>
            p.id === photo.id
              ? { ...p, saveStatus: 'saved', savedLocationLabel: result.locationLabel }
              : p
          )
        );
        pushToast(
          'success',
          result.method === 'native' ? 'Tersimpan ke Galeri HP' : 'Foto tersimpan ke folder',
          `${result.locationLabel}/${photo.fileName}`
        );
        return;
      }
      if (result.method === 'download') {
        setGallery((prev) =>
          prev.map((p) =>
            p.id === photo.id
              ? { ...p, saveStatus: 'downloaded', savedLocationLabel: result.locationLabel }
              : p
          )
        );
        pushToast(
          'success',
          'Foto diunduh ke HP',
          `${photo.fileName} (${photo.exif.verified ? 'EXIF GPS Valid' : 'tanpa GPS'})`
        );
        return;
      }
      pushToast(
        'warning',
        'Gagal menyimpan ke memori HP',
        result.error || 'Buka pratinjau lalu tekan Bagikan atau tekan & tahan gambar untuk menyimpan.'
      );
    },
    [dirHandle, pushToast, settings.saveFolderName]
  );

  const handleSharePhoto = useCallback(
    async (photo: GalleryPhoto) => {
      const result = await shareBlobFile(
        photo.blob,
        photo.fileName,
        'Dokumentasi MpapCam',
        `${photo.addressSnapshot} · ${photo.coordsSnapshot}`
      );
      if (result === 'shared') {
        setGallery((prev) =>
          prev.map((p) => (p.id === photo.id ? { ...p, saveStatus: 'shared' } : p))
        );
        pushToast('success', 'Berhasil dibagikan', photo.fileName);
      } else if (result === 'unsupported') {
        triggerBrowserDownload(photo.blob, photo.fileName);
        pushToast(
          'info',
          'Share Sheet tidak tersedia',
          'Foto langsung diunduh agar dapat dibagikan manual.'
        );
      }
    },
    [pushToast]
  );

  const handleDeletePhoto = useCallback(
    (id: string) => {
      setGallery((prev) => {
        const target = prev.find((p) => p.id === id);
        if (target) URL.revokeObjectURL(target.objectUrl);
        return prev.filter((p) => p.id !== id);
      });
      setPreviewState((prev) => (prev.photo?.id === id ? { photo: null, isNewCapture: false } : prev));
      pushToast('info', 'Foto dihapus dari sesi');
    },
    [pushToast]
  );

  const handleCapture = async () => {
    if (isCapturing || !camera.videoRef.current || !camera.isReady) {
      if (!camera.isReady) {
        pushToast('warning', 'Kamera belum siap', 'Tunggu umpan kamera aktif lalu tekan ulang.');
      }
      return;
    }

    setIsCapturing(true);
    requestCompassPermission();
    if (settings.shutterSound) playShutterSound();
    if (settings.screenFlash) setFlashTrigger((c) => c + 1);
    triggerHaptic(20);

    try {
      const rect = viewfinderRef.current?.getBoundingClientRect();
      const viewportRatio = rect && rect.height > 0 ? rect.width / rect.height : 3 / 4;

      const photo = await captureAndCompositePhoto({
        video: camera.videoRef.current,
        settings,
        gps,
        addressText: geocode.address,
        compassDeg,
        digitalZoom: camera.digitalZoomFactor,
        viewportRatio,
        orientation,
        activePlot,
      });

      setGallery((prev) => [photo, ...prev]);

      if (photo.exif.verified) {
        pushToast('success', 'Foto tersimpan · EXIF GPS Valid', photo.fileName);
      } else {
        pushToast(
          'warning',
          'Foto diambil tanpa EXIF GPS lengkap',
          photo.exif.reason || 'Pastikan sinyal GPS aktif saat memotret.'
        );
      }

      if (settings.saveMode === 'auto') {
        await handleDownloadPhoto(photo);
      } else if (settings.saveMode === 'share') {
        await handleSharePhoto(photo);
      } else {
        setPreviewState({ photo, isNewCapture: true });
      }
    } catch (err) {
      pushToast(
        'error',
        'Gagal mengambil foto',
        err instanceof Error ? err.message : 'Terjadi kesalahan saat memproses gambar.'
      );
    } finally {
      setIsCapturing(false);
    }
  };

  const handleInstallClick = async () => {
    if (isInstallable) {
      const ok = await installPWA();
      if (ok) pushToast('success', 'MpapCam terinstal', 'Sekarang dapat dibuka dari layar utama.');
    } else if (isIOS) {
      setInfoModal({ open: true, mode: 'ios' });
    }
  };

  const qualityMeta = getGpsQualityMeta(gps.quality);

  const aspectStyle: React.CSSProperties = useMemo(() => {
    if (settings.aspectRatio === 'full') return { width: '100%', height: '100%' };
    if (settings.aspectRatio === '1:1') return { aspectRatio: '1 / 1' };
    if (settings.aspectRatio === '16:9') {
      return { aspectRatio: isLandscape ? '16 / 9' : '9 / 16' };
    }
    return { aspectRatio: isLandscape ? '4 / 3' : '3 / 4' };
  }, [isLandscape, settings.aspectRatio]);

  const previewTransform = useMemo(() => {
    const mirror = camera.facingMode === 'user' ? 'scaleX(-1)' : 'scaleX(1)';
    const zoomScale = camera.digitalZoomFactor > 1 ? `scale(${camera.digitalZoomFactor})` : '';
    return `${mirror} ${zoomScale} translateZ(0)`.trim();
  }, [camera.digitalZoomFactor, camera.facingMode]);

  const latestPhoto = gallery[0] ?? null;

  return (
    <div
      className={`relative flex h-full w-full overflow-hidden bg-[#090B0E] text-[#F4F7F6] ${
        isLandscape ? 'flex-row' : 'flex-col'
      }`}
    >
      {/* Screen Flash Effect */}
      {flashTrigger > 0 && (
        <div
          key={flashTrigger}
          className="animate-screen-flash pointer-events-none fixed inset-0 z-[90] bg-white"
        />
      )}

      {/* Offline Banner */}
      {!isOnline && (
        <div className="fixed left-1/2 top-14 z-40 flex -translate-x-1/2 items-center gap-1.5 rounded-full border border-yellow-400/40 bg-[#11151B]/95 px-3 py-1 text-[11px] font-medium text-yellow-200 shadow-lg backdrop-blur-md">
          <WifiOff className="h-3.5 w-3.5" />
          <span>Mode Luring — Peta grafis cadangan aktif</span>
        </div>
      )}

      {/* Main Column (Top Bar + Viewfinder) */}
      <div className="relative flex min-h-0 flex-1 flex-col overflow-hidden">
        {/* Compact Top Bar */}
        <header className="pt-safe z-20 flex items-center justify-between gap-2 border-b border-white/10 bg-[#090B0E]/96 px-2.5 pb-2">
          <div className="flex min-w-0 items-center gap-2">
            <span className="text-sm font-bold tracking-tight text-white whitespace-nowrap shrink-0">
              MpapCam
            </span>
            <button
              type="button"
              onClick={async () => {
                await refreshLocation();
                pushToast('info', 'Memperbarui GPS', 'Mencari akurasi satelit terbaik...');
              }}
              className="flex min-h-[34px] items-center gap-1.5 rounded-xl border border-white/10 bg-white/5 px-2 text-[11px] font-mono-tabular whitespace-nowrap shrink-0"
              title="Segarkan lokasi GPS"
            >
              <span
                className="inline-block h-2 w-2 rounded-full shrink-0"
                style={{ backgroundColor: qualityMeta.dotHex }}
              />
              <span className={qualityMeta.colorClass}>{qualityMeta.label}</span>
              {gps.accuracy !== null && (
                <span className="text-zinc-300">±{Math.round(gps.accuracy)}m</span>
              )}
              <RefreshCw
                className={`h-3 w-3 text-zinc-400 ${geocode.isLoading ? 'animate-spin' : ''}`}
              />
            </button>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            {!isInstalled && (isInstallable || isIOS) && (
              <button
                type="button"
                onClick={handleInstallClick}
                className="flex h-9 items-center gap-1 rounded-xl bg-emerald-400 px-2.5 text-[11px] font-bold text-[#052E1E] whitespace-nowrap"
                aria-label="Instal aplikasi"
              >
                <Download className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Instal</span>
              </button>
            )}
            <button
              type="button"
              onClick={camera.toggleTorch}
              className={`flex h-9 w-9 items-center justify-center rounded-xl border transition ${
                camera.torchOn
                  ? 'border-emerald-300 bg-emerald-400 text-[#052E1E]'
                  : 'border-white/10 bg-white/5 text-zinc-200'
              }`}
              aria-label="Toggle flash/torch"
            >
              {camera.torchOn ? (
                <Flashlight className="h-4 w-4" />
              ) : (
                <FlashlightOff className="h-4 w-4" />
              )}
            </button>
            <button
              type="button"
              onClick={() => updateSettings({ showGrid: !settings.showGrid })}
              className={`flex h-9 w-9 items-center justify-center rounded-xl border transition ${
                settings.showGrid
                  ? 'border-emerald-300/60 bg-emerald-400/20 text-emerald-300'
                  : 'border-white/10 bg-white/5 text-zinc-300'
              }`}
              aria-label="Toggle grid kamera"
            >
              <Grid3x3 className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={handleToggleFullscreen}
              className="flex h-9 w-9 items-center justify-center rounded-xl border border-white/10 bg-white/5 text-zinc-200"
              aria-label="Toggle layar penuh"
            >
              {isFullscreen ? (
                <Minimize2 className="h-4 w-4" />
              ) : (
                <Maximize2 className="h-4 w-4" />
              )}
            </button>
            <button
              type="button"
              onClick={() => setInfoModal({ open: true, mode: 'about' })}
              className="flex h-9 w-9 items-center justify-center rounded-xl border border-white/10 bg-white/5 text-zinc-200"
              aria-label="Info pengembang"
            >
              <Info className="h-4 w-4" />
            </button>
          </div>
        </header>

        {/* Camera Viewfinder Stage */}
        <main className="relative flex min-h-0 flex-1 items-center justify-center overflow-hidden bg-black p-0 sm:p-2">
          <div
            ref={viewfinderRef}
            style={aspectStyle}
            className={`relative overflow-hidden bg-[#0D1117] shadow-2xl ${
              settings.aspectRatio === 'full'
                ? 'h-full w-full'
                : 'max-h-full max-w-full w-full sm:rounded-2xl sm:border sm:border-white/10'
            }`}
          >
            {/* Real-time Video Stream (GPU-accelerated for smooth motion) */}
            <video
              ref={camera.videoRef}
              playsInline
              muted
              autoPlay
              style={{ transform: previewTransform, willChange: 'transform' }}
              className="h-full w-full object-cover"
            />

            {/* Rule of Thirds Grid */}
            {settings.showGrid && camera.isReady && (
              <div className="pointer-events-none absolute inset-0 z-[5]">
                <div className="absolute left-1/3 top-0 bottom-0 w-px bg-white/20" />
                <div className="absolute left-2/3 top-0 bottom-0 w-px bg-white/20" />
                <div className="absolute top-1/3 left-0 right-0 h-px bg-white/20" />
                <div className="absolute top-2/3 left-0 right-0 h-px bg-white/20" />
              </div>
            )}

            {/* Shot Frame Corner Brackets (Viewfinder only, not printed to JPG) */}
            {camera.isReady && (
              <div className="pointer-events-none absolute inset-2.5 z-[6]">
                <span className="absolute left-0 top-0 h-5 w-5 border-l-2 border-t-2 border-emerald-300/60 rounded-tl-md" />
                <span className="absolute right-0 top-0 h-5 w-5 border-r-2 border-t-2 border-emerald-300/60 rounded-tr-md" />
                <span className="absolute bottom-0 left-0 h-5 w-5 border-b-2 border-l-2 border-emerald-300/60 rounded-bl-md" />
                <span className="absolute bottom-0 right-0 h-5 w-5 border-b-2 border-r-2 border-emerald-300/60 rounded-br-md" />
              </div>
            )}

            {/* Vertical Right-Edge Watermark 'MpapCam' (small, bold, 50% transparent) */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute right-1.5 top-1/2 z-[12] -translate-y-1/2 flex items-center justify-center select-none"
            >
              <span
                className={`block origin-center -rotate-90 whitespace-nowrap font-bold tracking-[0.2em] text-[#F4F7F6]/50 drop-shadow-[0_1px_4px_rgba(0,0,0,0.85)] ${
                  isLandscape ? 'text-[10px]' : 'text-[10.5px]'
                }`}
              >
                MpapCam
              </span>
            </div>

            {/* WYSIWYG Live Geotagging Overlay */}
            <GeotagOverlay
              settings={settings}
              gps={gps}
              addressText={geocode.address}
              compassDeg={compassDeg}
              activePlot={activePlot}
              orientation={orientation}
            />

            {/* Camera Error / Permission Guidance Overlay */}
            {(camera.error || camera.isStarting) && (
              <div className="absolute inset-0 z-20 flex items-center justify-center bg-[#090B0E]/92 p-5 text-center backdrop-blur-sm">
                {camera.isStarting ? (
                  <div className="space-y-3">
                    <div className="mx-auto h-10 w-10 animate-spin rounded-full border-2 border-emerald-400/25 border-t-emerald-400" />
                    <p className="text-sm font-semibold text-white">Membuka kamera...</p>
                  </div>
                ) : (
                  <div className="max-w-xs space-y-3">
                    <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-red-500/15 text-red-300">
                      <Camera className="h-6 w-6" />
                    </div>
                    <h3 className="text-sm font-bold text-white">
                      {camera.insecureContext
                        ? 'Diperlukan Koneksi HTTPS'
                        : camera.permissionDenied
                        ? 'Izin Kamera Ditolak'
                        : 'Kamera Tidak Dapat Diakses'}
                    </h3>
                    <p className="text-xs text-zinc-300 leading-relaxed">{camera.error}</p>
                    <div className="flex flex-col gap-2 pt-1">
                      <button
                        type="button"
                        onClick={camera.retryCamera}
                        className="min-h-[44px] w-full rounded-xl bg-emerald-400 text-xs font-bold text-[#052E1E]"
                      >
                        Minta Izin Kamera Ulang
                      </button>
                      <button
                        type="button"
                        onClick={retryWatch}
                        className="min-h-[40px] w-full rounded-xl border border-white/15 bg-white/5 text-xs font-semibold text-white"
                      >
                        Minta Izin GPS Ulang
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* GPS Permission Banner */}
            {gps.permissionDenied && !camera.error && (
              <div className="absolute left-3 right-3 top-3 z-20 flex items-center justify-between gap-2 rounded-2xl border border-red-400/45 bg-[#11151B]/95 px-3 py-2 backdrop-blur-md">
                <div className="flex items-center gap-2 min-w-0">
                  <MapPin className="h-4 w-4 text-red-400 shrink-0" />
                  <p className="text-[11px] text-red-100 truncate">
                    Izin GPS ditolak — koordinat EXIF tidak tersedia
                  </p>
                </div>
                <button
                  type="button"
                  onClick={refreshLocation}
                  className="shrink-0 rounded-lg bg-emerald-400 px-2.5 py-1.5 text-[11px] font-bold text-[#052E1E]"
                >
                  Izinkan
                </button>
              </div>
            )}
          </div>
        </main>
      </div>

      {/* Camera Control Deck (Bottom in Portrait, Right Rail in Landscape) */}
      <footer
        className={`z-20 border-white/10 bg-[#090B0E] ${
          isLandscape
            ? 'pr-safe no-scrollbar flex w-[112px] shrink-0 flex-col items-center justify-between gap-2 overflow-y-auto border-l py-2.5 px-2'
            : 'pb-safe flex flex-col gap-2 border-t px-3 pt-2'
        }`}
      >
        {/* Zoom Selector (Normal 1× / 2×) + Zoom Slider */}
        <div
          className={`flex items-center gap-1.5 ${
            isLandscape ? 'flex-col' : 'justify-center'
          }`}
        >
          <div
            className={`flex items-center gap-1 rounded-2xl border border-white/10 bg-[#11151B] p-1 ${
              isLandscape ? 'flex-col' : 'flex-row'
            }`}
          >
            <button
              type="button"
              onClick={() => camera.applyZoom(1)}
              className={`min-h-[34px] min-w-[44px] rounded-xl px-2 text-[11px] font-mono-tabular font-bold transition ${
                camera.zoom <= 1.25
                  ? 'bg-emerald-400 text-[#052E1E]'
                  : 'text-zinc-200 hover:bg-white/5'
              }`}
              title="Mode Normal 1×"
            >
              1×
            </button>
            <button
              type="button"
              onClick={() => camera.applyZoom(2)}
              className={`min-h-[34px] min-w-[44px] rounded-xl px-2 text-[11px] font-mono-tabular font-bold transition ${
                camera.zoom >= 1.8
                  ? 'bg-emerald-400 text-[#052E1E]'
                  : 'text-zinc-200 hover:bg-white/5'
              }`}
              title="Zoom 2×"
            >
              2×
            </button>
            <button
              type="button"
              onClick={() => setShowZoomSlider((s) => !s)}
              className={`min-h-[34px] min-w-[40px] rounded-xl px-2 text-[10.5px] font-mono-tabular font-semibold transition ${
                showZoomSlider ? 'bg-white/15 text-emerald-300' : 'text-zinc-400'
              }`}
              title="Atur zoom halus"
            >
              {camera.zoom.toFixed(1)}×
            </button>
          </div>

          {!isLandscape && (
            <button
              type="button"
              onClick={() => setMeasureOpen(true)}
              className="flex min-h-[42px] items-center gap-1.5 rounded-2xl border border-emerald-400/50 bg-emerald-400/15 px-3 text-[11px] font-bold text-emerald-300 whitespace-nowrap"
            >
              <Ruler className="h-3.5 w-3.5" />
              <span>Ukur Lahan</span>
            </button>
          )}
        </div>

        {/* Optional Zoom Slider */}
        {showZoomSlider && !isLandscape && (
          <div className="mx-auto flex w-full max-w-xs items-center gap-3 px-2 py-0.5">
            <Zap className="h-3.5 w-3.5 text-emerald-300 shrink-0" />
            <input
              type="range"
              min={1}
              max={camera.caps.zoomSupported ? Math.min(camera.caps.maxZoom, 8) : 4}
              step={camera.caps.stepZoom || 0.1}
              value={Math.max(1, camera.zoom)}
              onChange={(e) => camera.applyZoom(Number(e.target.value))}
              className="mint-slider flex-1"
            />
            <span className="w-10 text-right text-[11px] font-mono-tabular text-emerald-300">
              {camera.zoom.toFixed(1)}×
            </span>
          </div>
        )}

        {/* Primary Shutter Row */}
        <div
          className={`flex items-center justify-between ${
            isLandscape ? 'flex-col gap-3' : 'w-full max-w-md mx-auto gap-2'
          }`}
        >
          {/* Gallery Thumbnail Button */}
          <button
            type="button"
            onClick={() => setGalleryOpen(true)}
            className="relative flex h-12 w-12 items-center justify-center overflow-hidden rounded-2xl border border-white/20 bg-[#11151B] text-zinc-200 transition active:scale-95"
            aria-label="Buka galeri sesi"
          >
            {latestPhoto ? (
              <img
                src={latestPhoto.thumbnailUrl}
                alt="Foto terakhir"
                className="h-full w-full object-cover"
              />
            ) : (
              <ImageIcon className="h-5 w-5" />
            )}
            {gallery.length > 0 && (
              <span className="absolute right-0.5 top-0.5 rounded-md bg-emerald-400 px-1 text-[9px] font-mono-tabular font-bold text-[#052E1E]">
                {gallery.length}
              </span>
            )}
          </button>

          {/* Landscape Ukur Lahan shortcut */}
          {isLandscape && (
            <button
              type="button"
              onClick={() => setMeasureOpen(true)}
              className="flex h-11 w-11 items-center justify-center rounded-2xl border border-emerald-400/50 bg-emerald-400/20 text-emerald-300"
              aria-label="Ukur luas lahan"
            >
              <Ruler className="h-5 w-5" />
            </button>
          )}

          {/* Switch Front/Back Camera */}
          <button
            type="button"
            onClick={camera.switchCamera}
            className="flex h-11 w-11 items-center justify-center rounded-2xl border border-white/15 bg-white/10 text-white active:scale-95 transition"
            aria-label="Ganti kamera depan/belakang"
          >
            <SwitchCamera className="h-5 w-5" />
          </button>

          {/* Main Bright Mint Green Shutter Button */}
          <button
            type="button"
            onClick={handleCapture}
            disabled={isCapturing || !camera.isReady}
            className="group relative flex h-[70px] w-[70px] shrink-0 items-center justify-center rounded-full border-[3.5px] border-emerald-300 bg-[#090B0E]/60 p-1.5 shadow-[0_0_24px_rgba(52,211,153,0.35)] transition active:scale-95 disabled:opacity-50"
            aria-label="Ambil foto GPS"
          >
            <div className="flex h-full w-full items-center justify-center rounded-full bg-emerald-400 transition group-hover:bg-emerald-300">
              {isCapturing ? (
                <div className="h-5 w-5 animate-spin rounded-full border-2 border-[#052E1E]/30 border-t-[#052E1E]" />
              ) : (
                <Camera className="h-6 w-6 text-[#052E1E]" />
              )}
            </div>
          </button>

          {/* Settings / Overlay Button */}
          <button
            type="button"
            onClick={() => setSettingsOpen(true)}
            className="flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-300/95 text-[#052E1E] shadow-lg active:scale-95 transition"
            aria-label="Pengaturan & overlay"
          >
            <SlidersHorizontal className="h-5 w-5" />
          </button>
        </div>
      </footer>

      {/* Modals & Drawers */}
      <SettingsSheet
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        settings={settings}
        onUpdate={updateSettings}
        onToggleShow={toggleShow}
        onResetDefaults={handleResetDefaults}
        folderName={dirHandle?.name ?? null}
        onPickFolder={handlePickFolder}
        onClearFolder={handleClearFolder}
        isInstallable={isInstallable}
        isInstalled={isInstalled}
        isIOS={isIOS}
        onInstallPWA={handleInstallClick}
        onShowIOSGuide={() => setInfoModal({ open: true, mode: 'ios' })}
        onToast={pushToast}
        orientation={orientation}
      />

      <LandMeasureModal
        open={measureOpen}
        onClose={() => setMeasureOpen(false)}
        gps={gps}
        mapProvider={settings.mapProvider}
        onChangeMapProvider={(p) => updateSettings({ mapProvider: p })}
        savedPlots={savedPlots}
        activePlotId={settings.activePlotId}
        onSavePlot={handleSavePlot}
        onDeletePlot={handleDeletePlot}
        onSelectActivePlot={(id) => updateSettings({ activePlotId: id })}
        onRefreshGps={refreshLocation}
        onToast={pushToast}
        saveFolderName={settings.saveFolderName}
      />

      <GalleryModal
        open={galleryOpen}
        onClose={() => setGalleryOpen(false)}
        photos={gallery}
        onPreview={(photo) => setPreviewState({ photo, isNewCapture: false })}
        onDownload={handleDownloadPhoto}
        onShare={handleSharePhoto}
        onDelete={handleDeletePhoto}
      />

      <PhotoPreviewModal
        photo={previewState.photo}
        isNewCapture={previewState.isNewCapture}
        onClose={() => setPreviewState({ photo: null, isNewCapture: false })}
        onDownload={handleDownloadPhoto}
        onShare={handleSharePhoto}
        onDelete={handleDeletePhoto}
      />

      <InfoModal
        open={infoModal.open}
        mode={infoModal.mode}
        onClose={() => setInfoModal((s) => ({ ...s, open: false }))}
        isInstallable={isInstallable}
        onRequestInstall={handleInstallClick}
      />

      <ToastHost toasts={toasts} onDismiss={dismissToast} />
    </div>
  );
}
