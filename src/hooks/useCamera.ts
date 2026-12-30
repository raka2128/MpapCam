import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  AppOrientation,
  CameraCapabilities,
  CameraLensMode,
  ResolutionPreset,
} from '../types';

const DEFAULT_CAPS: CameraCapabilities = {
  torchSupported: false,
  zoomSupported: false,
  minZoom: 1,
  maxZoom: 4,
  stepZoom: 0.1,
  maxWidth: 0,
  maxHeight: 0,
  hasPhysicalWideLens: false,
  wideDeviceId: null,
  mainBackDeviceId: null,
  activeLabel: '',
};

interface UseCameraOptions {
  resolution: ResolutionPreset;
  orientation: AppOrientation;
  onNotice?: (title: string, message?: string) => void;
}

function getIdealSize(preset: ResolutionPreset, orientation: AppOrientation) {
  const landscape = orientation === 'landscape';
  const fps = { ideal: 30, min: 24 };
  if (preset === '720p') {
    return landscape
      ? { width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: fps }
      : { width: { ideal: 720 }, height: { ideal: 1280 }, frameRate: fps };
  }
  if (preset === '1080p') {
    return landscape
      ? { width: { ideal: 1920 }, height: { ideal: 1080 }, frameRate: fps }
      : { width: { ideal: 1080 }, height: { ideal: 1920 }, frameRate: fps };
  }
  // Keep preview smooth (~30fps) while maintaining high sharpness for JPG output
  return landscape
    ? { width: { ideal: 1920 }, height: { ideal: 1440 }, frameRate: fps }
    : { width: { ideal: 1440 }, height: { ideal: 1920 }, frameRate: fps };
}

