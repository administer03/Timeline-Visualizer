export type Lang = 'en' | 'th';

export type TransportMode =
  | 'flying'
  | 'car'
  | 'motorcycle'
  | 'bus'
  | 'train'
  | 'subway'
  | 'ferry'
  | 'cycling'
  | 'walking'
  | 'unknown';

export interface LatLng {
  lat: number;
  lng: number;
}

export interface TrackPoint {
  lat: number;
  lng: number;
  time: number; // Unix timestamp in ms
  mode: TransportMode;
}

export interface TimelineTrip {
  id: string;
  startTime: number;
  endTime: number;
  mode: TransportMode;
  distanceKm: number;
  points: TrackPoint[];
  isLongTrip: boolean;
}

export interface VisitRecord {
  lat: number;
  lng: number;
  startTime: number;
  endTime: number;
  placeId?: string;
}

export interface VisitCluster {
  lat: number;
  lng: number;
  count: number;
  totalDurationMs: number;
}

export interface ParsedTimeline {
  fileName: string;
  sourceFormat: 'semantic-v2' | 'legacy-records' | 'demo';
  trips: TimelineTrip[];
  allPoints: TrackPoint[];
  visits: VisitRecord[];
  visitClusters: VisitCluster[];
  minTime: number;
  maxTime: number;
  years: number[];
  totalPoints: number;
  totalDistanceKm: number;
  modeCounts: Record<TransportMode, number>;
}

export type DatePresetKind =
  | 'year'
  | 'all'
  | 'custom'
  | 'recap'
  | 'trip-highlight'
  | 'top-month'
  | 'one-day';

export interface DatePreset {
  id: string;
  kind: DatePresetKind;
  titleKey?: string;
  titleText?: string;
  subtitle: string;
  startTime: number;
  endTime: number;
  distanceKm: number;
  pointCount: number;
  longTripCount: number;
  year?: number;
}

export type FilmStyleId = 'voyager' | 'classic' | 'gold' | 'midnight' | 'bloom';

export type MapMode = '2d' | '3d';

export type AspectRatio = '9:16' | '1:1' | '16:9';

export type MarkerStyle = 'plane-car' | 'plane-car-train' | 'transport' | 'dot';

export type TrailColorMode = 'by-trip' | 'by-mode' | 'theme-accent';

export type LineStyle = 'light' | 'normal';

export type CameraMode = 'region' | 'overview' | 'steady' | 'dynamic';

export type ExportResolution = '720p' | '1080p';

export type ExportFps = 24 | 30;

export type DurationChoice = 'auto' | 15 | 30 | 45 | 60;

export interface VideoSettings {
  mapMode: MapMode;
  style: FilmStyleId;
  trailColorMode: TrailColorMode;
  lineStyle: LineStyle;
  colorSeed: number;
  markerStyle: MarkerStyle;
  cameraMode: CameraMode;
  longTripsOnly: boolean;
  title: string;
  handle: string;
  aspectRatio: AspectRatio;
  durationChoice: DurationChoice;
  resolution: ExportResolution;
  fps: ExportFps;
  hideHomeWork: boolean;
  hiddenRadiusKm: number;
  hideDates: boolean;
  showPlaceNames: boolean;
  musicFile: File | null;
}

export interface MajorStop {
  lat: number;
  lng: number;
  city: string;
  country: string;
  flag: string;
  firstSeenTime: number;
}

export interface TripPhotoSlot {
  id: string;
  tripGroupIndex: number;
  city: string;
  country: string;
  flag: string;
  startTime: number;
  endTime: number;
  durationDays: number;
  anchorLat: number;
  anchorLng: number;
  triggerMotionSec: number; // moment in motion timeline right after landing + brief settle
}

export interface AttachedPhoto {
  id: string;
  slotId: string;
  fileName: string;
  objectUrl: string;
  image: HTMLImageElement;
}

export interface FilteredStats {
  pointCount: number;
  distanceKm: number;
  longTripCount: number;
  flightCount: number;
  dayCount: number;
  spanDays: number;
  placesCount: number;
  countries: string[];
  majorStops: MajorStop[];
  longestHopKm: number;
  longestHopTime: number;
  farthestFromStartKm: number;
  biggestDayKm: number;
  biggestDayTime: number;
  autoDurationSec: number;
  modeBreakdown: Array<{ mode: TransportMode; km: number; count: number }>;
}
