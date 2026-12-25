import type { LandPoint, MapProvider, SavedLandPlot } from '../types';
import { formatAreaBata, formatAreaHa, formatAreaM2 } from './polygon';

const TILE_SIZE = 256;
const loadedImageCache = new Map<string, Promise<HTMLImageElement | null>>();

export function latLngToWorldPixel(lat: number, lng: number, zoom: number): { x: number; y: number } {
  const sinLat = Math.sin((lat * Math.PI) / 180);
  const scale = TILE_SIZE * 2 ** zoom;
  const x = ((lng + 180) / 360) * scale;
  const clampedSin = Math.max(-0.9999, Math.min(0.9999, sinLat));
  const y = (0.5 - Math.log((1 + clampedSin) / (1 - clampedSin)) / (4 * Math.PI)) * scale;
  return { x, y };
}

export function worldPixelToLatLng(x: number, y: number, zoom: number): { lat: number; lng: number } {
  const scale = TILE_SIZE * 2 ** zoom;
  const lng = (x / scale) * 360 - 180;
  const n = Math.PI - (2 * Math.PI * y) / scale;
  const lat = (180 / Math.PI) * Math.atan(0.5 * (Math.exp(n) - Math.exp(-n)));
  return { lat, lng };
}

function isNativeCapacitorApp(): boolean {
  if (typeof window === 'undefined') return false;
  const cap = (window as unknown as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor;
  return Boolean(cap?.isNativePlatform?.());
}

function getDirectTileUrl(provider: MapProvider, z: number, x: number, y: number): string {
  return provider === 'esri'
    ? `https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/${z}/${y}/${x}`
    : `https://tile.openstreetmap.org/${z}/${x}/${y}.png`;
}

function loadTileFromUrl(url: string, timeoutMs = 5000): Promise<HTMLImageElement | null> {
  return new Promise<HTMLImageElement | null>((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    const timer = window.setTimeout(() => resolve(null), timeoutMs);
    img.onload = () => {
      window.clearTimeout(timer);
      resolve(img);
    };
    img.onerror = () => {
      window.clearTimeout(timer);
      resolve(null);
    };
    img.src = url;
  });
}

export function fetchTileImage(
  provider: MapProvider,
  z: number,
  x: number,
  y: number
): Promise<HTMLImageElement | null> {
  const maxTile = 2 ** z;
  if (y < 0 || y >= maxTile) return Promise.resolve(null);
  const wrappedX = ((x % maxTile) + maxTile) % maxTile;
  const key = `${provider}/${z}/${wrappedX}/${y}`;
  const existing = loadedImageCache.get(key);
  if (existing) return existing;

  const proxyUrl = `/api/tile?provider=${encodeURIComponent(provider)}&z=${z}&x=${wrappedX}&y=${y}`;
  const directUrl = getDirectTileUrl(provider, z, wrappedX, y);

  const promise = (async () => {
    if (isNativeCapacitorApp()) {
      const directImg = await loadTileFromUrl(directUrl);
      if (directImg) return directImg;
    } else {
      const proxyImg = await loadTileFromUrl(proxyUrl);
      if (proxyImg) return proxyImg;
      const fallbackImg = await loadTileFromUrl(directUrl);
      if (fallbackImg) return fallbackImg;
    }
    loadedImageCache.delete(key);
    return null;
  })();

  if (loadedImageCache.size > 260) {
    const firstKey = loadedImageCache.keys().next().value;
    if (firstKey) loadedImageCache.delete(firstKey);
  }
  loadedImageCache.set(key, promise);
  return promise;
}

export function drawProceduralFallbackMap(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  lat: number | null,
  lng: number | null,
  provider: MapProvider
): void {
  const bg = provider === 'esri' ? '#101815' : '#11161D';
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, width, height);

  // Subtle topographic contour rings
  ctx.strokeStyle = provider === 'esri' ? 'rgba(52,211,153,0.12)' : 'rgba(148,163,184,0.14)';
  ctx.lineWidth = 1;
  const step = Math.max(20, Math.round(Math.min(width, height) / 6));
  for (let x = step / 2; x < width; x += step) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, height);
    ctx.stroke();
  }
  for (let y = step / 2; y < height; y += step) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(width, y);
    ctx.stroke();
  }

  ctx.strokeStyle = 'rgba(110, 231, 183, 0.18)';
  ctx.lineWidth = 1.25;
  for (let r = 1; r <= 3; r++) {
    ctx.beginPath();
    ctx.arc(width / 2, height / 2, r * Math.min(width, height) * 0.18, 0, Math.PI * 2);
    ctx.stroke();
  }

  // North label
  ctx.fillStyle = 'rgba(244,247,246,0.75)';
  ctx.font = `600 ${Math.max(9, Math.round(width * 0.08))}px "IBM Plex Mono", monospace`;
  ctx.textAlign = 'right';
  ctx.fillText('U ▲', width - 6, Math.max(12, Math.round(width * 0.1)));

  if (lat === null || lng === null) {
    ctx.fillStyle = 'rgba(163,176,170,0.8)';
    ctx.textAlign = 'center';
    ctx.font = `500 ${Math.max(9, Math.round(width * 0.075))}px "Plus Jakarta Sans", sans-serif`;
    ctx.fillText('Menunggu GPS', width / 2, height - 8);
  }
}

