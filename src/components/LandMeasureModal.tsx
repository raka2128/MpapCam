import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  Compass,
  Crop,
  Download,
  FileJson,
  Layers,
  MapPin,
  Minus,
  Plus,
  RotateCcw,
  Save,
  Share2,
  Trash2,
  Undo2,
  X,
} from 'lucide-react';
import type { GpsReading, LandPoint, MapProvider, SavedLandPlot } from '../types';
import { saveBlobSmart, shareBlobFile, triggerBrowserDownload } from '../utils/fileSave';
import { formatFileSize, getGpsQualityMeta } from '../utils/geo';
import {
  computeBestFitZoom,
  drawLocationPin,
  drawPolygonOverlayOnMap,
  drawProceduralFallbackMap,
  fetchTileImage,
  latLngToWorldPixel,
  renderCroppedPlotImage,
} from '../utils/mapCanvas';
import {
  buildPlotGeoJson,
  calculatePolygonMetrics,
  formatAreaBata,
  formatAreaHa,
  formatAreaM2,
  formatPerimeter,
} from '../utils/polygon';

interface LandMeasureModalProps {
  open: boolean;
  onClose: () => void;
  gps: GpsReading;
  mapProvider: MapProvider;
  onChangeMapProvider: (p: MapProvider) => void;
  savedPlots: SavedLandPlot[];
  activePlotId: string | null;
  onSavePlot: (plot: SavedLandPlot) => void;
  onDeletePlot: (id: string) => void;
  onSelectActivePlot: (id: string | null) => void;
  onRefreshGps: () => void;
  onToast: (type: 'info' | 'success' | 'warning' | 'error', title: string, message?: string) => void;
  saveFolderName?: string;
}

