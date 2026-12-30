import type { LandPoint, MapProvider, SavedLandPlot } from '../types';
import { haversineDistanceM } from './geo';
import { formatAreaBata, formatAreaHa, formatAreaM2, formatPerimeter } from './polygon';

const TILE_SIZE = 256;
const loadedImageCache = new Map<string, Promise<HTMLImageElement | null>>();

function drawRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  const radius = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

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
  y: number,
  timeoutMs = 3800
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
      const directImg = await loadTileFromUrl(directUrl, timeoutMs);
      if (directImg) return directImg;
    } else {
      const proxyImg = await loadTileFromUrl(proxyUrl, timeoutMs);
      if (proxyImg) return proxyImg;
      const fallbackImg = await loadTileFromUrl(directUrl, timeoutMs);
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
    timeoutMs?: number;
  }
): Promise<boolean> {
  const { lat, lng, provider, zoom, polygon, timeoutMs = 3500 } = params;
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
        fetchTileImage(provider, effectiveZoom, tx, ty, timeoutMs).then((img) => {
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

  await Promise.race([
    Promise.all(tasks),
    new Promise<void>((resolve) => window.setTimeout(resolve, timeoutMs + 200)),
  ]);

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
  provider: MapProvider,
  includeTiles = true
): Promise<{ blob: Blob; dataUrl: string; fileName: string; width: number; height: number }> {
  const bounds = plot.metrics.bounds;
  const centroid = plot.metrics.centroid;
  if (!bounds || !centroid || plot.points.length < 3) {
    throw new Error('Minimal 3 titik koordinat diperlukan untuk memotong bidang ukur.');
  }

  const width = 1080;
  const mapH = 820;
  const pad = 130;

  // Dynamic footer height so full list of corner coordinates never clips
  const coordRows = Math.ceil(plot.points.length / 2);
  const coordLineH = 28;
  const coordSectionH = Math.max(88, 42 + coordRows * coordLineH + 16);
  const statsSectionH = 196;
  const creditBarH = 54;
  const footerH = statsSectionH + coordSectionH + creditBarH;
  const height = mapH + footerH;

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Kanvas tidak tersedia.');

  // Dark obsidian background
  ctx.fillStyle = '#090B0E';
  ctx.fillRect(0, 0, width, height);

  const zoom = computeBestFitZoom(bounds, width - pad * 2, mapH - pad * 2 - 40, 12, 19);
  const centerWorld = latLngToWorldPixel(centroid.lat, centroid.lng, zoom);
  const topLeftX = centerWorld.x - width / 2;
  const topLeftY = centerWorld.y - (mapH / 2 + 12);

  // Render bright source map tiles to offscreen buffer
  const mapBuffer = document.createElement('canvas');
  mapBuffer.width = width;
  mapBuffer.height = mapH;
  const mctx = mapBuffer.getContext('2d');
  let loadedTileCount = 0;

  if (mctx) {
    // Rich emerald-slate fallback map inside clipped polygon when offline or tiles blocked
    drawProceduralFallbackMap(mctx, width, mapH, centroid.lat, centroid.lng, provider);
    mctx.fillStyle = provider === 'esri' ? 'rgba(16, 48, 38, 0.55)' : 'rgba(24, 38, 52, 0.55)';
    mctx.fillRect(0, 0, width, mapH);

    if (includeTiles) {
      const startX = Math.floor(topLeftX / TILE_SIZE);
      const endX = Math.floor((topLeftX + width) / TILE_SIZE);
      const startY = Math.floor(topLeftY / TILE_SIZE);
      const endY = Math.floor((topLeftY + mapH) / TILE_SIZE);
      const jobs: Promise<void>[] = [];
      for (let tx = startX; tx <= endX; tx++) {
        for (let ty = startY; ty <= endY; ty++) {
          jobs.push(
            fetchTileImage(provider, zoom, tx, ty, 3200).then((img) => {
              if (img) {
                try {
                  mctx.drawImage(
                    img,
                    tx * TILE_SIZE - topLeftX,
                    ty * TILE_SIZE - topLeftY,
                    TILE_SIZE,
                    TILE_SIZE
                  );
                  loadedTileCount += 1;
                } catch {
                  // Ignore single bad tile
                }
              }
            })
          );
        }
      }
      await Promise.race([
        Promise.all(jobs),
        new Promise<void>((resolve) => window.setTimeout(resolve, 4200)),
      ]);
    }
  }

  // Subtle architectural grid on dark outer background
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
      y: mapH / 2 + 12 + (wp.y - centerWorld.y),
    };
  });

  // Compute projected centroid for outward edge label offsets
  const projCx = projected.reduce((acc, pt) => acc + pt.x, 0) / projected.length;
  const projCy = projected.reduce((acc, pt) => acc + pt.y, 0) / projected.length;

  // Soft outer emerald glow around polygon
  ctx.save();
  ctx.beginPath();
  projected.forEach((pt, idx) => {
    if (idx === 0) ctx.moveTo(pt.x, pt.y);
    else ctx.lineTo(pt.x, pt.y);
  });
  ctx.closePath();
  ctx.shadowColor = 'rgba(52, 211, 153, 0.45)';
  ctx.shadowBlur = 24;
  ctx.fillStyle = '#0D1F19';
  ctx.fill();
  ctx.restore();

  // Clip strictly to measured polygon and render bright satellite/OSM map inside
  ctx.save();
  ctx.beginPath();
  projected.forEach((pt, idx) => {
    if (idx === 0) ctx.moveTo(pt.x, pt.y);
    else ctx.lineTo(pt.x, pt.y);
  });
  ctx.closePath();
  ctx.clip();
  ctx.drawImage(mapBuffer, 0, 0);
  ctx.fillStyle = loadedTileCount > 0 ? 'rgba(52, 211, 153, 0.08)' : 'rgba(52, 211, 153, 0.22)';
  ctx.fillRect(0, 0, width, mapH);
  ctx.restore();

  // Crisp polygon outline
  ctx.save();
  ctx.beginPath();
  projected.forEach((pt, idx) => {
    if (idx === 0) ctx.moveTo(pt.x, pt.y);
    else ctx.lineTo(pt.x, pt.y);
  });
  ctx.closePath();
  ctx.strokeStyle = '#6EE7B7';
  ctx.lineWidth = 4.5;
  ctx.lineJoin = 'round';
  ctx.stroke();

  // Edge length dimension labels for every segment (P1-P2, ..., Pn-P1)
  for (let i = 0; i < projected.length; i++) {
    const j = (i + 1) % projected.length;
    const a = projected[i];
    const b = projected[j];
    const pA = plot.points[i];
    const pB = plot.points[j];
    const distM = haversineDistanceM(pA.lat, pA.lng, pB.lat, pB.lng);
    const label = `${distM.toLocaleString('id-ID', {
      minimumFractionDigits: distM < 100 ? 1 : 0,
      maximumFractionDigits: distM < 100 ? 1 : 0,
    })} m`;

    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const segLen = Math.hypot(dx, dy);
    if (segLen < 28) continue;

    const midX = (a.x + b.x) / 2;
    const midY = (a.y + b.y) / 2;

    // Perpendicular unit vector pointing outward from polygon centroid
    let nx = -dy / segLen;
    let ny = dx / segLen;
    const toCenterDot = (projCx - midX) * nx + (projCy - midY) * ny;
    if (toCenterDot > 0) {
      nx = -nx;
      ny = -ny;
    }

    const offset = 22;
    const lx = midX + nx * offset;
    const ly = midY + ny * offset;

    let angle = Math.atan2(dy, dx);
    if (angle > Math.PI / 2) angle -= Math.PI;
    if (angle < -Math.PI / 2) angle += Math.PI;

    ctx.save();
    ctx.translate(lx, ly);
    ctx.rotate(angle);
    ctx.font = '700 15px "IBM Plex Mono", monospace';
    const tw = ctx.measureText(label).width;
    const pw = tw + 14;
    const ph = 24;
    ctx.fillStyle = 'rgba(9, 11, 14, 0.92)';
    ctx.strokeStyle = 'rgba(110, 231, 183, 0.7)';
    ctx.lineWidth = 1.5;
    drawRoundedRectPath(ctx, -pw / 2, -ph / 2, pw, ph, 6);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#6EE7B7';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, 0, 0.5);
    ctx.restore();
  }

  // Area & center marker label inside centroid
  ctx.save();
  ctx.font = '700 18px "Plus Jakarta Sans", sans-serif';
  const areaPill = `${formatAreaM2(plot.metrics.areaM2)} · ${formatAreaBata(plot.metrics.areaBata)}`;
  const atw = ctx.measureText(areaPill).width;
  ctx.fillStyle = 'rgba(9, 11, 14, 0.86)';
  ctx.strokeStyle = 'rgba(52, 211, 153, 0.8)';
  ctx.lineWidth = 1.5;
  drawRoundedRectPath(ctx, projCx - (atw + 24) / 2, projCy - 18, atw + 24, 34, 17);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#F4F7F6';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(areaPill, projCx, projCy - 0.5);
  ctx.restore();

  // Vertices (P1, P2, ...)
  projected.forEach((pt, idx) => {
    ctx.beginPath();
    ctx.arc(pt.x, pt.y, 10, 0, Math.PI * 2);
    ctx.fillStyle = idx === 0 ? '#FACC15' : '#34D399';
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = '#090B0E';
    ctx.stroke();

    const lbl = `P${idx + 1}`;
    ctx.font = '700 16px "IBM Plex Mono", monospace';
    const tw = ctx.measureText(lbl).width;
    const vx = pt.x > projCx ? pt.x + 12 : pt.x - tw - 22;
    const vy = pt.y > projCy ? pt.y + 8 : pt.y - 30;
    ctx.fillStyle = 'rgba(9, 11, 14, 0.92)';
    ctx.strokeStyle = idx === 0 ? 'rgba(250, 204, 21, 0.85)' : 'rgba(110, 231, 183, 0.65)';
    ctx.lineWidth = 1.4;
    drawRoundedRectPath(ctx, vx, vy, tw + 12, 24, 6);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = idx === 0 ? '#FDE047' : '#F4F7F6';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(lbl, vx + 6, vy + 12.5);
  });
  ctx.restore();

  // Compass Rose (U / T / S / B) in top-right of map area
  const compX = width - 78;
  const compY = 140;
  const compR = 38;
  ctx.save();
  ctx.translate(compX, compY);
  ctx.fillStyle = 'rgba(9, 11, 14, 0.90)';
  ctx.strokeStyle = 'rgba(110, 231, 183, 0.55)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(0, 0, compR, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Crosshair ticks
  ctx.strokeStyle = 'rgba(244, 247, 246, 0.25)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(0, -compR + 12);
  ctx.lineTo(0, compR - 12);
  ctx.moveTo(-compR + 12, 0);
  ctx.lineTo(compR - 12, 0);
  ctx.stroke();

  // North arrow (bright mint)
  ctx.fillStyle = '#34D399';
  ctx.beginPath();
  ctx.moveTo(0, -24);
  ctx.lineTo(-7, 2);
  ctx.lineTo(0, -3);
  ctx.lineTo(7, 2);
  ctx.closePath();
  ctx.fill();

  // South arrow (muted)
  ctx.fillStyle = '#64748B';
  ctx.beginPath();
  ctx.moveTo(0, 24);
  ctx.lineTo(-7, -2);
  ctx.lineTo(0, 3);
  ctx.lineTo(7, -2);
  ctx.closePath();
  ctx.fill();

  // Cardinal labels (Indonesian: U, T, S, B)
  ctx.font = '700 13px "IBM Plex Mono", monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#6EE7B7';
  ctx.fillText('U', 0, -compR - 12);
  ctx.fillStyle = '#A3B0AA';
  ctx.fillText('S', 0, compR + 13);
  ctx.fillText('T', compR + 13, 0);
  ctx.fillText('B', -compR - 13, 0);
  ctx.restore();

  // Top header bar
  ctx.fillStyle = 'rgba(9, 11, 14, 0.92)';
  ctx.fillRect(0, 0, width, 68);
  ctx.fillStyle = 'rgba(52, 211, 153, 0.35)';
  ctx.fillRect(0, 67, width, 1);
  ctx.fillStyle = '#34D399';
  ctx.font = '700 24px "Plus Jakarta Sans", sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText('MpapCam · Potongan Bidang Ukur', 34, 34);
  ctx.fillStyle = '#A3B0AA';
  ctx.font = '500 17px "IBM Plex Mono", monospace';
  ctx.textAlign = 'right';
  ctx.fillText(
    loadedTileCount > 0
      ? provider === 'esri'
        ? 'Esri Satellite'
        : 'OpenStreetMap'
      : 'Peta Bidang Luring',
    width - 34,
    34
  );

  // Right-edge subtle vertical watermark
  ctx.save();
  ctx.translate(width - 18, mapH / 2 + 12);
  ctx.rotate(-Math.PI / 2);
  ctx.font = '700 13px "Plus Jakarta Sans", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = 'rgba(244, 247, 246, 0.5)';
  ctx.fillText('MpapCam'.split('').join('\u200A'), 0, 0);
  ctx.restore();

  // Footer panel
  ctx.fillStyle = '#11151B';
  ctx.fillRect(0, mapH, width, footerH);
  ctx.fillStyle = '#34D399';
  ctx.fillRect(0, mapH, width, 3);

  // Title & subtitle
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = '#F4F7F6';
  ctx.font = '700 30px "Plus Jakarta Sans", sans-serif';
  ctx.fillText(plot.name, 36, mapH + 48);

  ctx.textAlign = 'right';
  ctx.fillStyle = '#A3B0AA';
  ctx.font = '500 16px "IBM Plex Mono", monospace';
  ctx.fillText(
    `Pusat: ${centroid.lat.toFixed(6)}, ${centroid.lng.toFixed(6)}`,
    width - 36,
    mapH + 46
  );

  // Stats grid cards
  const cardTop = mapH + 74;
  const stats = [
    { label: 'Luas (m²)', value: formatAreaM2(plot.metrics.areaM2), accent: true },
    { label: 'Luas (Hektar)', value: formatAreaHa(plot.metrics.areaHectares), accent: false },
    { label: 'Bata / Tumbak (14 m²)', value: formatAreaBata(plot.metrics.areaBata), accent: false },
    { label: 'Keliling Bidang', value: formatPerimeter(plot.metrics.perimeterM), accent: false },
  ];
  const gap = 14;
  const boxW = (width - 72 - gap * 3) / 4;
  stats.forEach((st, idx) => {
    const bx = 36 + idx * (boxW + gap);
    ctx.fillStyle = '#090B0E';
    ctx.strokeStyle = st.accent ? 'rgba(52, 211, 153, 0.55)' : 'rgba(255, 255, 255, 0.1)';
    ctx.lineWidth = 1.5;
    drawRoundedRectPath(ctx, bx, cardTop, boxW, 88, 12);
    ctx.fill();
    ctx.stroke();

    ctx.textAlign = 'left';
    ctx.fillStyle = '#A3B0AA';
    ctx.font = '500 14px "Plus Jakarta Sans", sans-serif';
    ctx.fillText(st.label, bx + 14, cardTop + 30);

    ctx.fillStyle = st.accent ? '#6EE7B7' : '#F4F7F6';
    ctx.font = '700 22px "IBM Plex Mono", monospace';
    ctx.fillText(st.value, bx + 14, cardTop + 66);
  });

  // Full corner coordinate list (2 columns)
  const listTop = mapH + statsSectionH;
  ctx.fillStyle = '#090B0E';
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
  ctx.lineWidth = 1.2;
  drawRoundedRectPath(ctx, 36, listTop, width - 72, coordSectionH - 12, 12);
  ctx.fill();
  ctx.stroke();

  ctx.textAlign = 'left';
  ctx.fillStyle = '#34D399';
  ctx.font = '700 14px "Plus Jakarta Sans", sans-serif';
  ctx.fillText(`DAFTAR TITIK KOORDINAT (${plot.points.length} TITIK · WGS-84)`, 54, listTop + 26);

  const halfColW = (width - 108) / 2;
  ctx.font = '500 15px "IBM Plex Mono", monospace';
  plot.points.forEach((p, idx) => {
    const col = idx % 2;
    const row = Math.floor(idx / 2);
    const tx = 54 + col * halfColW;
    const ty = listTop + 54 + row * coordLineH;
    const nextPt = plot.points[(idx + 1) % plot.points.length];
    const segM = haversineDistanceM(p.lat, p.lng, nextPt.lat, nextPt.lng);
    const segStr = `${segM.toLocaleString('id-ID', {
      maximumFractionDigits: segM < 100 ? 1 : 0,
    })} m`;

    ctx.fillStyle = idx === 0 ? '#FDE047' : '#6EE7B7';
    ctx.fillText(`P${idx + 1}`, tx, ty);
    ctx.fillStyle = '#E5EBE9';
    ctx.fillText(`${p.lat.toFixed(6)}, ${p.lng.toFixed(6)}`, tx + 38, ty);
    ctx.fillStyle = '#94A3B8';
    ctx.fillText(`→ P${((idx + 1) % plot.points.length) + 1}: ${segStr}`, tx + 278, ty);
  });

  // Bottom credit bar
  const creditY = height - 22;
  ctx.fillStyle = '#94A3B8';
  ctx.font = '500 14px "IBM Plex Mono", monospace';
  ctx.textAlign = 'left';
  ctx.fillText(
    `${plot.closed ? 'Poligon Tertutup' : 'Draft Terbuka'} · ${new Date(plot.createdAt).toLocaleString('id-ID')}`,
    36,
    creditY
  );
  ctx.textAlign = 'right';
  ctx.fillText('Iman (mpap) V.1.0 – Sumedang 2026', width - 36, creditY);

  // Guard against CORS-tainted canvas in strict mobile WebViews
  let dataUrl: string;
  try {
    dataUrl = canvas.toDataURL('image/png');
  } catch {
    if (includeTiles) {
      return renderCroppedPlotImage(plot, provider, false);
    }
    throw new Error('Browser membatasi pembuatan gambar PNG di perangkat ini.');
  }

  const blob = await new Promise<Blob>((resolve, reject) => {
    try {
      canvas.toBlob(
        (b) => {
          if (b) resolve(b);
          else {
            // Fallback convert dataURL to Blob
            const parts = dataUrl.split(',');
            const bin = atob(parts[1] || '');
            const bytes = new Uint8Array(bin.length);
            for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
            resolve(new Blob([bytes], { type: 'image/png' }));
          }
        },
        'image/png'
      );
    } catch {
      reject(new Error('Gagal membuat file gambar PNG bidang ukur.'));
    }
  });

  const safeName = plot.name.replace(/[^a-zA-Z0-9_-]+/g, '_').slice(0, 40) || 'Bidang';
  return {
    blob,
    dataUrl,
    fileName: `MpapCam_Bidang_${safeName}.png`,
    width,
    height,
  };
}
