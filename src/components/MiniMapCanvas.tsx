import React, { useEffect, useRef } from 'react';
import type { MapProvider, SavedLandPlot } from '../types';
import { renderMiniMapCanvas } from '../utils/mapCanvas';

interface MiniMapCanvasProps {
  lat: number | null;
  lng: number | null;
  provider: MapProvider;
  zoom: number;
  heading?: number | null;
  polygon?: SavedLandPlot | null;
  sizePx?: number;
  className?: string;
}

const MiniMapCanvasInner: React.FC<MiniMapCanvasProps> = ({
  lat,
  lng,
  provider,
  zoom,
  polygon,
  sizePx = 78,
  className = '',
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  // Round to ~1.1m grid so tiny GPS jitter doesn't trigger expensive canvas redraws
  const roundedLat = lat !== null ? Math.round(lat * 100000) / 100000 : null;
  const roundedLng = lng !== null ? Math.round(lng * 100000) / 100000 : null;
  const polygonId = polygon?.id ?? null;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    let active = true;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(sizePx * dpr);
    canvas.height = Math.round(sizePx * dpr);

    renderMiniMapCanvas(canvas, {
      lat: roundedLat,
      lng: roundedLng,
      provider,
      zoom,
      polygon,
    }).catch(() => {
      if (!active) return;
    });

    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [roundedLat, roundedLng, provider, zoom, polygonId, sizePx]);

  return (
    <canvas
      ref={canvasRef}
      style={{ width: sizePx, height: sizePx }}
      className={`rounded-lg border border-emerald-300/35 bg-[#11151B] object-cover shrink-0 ${className}`}
    />
  );
};

export const MiniMapCanvas = React.memo(MiniMapCanvasInner);