export function useCamera({ resolution, orientation, onNotice }: UseCameraOptions) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment');
  const [lensMode, setLensMode] = useState<CameraLensMode>('normal');
  const [torchOn, setTorchOn] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [caps, setCaps] = useState<CameraCapabilities>(DEFAULT_CAPS);
  const [isStarting, setIsStarting] = useState(true);
  const [isReady, setIsReady] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [permissionDenied, setPermissionDenied] = useState(false);
  const [insecureContext, setInsecureContext] = useState(false);

  const stopStream = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => {
        try {
          t.stop();
        } catch {
          // ignore
        }
      });
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setTorchOn(false);
    setIsReady(false);
  }, []);

  const detectCapabilities = useCallback(async (activeTrack: MediaStreamTrack | null) => {
    let torchSupported = false;
    let zoomSupported = false;
    const minZoom = 1;
    let maxZoom = 4;
    let stepZoom = 0.1;
    let maxWidth = 0;
    let maxHeight = 0;
    const activeLabel = activeTrack?.label || '';

    if (activeTrack && typeof activeTrack.getCapabilities === 'function') {
      const rawCaps = activeTrack.getCapabilities() as MediaTrackCapabilities & {
        torch?: boolean;
        zoom?: { min?: number; max?: number; step?: number };
        width?: { max?: number };
        height?: { max?: number };
      };
      torchSupported = Boolean(rawCaps.torch);
      if (rawCaps.zoom && typeof rawCaps.zoom.max === 'number' && rawCaps.zoom.max > 1) {
        zoomSupported = true;
        maxZoom = rawCaps.zoom.max;
        stepZoom =
          typeof rawCaps.zoom.step === 'number' && rawCaps.zoom.step > 0 ? rawCaps.zoom.step : 0.1;
      }
      if (rawCaps.width?.max) maxWidth = rawCaps.width.max;
      if (rawCaps.height?.max) maxHeight = rawCaps.height.max;
    }

    setCaps({
      torchSupported,
      zoomSupported,
      minZoom,
      maxZoom,
      stepZoom,
      maxWidth,
      maxHeight,
      hasPhysicalWideLens: false,
      wideDeviceId: null,
      mainBackDeviceId: null,
      activeLabel,
    });
  }, []);

  const startCamera = useCallback(
    async (targetFacing: 'environment' | 'user') => {
      if (typeof window === 'undefined') return;
      if (
        !window.isSecureContext &&
        window.location.hostname !== 'localhost' &&
        window.location.hostname !== '127.0.0.1'
      ) {
        setInsecureContext(true);
        setError('Akses kamera memerlukan koneksi HTTPS yang aman.');
        setIsStarting(false);
        return;
      }
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        setError('Browser atau perangkat ini tidak mendukung akses kamera real-time.');
        setIsStarting(false);
        return;
      }

      stopStream();
      setIsStarting(true);
      setError(null);
      setPermissionDenied(false);

      const idealSize = getIdealSize(resolution, orientation);
      const videoConstraints: MediaTrackConstraints = {
        facingMode: { ideal: targetFacing },
        ...idealSize,
      };

      try {
        let stream: MediaStream;
        try {
          stream = await navigator.mediaDevices.getUserMedia({
            video: videoConstraints,
            audio: false,
          });
        } catch {
          stream = await navigator.mediaDevices.getUserMedia({
            video: { facingMode: targetFacing, ...idealSize },
            audio: false,
          });
        }

        streamRef.current = stream;
        const track = stream.getVideoTracks()[0] || null;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play().catch(() => {});
        }

        await detectCapabilities(track);
        setLensMode('normal');
        setZoom(1);
        setIsReady(true);
      } catch (err) {
        const name = (err as DOMException)?.name || '';
        if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
          setPermissionDenied(true);
          setError('Izin kamera ditolak. Berikan akses kamera melalui pengaturan browser.');
        } else if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
          setError('Perangkat kamera tidak ditemukan pada HP/perangkat ini.');
        } else if (name === 'NotReadableError' || name === 'TrackStartError') {
          setError('Kamera sedang dipakai oleh aplikasi lain. Tutup lalu coba lagi.');
        } else {
          setError('Gagal membuka kamera. Pastikan perangkat mendukung kamera dan izin aktif.');
        }
      } finally {
        setIsStarting(false);
      }
    },
    [detectCapabilities, orientation, resolution, stopStream]
  );

  useEffect(() => {
    startCamera(facingMode);
    return () => stopStream();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [facingMode, resolution, orientation]);

  const switchCamera = useCallback(() => {
    const nextFacing = facingMode === 'environment' ? 'user' : 'environment';
    setLensMode('normal');
    setFacingMode(nextFacing);
    setZoom(1);
  }, [facingMode]);

  const selectLens = useCallback(
    async (_mode: CameraLensMode) => {
      setLensMode('normal');
      const track = streamRef.current?.getVideoTracks()[0];
      if (track && caps.zoomSupported) {
        try {
          await track.applyConstraints({
            advanced: [{ zoom: 1 } as MediaTrackConstraintSet],
          });
        } catch {
          // ignore
        }
      }
      setZoom(1);
    },
    [caps.zoomSupported]
  );

  const toggleTorch = useCallback(async () => {
    const track = streamRef.current?.getVideoTracks()[0];
    if (!track || !caps.torchSupported) {
      onNotice?.(
        'Flash tidak tersedia',
        'Lensa atau browser ini tidak mendukung kontrol flash/torch.'
      );
      return;
    }
    const next = !torchOn;
    try {
      await track.applyConstraints({
        advanced: [{ torch: next } as MediaTrackConstraintSet],
      });
      setTorchOn(next);
    } catch {
      onNotice?.('Gagal mengaktifkan flash', 'Coba ulangi saat kamera belakang aktif.');
    }
  }, [caps.torchSupported, onNotice, torchOn]);

  const applyZoom = useCallback(
    async (value: number) => {
      const clamped = Math.max(1, Math.min(caps.zoomSupported ? caps.maxZoom : 4, value));
      setZoom(clamped);
      const track = streamRef.current?.getVideoTracks()[0];
      if (track && caps.zoomSupported) {
        try {
          await track.applyConstraints({
            advanced: [{ zoom: clamped } as MediaTrackConstraintSet],
          });
        } catch {
          // Digital zoom fallback applied visually and on canvas
        }
      }
    },
    [caps.maxZoom, caps.zoomSupported]
  );

  const retryCamera = useCallback(() => {
    startCamera(facingMode);
  }, [facingMode, startCamera]);

  // Digital zoom ratio used by CSS preview & canvas crop
  const digitalZoomFactor = caps.zoomSupported ? 1 : Math.max(1, zoom);

  return {
    videoRef,
    facingMode,
    lensMode,
    torchOn,
    zoom,
    digitalZoomFactor,
    caps,
    isStarting,
    isReady,
    error,
    permissionDenied,
    insecureContext,
    switchCamera,
    selectLens,
    toggleTorch,
    applyZoom,
    retryCamera,
  };
}