export const LandMeasureModal: React.FC<LandMeasureModalProps> = ({
  open,
  onClose,
  gps,
  mapProvider,
  onChangeMapProvider,
  savedPlots,
  activePlotId,
  onSavePlot,
  onDeletePlot,
  onSelectActivePlot,
  onRefreshGps,
  onToast,
  saveFolderName = 'MpapCam',
}) => {
  const [tab, setTab] = useState<'ukur' | 'tersimpan'>('ukur');
  const [draftPoints, setDraftPoints] = useState<LandPoint[]>([]);
  const [draftClosed, setDraftClosed] = useState(false);
  const [cropPreviewMode, setCropPreviewMode] = useState(false);
  const [plotName, setPlotName] = useState('');
  const [plotNote, setPlotNote] = useState('');
  const [zoom, setZoom] = useState(18);
  const [center, setCenter] = useState<{ lat: number; lng: number }>({
    lat: gps.latitude ?? -6.8586,
    lng: gps.longitude ?? 107.9219,
  });
  const [hasCenteredGps, setHasCenteredGps] = useState(false);
  const [isExportingCrop, setIsExportingCrop] = useState(false);
  const [viewingPlotId, setViewingPlotId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [croppedPreview, setCroppedPreview] = useState<{
    blob: Blob;
    dataUrl: string;
    fileName: string;
    width: number;
    height: number;
    plotName: string;
  } | null>(null);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const dragRef = useRef<{ active: boolean; x: number; y: number; lat: number; lng: number } | null>(
    null
  );

  // Auto-center once GPS lock arrives
  useEffect(() => {
    if (open && gps.latitude !== null && gps.longitude !== null && !hasCenteredGps) {
      setCenter({ lat: gps.latitude, lng: gps.longitude });
      setHasCenteredGps(true);
    }
  }, [gps.latitude, gps.longitude, hasCenteredGps, open]);

  const viewingPlot = useMemo(
    () => savedPlots.find((p) => p.id === viewingPlotId) ?? null,
    [savedPlots, viewingPlotId]
  );

  const activePoints = viewingPlot ? viewingPlot.points : draftPoints;
  const activeClosed = viewingPlot ? viewingPlot.closed : draftClosed;

  const metrics = useMemo(
    () => calculatePolygonMetrics(activePoints, activeClosed),
    [activePoints, activeClosed]
  );

  const qualityMeta = getGpsQualityMeta(gps.quality);

  const drawMap = useCallback(async () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.round(rect.width * dpr);
    const h = Math.round(rect.height * dpr);
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }

    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.save();
    ctx.scale(dpr, dpr);

    const vw = rect.width;
    const vh = rect.height;
    const centerWorld = latLngToWorldPixel(center.lat, center.lng, zoom);
    const topLeftX = centerWorld.x - vw / 2;
    const topLeftY = centerWorld.y - vh / 2;

    // Render base fallback or clear dark canvas
    drawProceduralFallbackMap(ctx, vw, vh, center.lat, center.lng, mapProvider);

    const tileSize = 256;
    const startX = Math.floor(topLeftX / tileSize);
    const endX = Math.floor((topLeftX + vw) / tileSize);
    const startY = Math.floor(topLeftY / tileSize);
    const endY = Math.floor((topLeftY + vh) / tileSize);

    const buffer = document.createElement('canvas');
    buffer.width = vw;
    buffer.height = vh;
    const bctx = buffer.getContext('2d');
    if (bctx) {
      drawProceduralFallbackMap(bctx, vw, vh, center.lat, center.lng, mapProvider);
      const jobs: Promise<void>[] = [];
      for (let tx = startX; tx <= endX; tx++) {
        for (let ty = startY; ty <= endY; ty++) {
          jobs.push(
            fetchTileImage(mapProvider, zoom, tx, ty).then((img) => {
              if (img) {
                bctx.drawImage(
                  img,
                  tx * tileSize - topLeftX,
                  ty * tileSize - topLeftY,
                  tileSize,
                  tileSize
                );
              }
            })
          );
        }
      }
      await Promise.all(jobs);

      if (cropPreviewMode && activePoints.length >= 3) {
        // Darkened background + clipped polygon spotlight
        ctx.drawImage(buffer, 0, 0);
        ctx.fillStyle = 'rgba(9, 11, 14, 0.78)';
        ctx.fillRect(0, 0, vw, vh);

        ctx.save();
        ctx.beginPath();
        activePoints.forEach((p, idx) => {
          const wp = latLngToWorldPixel(p.lat, p.lng, zoom);
          const px = vw / 2 + (wp.x - centerWorld.x);
          const py = vh / 2 + (wp.y - centerWorld.y);
          if (idx === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        });
        ctx.closePath();
        ctx.clip();
        ctx.drawImage(buffer, 0, 0);
        ctx.restore();
      } else {
        ctx.drawImage(buffer, 0, 0);
      }
    }

    // Draw saved plots softly in background
    savedPlots.forEach((sp) => {
      if (sp.id === viewingPlotId) return;
      if (sp.points.length >= 2) {
        ctx.save();
        ctx.globalAlpha = 0.45;
        drawPolygonOverlayOnMap(
          ctx,
          sp.points,
          sp.closed,
          centerWorld.x,
          centerWorld.y,
          zoom,
          vw,
          vh,
          false
        );
        ctx.restore();
      }
    });

    // Draw active draft or viewing polygon
    if (activePoints.length > 0) {
      drawPolygonOverlayOnMap(
        ctx,
        activePoints,
        activeClosed,
        centerWorld.x,
        centerWorld.y,
        zoom,
        vw,
        vh,
        true
      );
    }

    // Draw real-time GPS location pin
    if (gps.latitude !== null && gps.longitude !== null) {
      const userWp = latLngToWorldPixel(gps.latitude, gps.longitude, zoom);
      const px = vw / 2 + (userWp.x - centerWorld.x);
      const py = vh / 2 + (userWp.y - centerWorld.y);
      drawLocationPin(ctx, px, py, 1);
    }

    ctx.restore();
  }, [
    activeClosed,
    activePoints,
    center.lat,
    center.lng,
    cropPreviewMode,
    gps.latitude,
    gps.longitude,
    mapProvider,
    savedPlots,
    viewingPlotId,
    zoom,
  ]);

  useEffect(() => {
    if (!open || tab !== 'ukur') return;
    drawMap();
  }, [drawMap, open, tab]);

  if (!open) return null;

  const ensureGpsPoint = (): LandPoint | null => {
    if (gps.latitude === null || gps.longitude === null) {
      onToast('warning', 'Sinyal GPS belum siap', 'Tunggu indikator GPS aktif lalu tekan ulang.');
      onRefreshGps();
      return null;
    }
    return {
      id: `pt_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      lat: gps.latitude,
      lng: gps.longitude,
      alt: gps.altitude,
      accuracy: gps.accuracy,
      timestamp: Date.now(),
    };
  };

  const handleSetStartPoint = () => {
    const pt = ensureGpsPoint();
    if (!pt) return;
    setViewingPlotId(null);
    setDraftPoints([pt]);
    setDraftClosed(false);
    setCropPreviewMode(false);
    setCenter({ lat: pt.lat, lng: pt.lng });
    onToast('success', 'Titik Awal (P1) terkunci', `${pt.lat.toFixed(6)}, ${pt.lng.toFixed(6)}`);
  };

  const handleAddNextPoint = () => {
    const pt = ensureGpsPoint();
    if (!pt) return;
    setViewingPlotId(null);
    setDraftPoints((prev) => [...prev, pt]);
    setDraftClosed(false);
    setCenter({ lat: pt.lat, lng: pt.lng });
    onToast(
      'success',
      `Titik P${draftPoints.length + 1} ditambahkan`,
      `Akurasi ±${pt.accuracy !== null ? Math.round(pt.accuracy) : '--'} m`
    );
  };

  const handleClosePolygon = () => {
    if (draftPoints.length < 2) {
      onToast('warning', 'Minimal 3 titik diperlukan', 'Tambahkan minimal satu titik lagi sebelum menutup bidang.');
      return;
    }
    // Option: include current GPS as final closing vertex if user hasn't already added >= 3
    let finalPoints = draftPoints;
    if (draftPoints.length === 2) {
      const pt = ensureGpsPoint();
      if (!pt) return;
      finalPoints = [...draftPoints, pt];
      setDraftPoints(finalPoints);
    }
    setDraftClosed(true);
    const m = calculatePolygonMetrics(finalPoints, true);
    if (m.centroid) setCenter(m.centroid);
    onToast(
      'success',
      'Bidang luas tertutup',
      `${formatAreaM2(m.areaM2)} · ${formatAreaBata(m.areaBata)} · ${formatAreaHa(m.areaHectares)}`
    );
  };

  const handleUndo = () => {
    if (draftClosed) {
      setDraftClosed(false);
      return;
    }
    setDraftPoints((prev) => prev.slice(0, -1));
  };

  const handleResetDraft = () => {
    setViewingPlotId(null);
    setDraftPoints([]);
    setDraftClosed(false);
    setCropPreviewMode(false);
    setPlotName('');
    setPlotNote('');
  };

  const buildCurrentPlotObject = (): SavedLandPlot | null => {
    if (viewingPlot) return viewingPlot;
    if (draftPoints.length < 3) return null;
    const now = Date.now();
    const defaultName = `Bidang Lahan ${savedPlots.length + 1}`;
    return {
      id: `plot_${now}_${Math.random().toString(36).slice(2, 6)}`,
      name: plotName.trim() || defaultName,
      note: plotNote.trim(),
      points: draftPoints,
      closed: draftClosed || draftPoints.length >= 3,
      metrics: calculatePolygonMetrics(draftPoints, true),
      mapProvider,
      createdAt: now,
      updatedAt: now,
    };
  };

  const handleSaveToMap = () => {
    const plot = buildCurrentPlotObject();
    if (!plot) {
      onToast('warning', 'Bidang belum lengkap', 'Buat minimal 3 titik koordinat lalu tutup bidang.');
      return;
    }
    onSavePlot(plot);
    onSelectActivePlot(plot.id);
    setViewingPlotId(plot.id);
    setDraftClosed(true);
    onToast('success', 'Bidang tersimpan ke peta', `${plot.name} (${formatAreaBata(plot.metrics.areaBata)})`);
  };

  const handleExportJson = (plotOverride?: SavedLandPlot) => {
    const plot = plotOverride || buildCurrentPlotObject();
    if (!plot) {
      onToast('warning', 'Belum ada data bidang', 'Tambahkan minimal 3 titik koordinat terlebih dahulu.');
      return;
    }
    const json = buildPlotGeoJson(plot);
    const blob = new Blob([json], { type: 'application/geo+json;charset=utf-8' });
    const safeName = plot.name.replace(/[^a-zA-Z0-9_-]+/g, '_').slice(0, 40) || 'Bidang';
    triggerBrowserDownload(blob, `MpapCam_Bidang_${safeName}.geojson.json`);
    onToast('success', 'File JSON diekspor', `GeoJSON ${plot.name} siap digunakan.`);
  };

  const handleExportCroppedImage = async (plotOverride?: SavedLandPlot) => {
    const plot = plotOverride || buildCurrentPlotObject();
    if (!plot || plot.points.length < 3) {
      onToast(
        'warning',
        'Minimal 3 titik diperlukan',
        'Tutup bidang ukur terlebih dahulu untuk memotong peta.'
      );
      return;
    }

    const shouldAutoSave = !plotOverride && !viewingPlot;
    setIsExportingCrop(true);
    try {
      if (shouldAutoSave) {
        onSavePlot(plot);
        onSelectActivePlot(plot.id);
        setViewingPlotId(plot.id);
        setDraftClosed(true);
        setCropPreviewMode(true);
      }
      const result = await renderCroppedPlotImage(plot, mapProvider);
      setCroppedPreview({
        ...result,
        plotName: plot.name,
      });
      onToast(
        'success',
        shouldAutoSave ? 'Poligon tersimpan & PNG siap' : 'Gambar PNG bidang siap ditampilkan',
        result.fileName
      );
    } catch (err) {
      onToast('error', 'Gagal memotong bidang', err instanceof Error ? err.message : undefined);
    } finally {
      setIsExportingCrop(false);
    }
  };

  const handleOpenSavedPlot = (plot: SavedLandPlot) => {
    setViewingPlotId(plot.id);
    setTab('ukur');
    setCropPreviewMode(true);
    if (plot.metrics.centroid) setCenter(plot.metrics.centroid);
    if (plot.metrics.bounds) {
      setZoom(computeBestFitZoom(plot.metrics.bounds, 260, 260, 13, 19));
    }
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    dragRef.current = {
      active: true,
      x: e.clientX,
      y: e.clientY,
      lat: center.lat,
      lng: center.lng,
    };
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!dragRef.current?.active) return;
    const dx = e.clientX - dragRef.current.x;
    const dy = e.clientY - dragRef.current.y;
    const wp = latLngToWorldPixel(dragRef.current.lat, dragRef.current.lng, zoom);
    const scale = 256 * 2 ** zoom;
    const nextLng = ((wp.x - dx) / scale) * 360 - 180;
    const n = Math.PI - (2 * Math.PI * (wp.y - dy)) / scale;
    const nextLat = (180 / Math.PI) * Math.atan(0.5 * (Math.exp(n) - Math.exp(-n)));
    setCenter({ lat: Math.max(-85, Math.min(85, nextLat)), lng: nextLng });
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (dragRef.current) {
      dragRef.current.active = false;
      try {
        e.currentTarget.releasePointerCapture(e.pointerId);
      } catch {
        // ignore
      }
    }
  };

  const hasValidPolygon = activePoints.length >= 3;

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-[#090B0E] text-[#F4F7F6]">
      {/* Header */}
      <div className="pt-safe flex items-center justify-between gap-2 border-b border-white/10 bg-[#11151B]/95 px-3 pb-2.5 backdrop-blur-md">
        <div className="min-w-0">
          <h2 className="text-sm font-bold text-white truncate">Ukur Bidang Luas Lahan</h2>
          <p className="text-[10.5px] font-mono-tabular text-zinc-400 truncate">
            GPS <span className={qualityMeta.colorClass}>{qualityMeta.label}</span> ·{' '}
            {gps.accuracy !== null ? `±${Math.round(gps.accuracy)}m` : 'Mencari'}
          </p>
        </div>

        <div className="flex items-center gap-1.5">
          <div className="flex rounded-xl bg-black/40 p-0.5 border border-white/10">
            <button
              type="button"
              onClick={() => setTab('ukur')}
              className={`rounded-lg px-2.5 py-1.5 text-[11px] font-semibold transition ${
                tab === 'ukur'
                  ? 'bg-emerald-400 text-[#052E1E]'
                  : 'text-zinc-300 hover:text-white'
              }`}
            >
              Peta Ukur
            </button>
            <button
              type="button"
              onClick={() => setTab('tersimpan')}
              className={`rounded-lg px-2.5 py-1.5 text-[11px] font-semibold transition ${
                tab === 'tersimpan'
                  ? 'bg-emerald-400 text-[#052E1E]'
                  : 'text-zinc-300 hover:text-white'
              }`}
            >
              Tersimpan ({savedPlots.length})
            </button>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-10 w-10 items-center justify-center rounded-xl border border-white/10 bg-white/5 text-zinc-200 hover:bg-white/10"
            aria-label="Tutup peta ukur"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
      </div>

      {tab === 'ukur' ? (
        <div className="flex flex-1 flex-col overflow-hidden md:flex-row">
          {/* Interactive Map Canvas */}
          <div className="relative flex-1 min-h-[260px] bg-[#0D1117]">
            <canvas
              ref={canvasRef}
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              onPointerCancel={handlePointerUp}
              className="h-full w-full touch-none cursor-grab active:cursor-grabbing"
            />

            {/* Floating Map Layer & Zoom Controls */}
            <div className="absolute right-2.5 top-2.5 flex flex-col gap-1.5">
              <button
                type="button"
                onClick={() => onChangeMapProvider(mapProvider === 'esri' ? 'osm' : 'esri')}
                className="flex h-10 items-center gap-1.5 rounded-xl border border-white/15 bg-[#090B0E]/85 px-2.5 text-[11px] font-semibold text-white backdrop-blur-md"
                title="Ganti lapisan peta"
              >
                <Layers className="h-3.5 w-3.5 text-emerald-300" />
                {mapProvider === 'esri' ? 'Satelit' : 'OSM'}
              </button>
              <button
                type="button"
                onClick={() => {
                  if (gps.latitude !== null && gps.longitude !== null) {
                    setCenter({ lat: gps.latitude, lng: gps.longitude });
                  } else {
                    onRefreshGps();
                  }
                }}
                className="flex h-10 w-10 items-center justify-center self-end rounded-xl border border-white/15 bg-[#090B0E]/85 text-emerald-300 backdrop-blur-md"
                aria-label="Pusatkan ke lokasi GPS"
              >
                <Compass className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => setZoom((z) => Math.min(19, z + 1))}
                className="flex h-10 w-10 items-center justify-center self-end rounded-xl border border-white/15 bg-[#090B0E]/85 text-white backdrop-blur-md"
                aria-label="Perbesar peta"
              >
                <Plus className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => setZoom((z) => Math.max(12, z - 1))}
                className="flex h-10 w-10 items-center justify-center self-end rounded-xl border border-white/15 bg-[#090B0E]/85 text-white backdrop-blur-md"
                aria-label="Perkecil peta"
              >
                <Minus className="h-4 w-4" />
              </button>
              {hasValidPolygon && (
                <button
                  type="button"
                  onClick={() => setCropPreviewMode((c) => !c)}
                  className={`flex h-10 items-center justify-center gap-1 self-end rounded-xl border px-2.5 text-[11px] font-semibold backdrop-blur-md ${
                    cropPreviewMode
                      ? 'border-emerald-300 bg-emerald-400 text-[#052E1E]'
                      : 'border-white/15 bg-[#090B0E]/85 text-white'
                  }`}
                  title="Tampilkan potongan bidang ukur"
                >
                  <Crop className="h-3.5 w-3.5" />
                  <span>{cropPreviewMode ? 'Dipotong' : 'Potong'}</span>
                </button>
              )}
            </div>

            {/* Active viewing badge */}
            {viewingPlot && (
              <div className="absolute left-2.5 top-2.5 rounded-xl border border-emerald-300/40 bg-[#090B0E]/88 px-3 py-1.5 backdrop-blur-md">
                <p className="text-[11px] font-semibold text-emerald-300">{viewingPlot.name}</p>
                <p className="text-[10px] text-zinc-300">Menampilkan bidang tersimpan</p>
              </div>
            )}

            {/* Point count & live coord */}
            <div className="absolute bottom-2.5 left-2.5 rounded-xl border border-white/10 bg-[#090B0E]/85 px-2.5 py-1 text-[10px] font-mono-tabular text-zinc-200 backdrop-blur-md">
              {activePoints.length} titik · Zoom {zoom} ·{' '}
              {gps.latitude !== null && gps.longitude !== null
                ? `${gps.latitude.toFixed(5)}, ${gps.longitude.toFixed(5)}`
                : 'GPS mencari...'}
            </div>
          </div>

          {/* Measurement Control Panel */}
          <div className="pb-safe flex flex-col gap-2.5 border-t border-white/10 bg-[#11151B] p-3 md:w-[340px] md:border-l md:border-t-0 md:overflow-y-auto">
            {/* Metrics Summary Grid */}
            <div className="grid grid-cols-2 gap-2 rounded-2xl border border-white/10 bg-[#090B0E]/80 p-2.5">
              <div>
                <p className="text-[10px] text-zinc-400">Luas (Meter Persegi)</p>
                <p className="font-mono-tabular text-sm font-bold text-emerald-300">
                  {formatAreaM2(metrics.areaM2)}
                </p>
              </div>
              <div>
                <p className="text-[10px] text-zinc-400">Bata / Tumbak (14 m²)</p>
                <p className="font-mono-tabular text-sm font-bold text-white">
                  {formatAreaBata(metrics.areaBata)}
                </p>
              </div>
              <div>
                <p className="text-[10px] text-zinc-400">Luas (Hektar)</p>
                <p className="font-mono-tabular text-xs font-semibold text-zinc-200">
                  {formatAreaHa(metrics.areaHectares)}
                </p>
              </div>
              <div>
                <p className="text-[10px] text-zinc-400">Keliling</p>
                <p className="font-mono-tabular text-xs font-semibold text-zinc-200">
                  {formatPerimeter(metrics.perimeterM)}
                </p>
              </div>
            </div>

            {/* Field Measurement Buttons (Bright Mint Green) */}
            {!viewingPlot && (
              <div className="grid grid-cols-3 gap-2">
                <button
                  type="button"
                  onClick={handleSetStartPoint}
                  className="flex min-h-[46px] flex-col items-center justify-center rounded-xl bg-emerald-400 px-2 py-2 text-[11px] font-bold text-[#052E1E] active:scale-[0.98] transition"
                >
                  <MapPin className="mb-0.5 h-4 w-4" />
                  <span>Titik Awal</span>
                </button>
                <button
                  type="button"
                  onClick={handleAddNextPoint}
                  disabled={draftPoints.length === 0 || draftClosed}
                  className="flex min-h-[46px] flex-col items-center justify-center rounded-xl bg-emerald-300 px-2 py-2 text-[11px] font-bold text-[#052E1E] disabled:opacity-40 active:scale-[0.98] transition"
                >
                  <Plus className="mb-0.5 h-4 w-4" />
                  <span>Titik +{draftPoints.length + 1}</span>
                </button>
                <button
                  type="button"
                  onClick={handleClosePolygon}
                  disabled={draftPoints.length < 2 || draftClosed}
                  className="flex min-h-[46px] flex-col items-center justify-center rounded-xl border border-emerald-300/60 bg-emerald-500/25 px-2 py-2 text-[11px] font-bold text-emerald-200 disabled:opacity-40 active:scale-[0.98] transition"
                >
                  <CheckCircle2 className="mb-0.5 h-4 w-4" />
                  <span>Tutup Bidang</span>
                </button>
              </div>
            )}

            {/* Undo / Reset */}
            <div className="flex items-center gap-2">
              {!viewingPlot ? (
                <>
                  <button
                    type="button"
                    onClick={handleUndo}
                    disabled={draftPoints.length === 0}
                    className="flex flex-1 min-h-[40px] items-center justify-center gap-1.5 rounded-xl border border-white/10 bg-white/5 text-xs font-medium text-zinc-200 disabled:opacity-40"
                  >
                    <Undo2 className="h-3.5 w-3.5" />
                    Urungkan
                  </button>
                  <button
                    type="button"
                    onClick={handleResetDraft}
                    disabled={draftPoints.length === 0}
                    className="flex flex-1 min-h-[40px] items-center justify-center gap-1.5 rounded-xl border border-white/10 bg-white/5 text-xs font-medium text-zinc-200 disabled:opacity-40"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    Mulai Baru
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  onClick={handleResetDraft}
                  className="flex flex-1 min-h-[40px] items-center justify-center gap-1.5 rounded-xl bg-emerald-400 text-xs font-bold text-[#052E1E]"
                >
                  <Plus className="h-4 w-4" />
                  Buat Pengukuran Baru
                </button>
              )}
            </div>

            {/* Name & Note input before saving */}
            {!viewingPlot && draftPoints.length >= 3 && (
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="text"
                  value={plotName}
                  onChange={(e) => setPlotName(e.target.value)}
                  placeholder="Nama bidang (cth: Sawah Blok A)"
                  className="rounded-xl border border-white/10 bg-[#090B0E] px-3 py-2 text-xs text-white placeholder:text-zinc-500 focus:border-emerald-400 focus:outline-none"
                />
                <input
                  type="text"
                  value={plotNote}
                  onChange={(e) => setPlotNote(e.target.value)}
                  placeholder="Catatan / pemilik"
                  className="rounded-xl border border-white/10 bg-[#090B0E] px-3 py-2 text-xs text-white placeholder:text-zinc-500 focus:border-emerald-400 focus:outline-none"
                />
              </div>
            )}

            {/* Save / Crop / Export JSON / Overlay */}
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={handleSaveToMap}
                disabled={!hasValidPolygon}
                className="flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl bg-emerald-400 px-3 text-xs font-bold text-[#052E1E] disabled:opacity-40"
              >
                <Save className="h-3.5 w-3.5" />
                Simpan ke Peta
              </button>
              <button
                type="button"
                onClick={() => handleExportCroppedImage()}
                disabled={!hasValidPolygon || isExportingCrop}
                className="flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl border border-emerald-300/40 bg-white/10 px-3 text-xs font-semibold text-white disabled:opacity-40"
              >
                <Download className="h-3.5 w-3.5 text-emerald-300" />
                {isExportingCrop ? 'Memotong...' : 'Potong PNG'}
              </button>
              <button
                type="button"
                onClick={() => handleExportJson()}
                disabled={!hasValidPolygon}
                className="flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3 text-xs font-semibold text-zinc-100 disabled:opacity-40"
              >
                <FileJson className="h-3.5 w-3.5 text-emerald-300" />
                Ekspor JSON
              </button>
              <button
                type="button"
                onClick={() => {
                  const plot = buildCurrentPlotObject();
                  if (!plot) {
                    onToast('warning', 'Bidang belum lengkap', 'Buat minimal 3 titik koordinat.');
                    return;
                  }
                  if (!viewingPlot) onSavePlot(plot);
                  onSelectActivePlot(plot.id);
                  onToast('success', 'Dipasang ke overlay kamera', plot.name);
                  onClose();
                }}
                disabled={!hasValidPolygon}
                className="flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3 text-xs font-semibold text-zinc-100 disabled:opacity-40"
              >
                <Crop className="h-3.5 w-3.5 text-emerald-300" />
                Pasang Overlay
              </button>
            </div>
          </div>
        </div>
      ) : (
        <div className="flex-1 overflow-y-auto p-3 space-y-2.5">
          {savedPlots.length === 0 ? (
            <div className="flex h-64 flex-col items-center justify-center rounded-2xl border border-white/10 bg-[#11151B] p-6 text-center">
              <MapPin className="h-8 w-8 text-emerald-400/70 mb-2" />
              <p className="text-sm font-semibold text-white">Belum ada bidang tersimpan</p>
              <p className="mt-1 text-xs text-zinc-400 max-w-xs">
                Gunakan tab Peta Ukur untuk mengambil titik awal, titik selanjutnya, dan menutup
                bidang poligon di lapangan.
              </p>
            </div>
          ) : (
            savedPlots.map((plot) => {
              const isActive = activePlotId === plot.id;
              return (
                <div
                  key={plot.id}
                  className={`rounded-2xl border p-3 ${
                    isActive
                      ? 'border-emerald-400/60 bg-emerald-500/10'
                      : 'border-white/10 bg-[#11151B]'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-white truncate">{plot.name}</p>
                      <p className="text-[11px] font-mono-tabular text-emerald-300 mt-0.5">
                        {formatAreaM2(plot.metrics.areaM2)} · {formatAreaBata(plot.metrics.areaBata)} ·{' '}
                        {formatAreaHa(plot.metrics.areaHectares)}
                      </p>
                      <p className="text-[10.5px] text-zinc-400 mt-0.5">
                        {plot.points.length} titik · Keliling {formatPerimeter(plot.metrics.perimeterM)}
                        {plot.note ? ` · ${plot.note}` : ''}
                      </p>
                    </div>
                    {isActive && (
                      <span className="shrink-0 text-[10px] font-semibold text-emerald-300">
                        Aktif di Kamera
                      </span>
                    )}
                  </div>

                  <div className="mt-3 grid grid-cols-4 gap-1.5">
                    <button
                      type="button"
                      onClick={() => handleOpenSavedPlot(plot)}
                      className="min-h-[38px] rounded-xl bg-emerald-400 text-[11px] font-bold text-[#052E1E]"
                    >
                      Lihat
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onSelectActivePlot(isActive ? null : plot.id);
                        onToast(
                          'success',
                          isActive ? 'Overlay poligon dilepas' : 'Overlay poligon aktif',
                          plot.name
                        );
                      }}
                      className="min-h-[38px] rounded-xl border border-white/15 bg-white/5 text-[11px] font-semibold text-white"
                    >
                      {isActive ? 'Lepas' : 'Overlay'}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleExportCroppedImage(plot)}
                      className="min-h-[38px] rounded-xl border border-white/15 bg-white/5 text-[11px] font-semibold text-white"
                    >
                      Potong
                    </button>
                    <button
                      type="button"
                      onClick={() => handleExportJson(plot)}
                      className="min-h-[38px] rounded-xl border border-white/15 bg-white/5 text-[11px] font-semibold text-white"
                    >
                      JSON
                    </button>
                  </div>

                  {confirmDeleteId === plot.id ? (
                    <div className="mt-2 flex items-center justify-between gap-2 rounded-xl border border-red-400/35 bg-red-500/10 px-3 py-2">
                      <span className="text-[11px] text-red-200">Hapus bidang ini?</span>
                      <div className="flex gap-1.5">
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="rounded-lg bg-white/10 px-2.5 py-1 text-[11px] font-medium text-white"
                        >
                          Batal
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            onDeletePlot(plot.id);
                            if (viewingPlotId === plot.id) setViewingPlotId(null);
                            setConfirmDeleteId(null);
                          }}
                          className="rounded-lg bg-red-500 px-2.5 py-1 text-[11px] font-bold text-white"
                        >
                          Hapus
                        </button>
                      </div>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(plot.id)}
                      className="mt-2 flex items-center gap-1 text-[11px] text-zinc-400 hover:text-red-300"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      Hapus bidang
                    </button>
                  )}
                </div>
              );
            })
          )}
        </div>
      )}

      {/* In-app Cropped Polygon PNG Preview Modal */}
      {croppedPreview && (
        <div className="fixed inset-0 z-[70] flex flex-col bg-[#090B0E] text-[#F4F7F6]">
          <div className="pt-safe flex items-center justify-between gap-2 border-b border-white/10 bg-[#11151B] px-3 pb-2.5">
            <div className="min-w-0">
              <h3 className="text-sm font-bold text-white truncate">
                Hasil Potong PNG · {croppedPreview.plotName}
              </h3>
              <p className="text-[10.5px] font-mono-tabular text-zinc-400 truncate">
                {croppedPreview.width} × {croppedPreview.height} px ·{' '}
                {formatFileSize(croppedPreview.blob.size)} · PNG
              </p>
            </div>
            <button
              type="button"
              onClick={() => setCroppedPreview(null)}
              className="flex h-10 w-10 items-center justify-center rounded-xl border border-white/10 bg-white/5 text-zinc-200"
              aria-label="Tutup hasil potong PNG"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          <div className="flex-1 overflow-y-auto p-3 flex flex-col items-center justify-center gap-2.5">
            <div className="w-full max-w-xl overflow-hidden rounded-2xl border border-emerald-400/35 bg-[#090B0E] shadow-2xl">
              <img
                src={croppedPreview.dataUrl}
                alt={croppedPreview.fileName}
                className="block w-full h-auto object-contain"
              />
            </div>
            <p className="text-center text-[11px] text-zinc-400 max-w-md">
              Poligon sudah tersimpan ke peta. Tekan <span className="text-emerald-300 font-semibold">Simpan PNG</span> untuk unduh ke HP, atau tekan & tahan gambar untuk simpan langsung ke galeri.
            </p>
          </div>

          <div className="pb-safe border-t border-white/10 bg-[#11151B] px-3 pt-2.5 grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={async () => {
                const res = await saveBlobSmart(
                  croppedPreview.blob,
                  croppedPreview.fileName,
                  null,
                  saveFolderName
                );
                if (res.method === 'native') {
                  onToast(
                    'success',
                    'PNG tersimpan ke Galeri HP',
                    `${res.locationLabel}/${croppedPreview.fileName}`
                  );
                } else if (res.method === 'download') {
                  onToast('success', 'PNG diunduh ke HP', croppedPreview.fileName);
                } else {
                  onToast(
                    'warning',
                    'Simpan otomatis dibatasi',
                    res.error || 'Tekan tombol Bagikan atau tekan & tahan gambar untuk menyimpan.'
                  );
                }
              }}
              className="flex min-h-[46px] items-center justify-center gap-1.5 rounded-xl bg-emerald-400 text-xs font-bold text-[#052E1E]"
            >
              <Download className="h-4 w-4" />
              <span>Simpan PNG</span>
            </button>
            <button
              type="button"
              onClick={async () => {
                const res = await shareBlobFile(
                  croppedPreview.blob,
                  croppedPreview.fileName,
                  `Bidang Ukur ${croppedPreview.plotName}`,
                  'Hasil potongan bidang ukur MpapCam'
                );
                if (res === 'shared') {
                  onToast('success', 'PNG dibagikan', croppedPreview.fileName);
                } else if (res === 'unsupported') {
                  triggerBrowserDownload(croppedPreview.blob, croppedPreview.fileName);
                  onToast('info', 'Mengunduh PNG', 'Share Sheet tidak tersedia di browser ini.');
                }
              }}
              className="flex min-h-[46px] items-center justify-center gap-1.5 rounded-xl border border-emerald-300/40 bg-white/10 text-xs font-semibold text-white"
            >
              <Share2 className="h-4 w-4 text-emerald-300" />
              <span>Bagikan / Galeri</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
