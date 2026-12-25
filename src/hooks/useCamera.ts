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
  if (preset === '720p') {
    return landscape ? { width: { ideal: 1280 }, height: { ideal: 720 } } : { width: { ideal: 720 }, height: { ideal: 1280 } };
  }
  if (preset === '1080p') {
    return landscape ? { width: { ideal: 1920 }, height: { ideal: 1080 } } : { width: { ideal: 1080 }, height: { ideal: 1920 } };
  }
  return landscape ? { width: { ideal: 4096 }, height: { ideal: 3072 } } : { width: { ideal: 3072 }, height: { ideal: 4096 } };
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

  const detectLenses = useCallback(async (activeTrack: MediaStreamTrack | null) => {
    let wideDeviceId: string | null = null;
    let mainBackDeviceId: string | null = null;
    let hasPhysicalWideLens = false;

    try {
      const devices = await navigator.mediaDevices.enumerateDevices();
      const videoInputs = devices.filter((d) => d.kind === 'videoinput');
      const backInputs = videoInputs.filter(
        (d) =>
          !/front|user|selfie|depan/i.test(d.label) &&
          (d.label === '' || /back|rear|belakang|environment|camera\s*[023]|wide|ultra/i.test(d.label))
      );

      const ultraCandidate = backInputs.find((d) =>
        /ultra[\s-]?wide|0[.,]5|0\.6|wide\s*angle|super[\s-]?wide|camera2?\s*2|lens\s*2/i.test(
          d.label
        )
      );
      const mainCandidate =
        backInputs.find(
          (d) =>
            d.deviceId !== ultraCandidate?.deviceId &&
            /back|rear|belakang|main|camera2?\s*0|1x/i.test(d.label)
        ) || backInputs[0];

      if (ultraCandidate) {
        wideDeviceId = ultraCandidate.deviceId;
        hasPhysicalWideLens = true;
      } else if (backInputs.length >= 2) {
        // On some Android devices labels are generic ("camera2 0", "camera2 2"); keep secondary as wide candidate
        wideDeviceId = backInputs[backInputs.length - 1].deviceId;
        hasPhysicalWideLens = true;
      }
      if (mainCandidate) {
        mainBackDeviceId = mainCandidate.deviceId;
      }
    } catch {
      // ignore enumeration errors
    }

    let torchSupported = false;
    let zoomSupported = false;
    let minZoom = 1;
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
        minZoom = typeof rawCaps.zoom.min === 'number' ? rawCaps.zoom.min : 1;
        maxZoom = rawCaps.zoom.max;
        stepZoom = typeof rawCaps.zoom.step === 'number' && rawCaps.zoom.step > 0 ? rawCaps.zoom.step : 0.1;
        if (minZoom < 0.95) {
          hasPhysicalWideLens = true;
        }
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
      hasPhysicalWideLens,
      wideDeviceId,
      mainBackDeviceId,
      activeLabel,
    });
    return { wideDeviceId, mainBackDeviceId, minZoom, zoomSupported, hasPhysicalWideLens };
  }, []);

  const startCamera = useCallback(
    async (
      targetFacing: 'environment' | 'user',
      targetLens: CameraLensMode,
      preferredWideId?: string | null,
      preferredMainId?: string | null
    ) => {
      if (typeof window === 'undefined') return;
      if (!window.isSecureContext && window.location.hostname !== 'localhost' && window.location.hostname !== '127.0.0.1') {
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

      let videoConstraints: MediaTrackConstraints;
      if (targetFacing === 'environment' && targetLens === 'wide' && preferredWideId) {
        videoConstraints = {
          deviceId: { exact: preferredWideId },
          ...idealSize,
        };
      } else if (targetFacing === 'environment' && targetLens === 'normal' && preferredMainId && preferredWideId) {
        videoConstraints = {
          deviceId: { exact: preferredMainId },
          ...idealSize,
        };
      } else {
        videoConstraints = {
          facingMode: { ideal: targetFacing },
          ...idealSize,
        };
      }

      try {
        let stream: MediaStream;
        try {
          stream = await navigator.mediaDevices.getUserMedia({ video: videoConstraints, audio: false });
        } catch {
          // Graceful fallback to basic facingMode constraint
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

        const detected = await detectLenses(track);
        setIsReady(true);

        // If user asked for wide 0.5x and hardware supports minZoom < 1, apply it
        if (targetFacing === 'environment' && targetLens === 'wide' && track) {
          if (detected.zoomSupported && detected.minZoom < 0.95) {
            try {
              await track.applyConstraints({
                advanced: [{ zoom: detected.minZoom } as MediaTrackConstraintSet],
              });
              setZoom(detected.minZoom);
            } catch {
              setZoom(0.5);
            }
          } else if (preferredWideId) {
            setZoom(0.5);
          } else {
            setZoom(1);
          }
        } else {
          setZoom(1);
        }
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
    [detectLenses, orientation, resolution, stopStream]
  );

  useEffect(() => {
    startCamera(facingMode, lensMode);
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
    async (mode: CameraLensMode) => {
      if (facingMode !== 'environment') {
        setFacingMode('environment');
        setLensMode(mode);
        return;
      }
      setLensMode(mode);
      if (mode === 'wide') {
        if (caps.zoomSupported && caps.minZoom < 0.95) {
          const track = streamRef.current?.getVideoTracks()[0];
          if (track) {
            try {
              await track.applyConstraints({
                advanced: [{ zoom: caps.minZoom } as MediaTrackConstraintSet],
              });
              setZoom(caps.minZoom);
              return;
            } catch {
              // fall through to device switch
            }
          }
        }
        if (caps.wideDeviceId) {
          await startCamera('environment', 'wide', caps.wideDeviceId, caps.mainBackDeviceId);
          return;
        }
        onNotice?.(
          'Mode Lensa Wide (0,5×)',
          'Browser HP ini tidak mengekspos sensor ultra-wide fisik. Menggunakan sudut terluas yang tersedia.'
        );
        setZoom(1);
      } else {
        if (caps.mainBackDeviceId && caps.wideDeviceId) {
          await startCamera('environment', 'normal', caps.wideDeviceId, caps.mainBackDeviceId);
        } else {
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
        }
      }
    },
    [caps, facingMode, onNotice, startCamera]
  );

  const toggleTorch = useCallback(async () => {
    const track = streamRef.current?.getVideoTracks()[0];
    if (!track || !caps.torchSupported) {
      onNotice?.('Flash tidak tersedia', 'Lensa atau browser ini tidak mendukung kontrol flash/torch.');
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
      const clamped = Math.max(caps.zoomSupported ? caps.minZoom : 1, Math.min(caps.zoomSupported ? caps.maxZoom : 4, value));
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
    [caps.maxZoom, caps.minZoom, caps.zoomSupported]
  );

  const retryCamera = useCallback(() => {
    startCamera(facingMode, lensMode, caps.wideDeviceId, caps.mainBackDeviceId);
  }, [caps.mainBackDeviceId, caps.wideDeviceId, facingMode, lensMode, startCamera]);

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
