declare module 'piexifjs' {
  export type Rational = [number, number];
  export type DmsRational = [Rational, Rational, Rational];

  export interface ExifData {
    '0th'?: Record<number, unknown>;
    Exif?: Record<number, unknown>;
    GPS?: Record<number, unknown>;
    Interop?: Record<number, unknown>;
    '1st'?: Record<number, unknown>;
    thumbnail?: string | null;
  }

  export const ImageIFD: {
    ImageDescription: number;
    Make: number;
    Model: number;
    Orientation: number;
    Software: number;
    DateTime: number;
    Artist: number;
    Copyright: number;
    ExifTag: number;
    GPSTag: number;
    [key: string]: number;
  };

  export const ExifIFD: {
    DateTimeOriginal: number;
    DateTimeDigitized: number;
    UserComment: number;
    SubSecTimeOriginal: number;
    [key: string]: number;
  };

  export const GPSIFD: {
    GPSVersionID: number;
    GPSLatitudeRef: number;
    GPSLatitude: number;
    GPSLongitudeRef: number;
    GPSLongitude: number;
    GPSAltitudeRef: number;
    GPSAltitude: number;
    GPSTimeStamp: number;
    GPSSatellites: number;
    GPSStatus: number;
    GPSMeasureMode: number;
    GPSDOP: number;
    GPSImgDirectionRef: number;
    GPSImgDirection: number;
    GPSMapDatum: number;
    GPSDateStamp: number;
    [key: string]: number;
  };

  export const GPSHelper: {
    degToDmsRational: (degFloat: number) => DmsRational;
    dmsRationalToDeg: (dmsArray: DmsRational, ref: string) => number;
  };

  export function load(jpegData: string): ExifData;
  export function dump(exifObj: ExifData): string;
  export function insert(exifBytes: string, jpegData: string): string;
  export function remove(jpegData: string): string;
}