export function drawLocationPin(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  scale = 1
): void {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(scale, scale);

  // Outer pulse ring
  ctx.fillStyle = 'rgba(52, 211, 153, 0.25)';
  ctx.beginPath();
  ctx.arc(0, 0, 14, 0, Math.PI * 2);
  ctx.fill();

  // Pin shadow
  ctx.fillStyle = 'rgba(0, 0, 0, 0.45)';
  ctx.beginPath();
  ctx.ellipse(0, 2, 5, 2.5, 0, 0, Math.PI * 2);
  ctx.fill();

  // Pin body
  ctx.fillStyle = '#34D399';
  ctx.strokeStyle = '#052E1E';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.bezierCurveTo(-9, -9, -10, -21, 0, -21);
  ctx.bezierCurveTo(10, -21, 9, -9, 0, 0);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Pin hole
  ctx.fillStyle = '#090B0E';
  ctx.beginPath();
  ctx.arc(0, -13, 3.6, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
}

export function drawPolygonOverlayOnMap(
  ctx: CanvasRenderingContext2D,
  points: LandPoint[],
  closed: boolean,
  centerWorldX: number,
  centerWorldY: number,
  zoom: number,
  width: number,
  height: number,
  showVertexLabels = true
): void {
  if (points.length === 0) return;

  const projected = points.map((p) => {
    const wp = latLngToWorldPixel(p.lat, p.lng, zoom);
    return {
      x: width / 2 + (wp.x - centerWorldX),
      y: height / 2 + (wp.y - centerWorldY),
    };
  });

  ctx.save();
  ctx.beginPath();
  projected.forEach((pt, idx) => {
    if (idx === 0) ctx.moveTo(pt.x, pt.y);
    else ctx.lineTo(pt.x, pt.y);
  });
  if (closed && projected.length >= 3) {
    ctx.closePath();
    ctx.fillStyle = 'rgba(52, 211, 153, 0.28)';
    ctx.fill();
  }
  ctx.strokeStyle = '#6EE7B7';
  ctx.lineWidth = Math.max(2, Math.min(3.5, width / 160));
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.stroke();

  // Draw vertices
  projected.forEach((pt, idx) => {
    const isStart = idx === 0;
    const isEnd = closed && idx === projected.length - 1;
    const r = showVertexLabels ? 6.5 : 3.5;

    ctx.beginPath();
    ctx.arc(pt.x, pt.y, r, 0, Math.PI * 2);
    ctx.fillStyle = isStart ? '#FACC15' : isEnd ? '#F87171' : '#34D399';
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = '#090B0E';
    ctx.stroke();

    if (showVertexLabels) {
      const label = `P${idx + 1}`;
      ctx.font = '700 10px "IBM Plex Mono", monospace';
      const tw = ctx.measureText(label).width;
      const lx = pt.x + 8;
      const ly = pt.y - 8;
      ctx.fillStyle = 'rgba(9, 11, 14, 0.85)';
      ctx.fillRect(lx - 3, ly - 10, tw + 6, 13);
      ctx.fillStyle = '#F4F7F6';
      ctx.textAlign = 'left';
      ctx.fillText(label, lx, ly);
    }
  });
  ctx.restore();
}

export async function renderMiniMapCanvas(
  canvas: HTMLCanvasElement,
  params: {
    lat: number | null;
    lng: number | null;
    provider: MapProvider;
    zoom: number;
    heading?: number | null;
    polygon?: SavedLandPlot | null;
  }
): Promise<boolean> {
  const { lat, lng, provider, zoom, polygon } = params;
  const ctx = canvas.getContext('2d');
  if (!ctx) return false;
  const w = canvas.width;
  const h = canvas.height;

  const targetLat = polygon?.metrics.centroid?.lat ?? lat;
  const targetLng = polygon?.metrics.centroid?.lng ?? lng;

  if (targetLat === null || targetLng === null) {
    drawProceduralFallbackMap(ctx, w, h, null, null, provider);
    return false;
  }

  let effectiveZoom = zoom;
  if (polygon?.metrics.bounds && polygon.points.length >= 2) {
    effectiveZoom = computeBestFitZoom(polygon.metrics.bounds, w * 0.72, h * 0.72, 13, 19);
  }

  const centerWorld = latLngToWorldPixel(targetLat, targetLng, effectiveZoom);
  const topLeftX = centerWorld.x - w / 2;
  const topLeftY = centerWorld.y - h / 2;

  const startTileX = Math.floor(topLeftX / TILE_SIZE);
  const endTileX = Math.floor((topLeftX + w) / TILE_SIZE);
  const startTileY = Math.floor(topLeftY / TILE_SIZE);
  const endTileY = Math.floor((topLeftY + h) / TILE_SIZE);

  drawProceduralFallbackMap(ctx, w, h, targetLat, targetLng, provider);

  const tasks: Promise<void>[] = [];
  let loadedCount = 0;

  for (let tx = startTileX; tx <= endTileX; tx++) {
    for (let ty = startTileY; ty <= endTileY; ty++) {
      tasks.push(
        fetchTileImage(provider, effectiveZoom, tx, ty).then((img) => {
          if (img) {
            const dx = tx * TILE_SIZE - topLeftX;
            const dy = ty * TILE_SIZE - topLeftY;
            ctx.drawImage(img, dx, dy, TILE_SIZE, TILE_SIZE);
            loadedCount += 1;
          }
        })
      );
    }
  }

  await Promise.all(tasks);

  // Subtle dark vignette for crisp pin/polygon visibility
  const grad = ctx.createRadialGradient(w / 2, h / 2, w * 0.25, w / 2, h / 2, w * 0.72);
  grad.addColorStop(0, 'rgba(0,0,0,0)');
  grad.addColorStop(1, 'rgba(9,11,14,0.38)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  if (polygon && polygon.points.length >= 2) {
    drawPolygonOverlayOnMap(
      ctx,
      polygon.points,
      polygon.closed,
      centerWorld.x,
      centerWorld.y,
      effectiveZoom,
      w,
      h,
      false
    );
  }

  if (lat !== null && lng !== null) {
    const userWp = latLngToWorldPixel(lat, lng, effectiveZoom);
    const px = w / 2 + (userWp.x - centerWorld.x);
    const py = h / 2 + (userWp.y - centerWorld.y);
    drawLocationPin(ctx, px, py, Math.max(0.7, w / 240));
  }

  // Attribution mark
  ctx.fillStyle = 'rgba(9,11,14,0.68)';
  ctx.fillRect(0, h - 16, w, 16);
  ctx.fillStyle = 'rgba(244,247,246,0.78)';
  ctx.font = '500 9px "Plus Jakarta Sans", sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText(
    loadedCount > 0
      ? provider === 'esri'
        ? 'Esri Satellite'
        : '© OpenStreetMap'
      : 'Peta Luring',
    5,
    h - 5
  );

  return loadedCount > 0;
}

