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

export const MiniMapCanvas: React.FC<MiniMapCanvasProps> = ({
  lat,
  lng,
  provider,
  zoom,
  heading,
  polygon,
  sizePx = 78,
  className = '',
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    let active = true;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(sizePx * dpr);
    canvas.height = Math.round(sizePx * dpr);

    renderMiniMapCanvas(canvas, {
      lat,
      lng,
      provider,
      zoom,
      heading,
      polygon,
    }).catch(() => {
      if (!active) return;
    });

    return () => {
      active = false;
    };
  }, [lat, lng, provider, zoom, heading, polygon, sizePx]);

  return (
    <canvas
      ref={canvasRef}
      style={{ width: sizePx, height: sizePx }}
      className={`rounded-lg border border-emerald-300/35 bg-[#11151B] object-cover shrink-0 ${className}`}
    />
  );
};
