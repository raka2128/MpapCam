export type AspectRatioMode = '4:3' | '16:9' | '1:1' | 'full';
export type ResolutionPreset = '720p' | '1080p' | 'max';
export type JpgQuality = 0.95 | 0.85 | 0.7;
export type OverlayTemplate = 'pro' | 'minimalis' | 'compact';
export type OverlayPosition = 'top' | 'bottom';
export type CoordFormat = 'DD' | 'DMS';
export type TimezoneCode = 'WIB' | 'WITA' | 'WIT';
export type MapProvider = 'osm' | 'esri';
export type SaveMode = 'auto' | 'share' | 'preview';
export type TextSizePreset = 'kecil' | 'sedang' | 'besar';
export type GpsQuality = 'good' | 'medium' | 'poor' | 'none';
export type CameraLensMode = 'wide' | 'normal';
export type AppOrientation = 'portrait' | 'landscape';

export interface OverlayVisibility {
  map: boolean;
  address: boolean;
  coordinates: boolean;
  datetime: boolean;
  altitude: boolean;
  accuracy: boolean;
  compass: boolean;
  notes: boolean;
  logo: boolean;
  polygon: boolean;
}

export interface LandPoint {
  id: string;
  lat: number;
  lng: number;
  alt: number | null;
  accuracy: number | null;
  timestamp: number;
}

export interface LandMetrics {
  areaM2: number;
  areaHectares: number;
  areaBata: number; // 1 bata / tumbak = 14 m² (standar Sumedang / Jawa Barat)
  perimeterM: number;
  centroid: { lat: number; lng: number } | null;
  bounds: {
    minLat: number;
    maxLat: number;
    minLng: number;
    maxLng: number;
  } | null;
}

export interface SavedLandPlot {
  id: string;
  name: string;
  note: string;
  points: LandPoint[];
  closed: boolean;
  metrics: LandMetrics;
  mapProvider: MapProvider;
  createdAt: number;
  updatedAt: number;
}

export interface AppSettings {
  template: OverlayTemplate;
  position: OverlayPosition;
  show: OverlayVisibility;
  coordFormat: CoordFormat;
  timezone: TimezoneCode;
  mapProvider: MapProvider;
  mapZoom: number;
  manualAddress: string;
  useManualAddress: boolean;
  activityNote: string;
  officerName: string;
  institutionName: string;
  logoDataUrl: string | null;
  textSize: TextSizePreset;
  textColor: string;
  cardOpacity: number; // 0.25 - 0.95
  aspectRatio: AspectRatioMode;
  resolution: ResolutionPreset;
  jpgQuality: JpgQuality;
  saveMode: SaveMode;
  saveFolderName: string;
  showGrid: boolean;
  shutterSound: boolean;
  screenFlash: boolean;
  activePlotId: string | null;
}

export interface GpsReading {
  latitude: number | null;
  longitude: number | null;
  altitude: number | null;
  accuracy: number | null;
  speed: number | null;
  heading: number | null;
  timestamp: number | null;
  quality: GpsQuality;
  error: string | null;
  permissionDenied: boolean;
  isWatching: boolean;
}

export interface GeocodeResult {
  address: string;
  shortLocation: string;
  source: 'BigDataCloud' | 'Nominatim' | 'Manual' | null;
  isLoading: boolean;
  error: string | null;
  lastUpdated: number | null;
}

export interface VerifiedExifInfo {
  verified: boolean;
  reason?: string;
  latitude?: number | null;
  latitudeRef?: string;
  longitude?: number | null;
  longitudeRef?: string;
  altitude?: number | null;
  altitudeRef?: number;
  gpsTimeStamp?: string;
  gpsDateStamp?: string;
  gpsMapDatum?: string;
  dateTimeOriginal?: string;
  dateTimeDigitized?: string;
  software?: string;
  imageDescription?: string;
  rawGpsPresent: boolean;
}

export interface GalleryPhoto {
  id: string;
  fileName: string;
  blob: Blob;
  objectUrl: string;
  thumbnailUrl: string;
  width: number;
  height: number;
  fileSize: number;
  capturedAt: number;
  saveStatus: 'saved' | 'downloaded' | 'shared' | 'pending';
  savedLocationLabel?: string;
  addressSnapshot: string;
  coordsSnapshot: string;
  plotSnapshot?: {
    name: string;
    areaM2: number;
    areaBata: number;
    areaHectares: number;
  } | null;
  exif: VerifiedExifInfo;
}

export interface ToastItem {
  id: string;
  type: 'info' | 'success' | 'warning' | 'error';
  title: string;
  message?: string;
}

export interface CameraCapabilities {
  torchSupported: boolean;
  zoomSupported: boolean;
  minZoom: number;
  maxZoom: number;
  stepZoom: number;
  maxWidth: number;
  maxHeight: number;
  hasPhysicalWideLens: boolean;
  wideDeviceId: string | null;
  mainBackDeviceId: string | null;
  activeLabel: string;
}