export function computeBestFitZoom(
  bounds: { minLat: number; maxLat: number; minLng: number; maxLng: number },
  targetW: number,
  targetH: number,
  minZoom = 12,
  maxZoom = 19
): number {
  for (let z = maxZoom; z >= minZoom; z--) {
    const p1 = latLngToWorldPixel(bounds.maxLat, bounds.minLng, z);
    const p2 = latLngToWorldPixel(bounds.minLat, bounds.maxLng, z);
    const bw = Math.abs(p2.x - p1.x);
    const bh = Math.abs(p2.y - p1.y);
    if (bw <= targetW && bh <= targetH) return z;
  }
  return minZoom;
}

/**
 * Menghasilkan gambar peta yang dipotong tepat mengikuti batas poligon lahan (crop bidang ukur).
 */
export async function renderCroppedPlotImage(
  plot: SavedLandPlot,
  provider: MapProvider
): Promise<{ blob: Blob; dataUrl: string; fileName: string }> {
  const width = 1080;
  const height = 1080;
  const pad = 110;
  const footerH = 210;
  const mapH = height - footerH;

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Kanvas tidak tersedia.');

  // Dark premium base
  ctx.fillStyle = '#090B0E';
  ctx.fillRect(0, 0, width, height);

  const bounds = plot.metrics.bounds;
  const centroid = plot.metrics.centroid;
  if (!bounds || !centroid || plot.points.length < 3) {
    throw new Error('Minimal 3 titik koordinat diperlukan untuk memotong bidang ukur.');
  }

  const zoom = computeBestFitZoom(bounds, width - pad * 2, mapH - pad * 2, 12, 19);
  const centerWorld = latLngToWorldPixel(centroid.lat, centroid.lng, zoom);
  const topLeftX = centerWorld.x - width / 2;
  const topLeftY = centerWorld.y - mapH / 2;

  // Draw subtle dimmed full map in background first
  const mapBuffer = document.createElement('canvas');
  mapBuffer.width = width;
  mapBuffer.height = mapH;
  const mctx = mapBuffer.getContext('2d');
  if (mctx) {
    drawProceduralFallbackMap(mctx, width, mapH, centroid.lat, centroid.lng, provider);
    const startX = Math.floor(topLeftX / TILE_SIZE);
    const endX = Math.floor((topLeftX + width) / TILE_SIZE);
    const startY = Math.floor(topLeftY / TILE_SIZE);
    const endY = Math.floor((topLeftY + mapH) / TILE_SIZE);
    const jobs: Promise<void>[] = [];
    for (let tx = startX; tx <= endX; tx++) {
      for (let ty = startY; ty <= endY; ty++) {
        jobs.push(
          fetchTileImage(provider, zoom, tx, ty).then((img) => {
            if (img) {
              mctx.drawImage(img, tx * TILE_SIZE - topLeftX, ty * TILE_SIZE - topLeftY, TILE_SIZE, TILE_SIZE);
            }
          })
        );
      }
    }
    await Promise.all(jobs);
  }

  // Subtle grid background behind clipped polygon
  ctx.strokeStyle = 'rgba(52, 211, 153, 0.08)';
  ctx.lineWidth = 1;
  for (let gx = 40; gx < width; gx += 40) {
    ctx.beginPath();
    ctx.moveTo(gx, 0);
    ctx.lineTo(gx, mapH);
    ctx.stroke();
  }
  for (let gy = 40; gy < mapH; gy += 40) {
    ctx.beginPath();
    ctx.moveTo(0, gy);
    ctx.lineTo(width, gy);
    ctx.stroke();
  }

  const projected = plot.points.map((p) => {
    const wp = latLngToWorldPixel(p.lat, p.lng, zoom);
    return {
      x: width / 2 + (wp.x - centerWorld.x),
      y: mapH / 2 + (wp.y - centerWorld.y),
    };
  });

  // Clip strictly to the measured polygon!
  ctx.save();
  ctx.beginPath();
  projected.forEach((pt, idx) => {
    if (idx === 0) ctx.moveTo(pt.x, pt.y);
    else ctx.lineTo(pt.x, pt.y);
  });
  ctx.closePath();
  ctx.clip();
  ctx.drawImage(mapBuffer, 0, 0);
  ctx.fillStyle = 'rgba(52, 211, 153, 0.14)';
  ctx.fillRect(0, 0, width, mapH);
  ctx.restore();

  // Polygon stroke & vertices
  ctx.save();
  ctx.beginPath();
  projected.forEach((pt, idx) => {
    if (idx === 0) ctx.moveTo(pt.x, pt.y);
    else ctx.lineTo(pt.x, pt.y);
  });
  ctx.closePath();
  ctx.strokeStyle = '#6EE7B7';
  ctx.lineWidth = 5;
  ctx.lineJoin = 'round';
  ctx.stroke();

  projected.forEach((pt, idx) => {
    ctx.beginPath();
    ctx.arc(pt.x, pt.y, 11, 0, Math.PI * 2);
    ctx.fillStyle = idx === 0 ? '#FACC15' : '#34D399';
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = '#090B0E';
    ctx.stroke();

    const lbl = `P${idx + 1}`;
    ctx.font = '700 18px "IBM Plex Mono", monospace';
    const tw = ctx.measureText(lbl).width;
    ctx.fillStyle = 'rgba(9,11,14,0.88)';
    ctx.fillRect(pt.x + 12, pt.y - 24, tw + 12, 26);
    ctx.fillStyle = '#F4F7F6';
    ctx.textAlign = 'left';
    ctx.fillText(lbl, pt.x + 18, pt.y - 5);
  });
  ctx.restore();

  // Top header text
  ctx.fillStyle = 'rgba(9,11,14,0.82)';
  ctx.fillRect(0, 0, width, 68);
  ctx.fillStyle = '#34D399';
  ctx.font = '700 24px "Plus Jakarta Sans", sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('MpapCam · Potongan Bidang Ukur', 32, 42);
  ctx.fillStyle = '#A3B0AA';
  ctx.font = '500 18px "IBM Plex Mono", monospace';
  ctx.textAlign = 'right';
  ctx.fillText(provider === 'esri' ? 'Esri Satellite' : 'OpenStreetMap', width - 32, 42);

  // Footer details panel
  ctx.fillStyle = '#11151B';
  ctx.fillRect(0, mapH, width, footerH);
  ctx.fillStyle = '#34D399';
  ctx.fillRect(0, mapH, width, 3);

  ctx.textAlign = 'left';
  ctx.fillStyle = '#F4F7F6';
  ctx.font = '700 30px "Plus Jakarta Sans", sans-serif';
  ctx.fillText(plot.name, 36, mapH + 48);

  // Area stats row
  const colY = mapH + 104;
  ctx.font = '500 16px "Plus Jakarta Sans", sans-serif';
  ctx.fillStyle = '#A3B0AA';
  ctx.fillText('Luas (m²)', 36, colY);
  ctx.fillText('Luas (Hektar)', 320, colY);
  ctx.fillText('Bata / Tumbak (14 m²)', 600, colY);
  ctx.fillText('Keliling', 880, colY);

  ctx.font = '700 26px "IBM Plex Mono", monospace';
  ctx.fillStyle = '#6EE7B7';
  ctx.fillText(formatAreaM2(plot.metrics.areaM2), 36, colY + 34);
  ctx.fillStyle = '#F4F7F6';
  ctx.fillText(formatAreaHa(plot.metrics.areaHectares), 320, colY + 34);
  ctx.fillText(formatAreaBata(plot.metrics.areaBata), 600, colY + 34);
  ctx.fillText(`${Math.round(plot.metrics.perimeterM)} m`, 880, colY + 34);

  ctx.fillStyle = '#A3B0AA';
  ctx.font = '400 15px "IBM Plex Mono", monospace';
  ctx.fillText(
    `${plot.points.length} titik koordinat · Pusat ${centroid.lat.toFixed(6)}, ${centroid.lng.toFixed(6)}`,
    36,
    mapH + 182
  );
  ctx.textAlign = 'right';
  ctx.fillText('Iman (mpap) V.1.0 – Sumedang 2026', width - 36, mapH + 182);

  const dataUrl = canvas.toDataURL('image/png');
  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error('Gagal membuat file gambar bidang ukur.'))),
      'image/png'
    );
  });

  const safeName = plot.name.replace(/[^a-zA-Z0-9_-]+/g, '_').slice(0, 40) || 'Bidang';
  return { blob, dataUrl, fileName: `MpapCam_Bidang_${safeName}.png` };
}
