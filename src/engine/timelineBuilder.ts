import { lookupNearestCity } from '../data/cities';
import {
  bearingDeg,
  clamp,
  haversineKm,
  interpolateGeodesic,
  isOverseasCrossing,
  lerp,
  lerpAngleDeg,
  zoomForSpanKm,
} from '../map/geo';
import type {
  AttachedPhoto,
  CameraMode,
  FilteredStats,
  Lang,
  LatLng,
  MajorStop,
  MapMode,
  TimelineTrip,
  TransportMode,
  TripPhotoSlot,
} from '../data/types';

export interface AnimatedSegment {
  tripId: string;
  tripGroupIndex: number;
  mode: TransportMode;
  isFlight: boolean;
  startAnimSec: number;
  endAnimSec: number;
  startRealTime: number;
  endRealTime: number;
  distanceKm: number;
  cumDistStartKm: number;
  points: Array<{
    lat: number;
    lng: number;
    progress: number; // 0..1 within this segment
    altitude: number; // 0..1 for flight arc height
    bearing: number;
  }>;
  idealZoom: number;
  boundsCenter: LatLng;
}

export interface CameraKeyframe {
  sec: number;
  lat: number;
  lng: number;
  zoom: number;
}

export interface RegionScene {
  startAnimSec: number;
  endAnimSec: number;
  center: LatLng;
  zoom: number;
  isFlight: boolean;
}

export interface PhotoShowcaseEvent {
  slotId: string;
  triggerMotionSec: number;
  startAnimSec: number;
  revealStartAnimSec: number;
  endAnimSec: number;
  lat: number;
  lng: number;
  city: string;
  country: string;
  flag: string;
  startTime: number;
  endTime: number;
  durationDays: number;
  photos: AttachedPhoto[];
}

export interface AnimationTrack {
  segments: AnimatedSegment[];
  cameraTrack: CameraKeyframe[];
  regionScenes: RegionScene[];
  photoSlots: TripPhotoSlot[];
  photoShowcases: PhotoShowcaseEvent[];
  cameraMode: CameraMode;
  mapMode: MapMode;
  motionDurationSec: number;
  photoDurationSec: number;
  playbackDurationSec: number;
  endingDurationSec: number;
  totalDurationSec: number;
  totalDistanceKm: number;
  tripCount: number;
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
  startTime: number;
  endTime: number;
  startPoint: LatLng;
  endPoint: LatLng;
  miniRoutePoints: Array<{ x: number; y: number }>; // normalized 0..1 silhouette
  overviewCenter: LatLng;
  overviewZoom: number;
  endingZoom: number;
  modeBreakdown: Array<{ mode: TransportMode; km: number; count: number }>;
}

export interface FrameState {
  sec: number;
  motionSec: number;
  isEnding: boolean;
  endingProgress: number; // 0..1 during ending card
  activePhotoShowcase: PhotoShowcaseEvent | null;
  photoShowcaseProgress: number; // 0..1 while photo overlay is visible
  lat: number;
  lng: number;
  bearing: number;
  mode: TransportMode;
  altitude: number;
  realTime: number;
  cumulativeKm: number;
  activeSegmentIndex: number;
  activeSegmentProgress: number;
  cameraCenter: LatLng;
  cameraZoom: number;
  cameraPitch: number;
}

const ENDING_CARD_SEC = 2.0;

/**
 * Inserts smooth connecting flight/transit bridges when consecutive trips have
 * an unrecorded gap > 120 km (common when phones are in airplane mode),
 * preventing jarring teleports across countries.
 */
function bridgeDisconnectedTrips(trips: TimelineTrip[]): TimelineTrip[] {
  if (trips.length <= 1) return trips;
  const out: TimelineTrip[] = [trips[0]];

  for (let i = 1; i < trips.length; i++) {
    const prev = out[out.length - 1];
    const curr = trips[i];
    const prevEnd = prev.points[prev.points.length - 1];
    const currStart = curr.points[0];
    const gapKm = haversineKm(prevEnd, currStart);

    if (gapKm > 120) {
      const mode: TransportMode =
        isOverseasCrossing(prevEnd, currStart) || gapKm > 250 ? 'flying' : 'car';
      const midStart = prev.endTime;
      const midEnd = Math.max(midStart + 60_000, curr.startTime);
      out.push({
        id: `bridge-${i}`,
        startTime: midStart,
        endTime: midEnd,
        mode,
        distanceKm: gapKm,
        points: [
          { lat: prevEnd.lat, lng: prevEnd.lng, time: midStart, mode },
          { lat: currStart.lat, lng: currStart.lng, time: midEnd, mode },
        ],
        isLongTrip: true,
      });
    }
    out.push(curr);
  }
  return out;
}

/**
 * Converts filtered trips into a calm, readable animation track where:
 * - The character pin is ALWAYS comfortably visible in the center of the frame
 * - Zoom stays at a comfortable regional/country scale (no dizzy street-level whip-zooms)
 * - Unrecorded long gaps are bridged smoothly so there are no jarring teleports
 */
export function buildAnimationTrack(
  rawTrips: TimelineTrip[],
  motionDurationSec: number,
  cameraMode: CameraMode = 'region',
  viewportCssMinPx = 360,
  summaryStats?: FilteredStats,
  mapMode: MapMode = '2d',
  knownHomeAnchor?: LatLng | null,
  lang: Lang = 'en',
  attachedPhotosBySlot?: Map<string, AttachedPhoto[]>,
): AnimationTrack {
  if (rawTrips.length === 0) {
    const fallbackPt = { lat: 13.7563, lng: 100.5018 };
    return {
      segments: [],
      cameraTrack: [],
      regionScenes: [],
      photoSlots: [],
      photoShowcases: [],
      cameraMode,
      mapMode,
      motionDurationSec,
      photoDurationSec: 0,
      playbackDurationSec: motionDurationSec,
      endingDurationSec: ENDING_CARD_SEC,
      totalDurationSec: motionDurationSec + ENDING_CARD_SEC,
      totalDistanceKm: 0,
      tripCount: 0,
      flightCount: 0,
      dayCount: 0,
      spanDays: 1,
      placesCount: 0,
      countries: [],
      majorStops: [],
      longestHopKm: 0,
      longestHopTime: Date.now(),
      farthestFromStartKm: 0,
      biggestDayKm: 0,
      biggestDayTime: Date.now(),
      startTime: Date.now(),
      endTime: Date.now(),
      startPoint: fallbackPt,
      endPoint: fallbackPt,
      miniRoutePoints: [],
      overviewCenter: fallbackPt,
      overviewZoom: mapMode === '3d' ? 1.5 : 4.5,
      endingZoom: mapMode === '3d' ? 1.15 : 4.0,
      modeBreakdown: [],
    };
  }

  const trips = bridgeDisconnectedTrips(rawTrips);

  // 1. Visual time weights (flights and major trips get smooth, unhurried screen time)
  const weights = trips.map((t) => {
    const dist = Math.max(0.1, t.distanceKm);
    if (t.mode === 'flying') {
      return 3.8 + Math.log10(1 + dist) * 1.8;
    }
    if (t.isLongTrip) {
      return 1.6 + Math.log10(1 + dist) * 1.3;
    }
    return 0.4 + Math.log10(1 + dist) * 0.45;
  });
  const totalWeight = weights.reduce((a, b) => a + b, 0);

  // 2. Build AnimatedSegments with geodesic flight arcs
  const segments: AnimatedSegment[] = [];
  let cursorSec = 0;
  let cumKm = 0;

  let minLat = Infinity;
  let maxLat = -Infinity;
  let minLng = Infinity;
  let maxLng = -Infinity;
  const days = new Set<string>();
  const modeMap = new Map<TransportMode, { km: number; count: number }>();

  // Determine true home base:
  // 1) Prefer the top visit cluster by total dwell time across the whole timeline (never fooled by
  //    busy subway days on vacation!).
  // 2) Fallback: rank ~30 km grid cells by DISTINCT CALENDAR DAYS spent there (not segment count!).
  let homeAnchor: LatLng;
  if (knownHomeAnchor) {
    homeAnchor = knownHomeAnchor;
  } else {
    const homeGrid = new Map<string, { latSum: number; lngSum: number; count: number; days: Set<string> }>();
    for (const t of trips) {
      const p = t.points[0];
      const d = new Date(t.startTime);
      const dk = `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
      const key = `${Math.round(p.lat * 3)},${Math.round(p.lng * 3)}`;
      const cell = homeGrid.get(key) ?? { latSum: 0, lngSum: 0, count: 0, days: new Set<string>() };
      cell.latSum += p.lat;
      cell.lngSum += p.lng;
      cell.count += 1;
      cell.days.add(dk);
      homeGrid.set(key, cell);
    }
    const topHomeCell = Array.from(homeGrid.values()).sort(
      (a, b) => b.days.size - a.days.size || b.count - a.count,
    )[0];
    homeAnchor = topHomeCell
      ? { lat: topHomeCell.latSum / topHomeCell.count, lng: topHomeCell.lngSum / topHomeCell.count }
      : trips[0].points[0];
  }

  // Cohesive away-trip grouping:
  // - Local trips starting & ending inside home (<= 75 km of homeAnchor) -> group 0.
  // - Once you depart home (e.g. CNX -> KIX), EVERY leg (outbound flight + all trains, subways,
  //   buses, cars, walks away from home + return flight KIX -> CNX) stays on the EXACT SAME color
  //   until you arrive back home (<= 75 km).
  // - The next time you leave home (e.g. a second CNX -> KIX trip), it starts the next color group!
  const HOME_RADIUS_KM = 75;
  let nextAwayGroup = 1;
  let activeAwayGroup: number | null = null;

  for (let i = 0; i < trips.length; i++) {
    const trip = trips[i];
    const segStartPt = trip.points[0];
    const segEndPt = trip.points[trip.points.length - 1];
    const startAtHome = haversineKm(segStartPt, homeAnchor) <= HOME_RADIUS_KM;
    const endAtHome = haversineKm(segEndPt, homeAnchor) <= HOME_RADIUS_KM;

    let currentTripGroup: number;
    if (startAtHome && endAtHome) {
      // Purely local movement inside the home region -> home group 0
      activeAwayGroup = null;
      currentTripGroup = 0;
    } else if (activeAwayGroup === null) {
      // Starting a brand-new away trip!
      activeAwayGroup = nextAwayGroup++;
      currentTripGroup = activeAwayGroup;
      if (endAtHome) {
        // Returning home on this leg finishes the away trip
        activeAwayGroup = null;
      }
    } else {
      // Continuing the SAME away trip (train, bus, subway, car, connecting flight, or return flight)
      currentTripGroup = activeAwayGroup;
      if (endAtHome) {
        // Arrived back home — this leg completes the current trip so the next departure gets a new color!
        activeAwayGroup = null;
      }
    }

    const segDur = (weights[i] / totalWeight) * motionDurationSec;
    const isFlight = trip.mode === 'flying';

    let rawCoords: LatLng[];
    if (isFlight && trip.points.length >= 2) {
      const a = trip.points[0];
      const b = trip.points[trip.points.length - 1];
      const steps = clamp(Math.round(trip.distanceKm / 40), 20, 56);
      rawCoords = interpolateGeodesic(a, b, steps);
    } else {
      rawCoords = trip.points.map((p) => ({ lat: p.lat, lng: p.lng }));
      if (rawCoords.length < 2) {
        rawCoords = [rawCoords[0], rawCoords[0]];
      }
    }

    const cumLens: number[] = [0];
    let segLen = 0;
    for (let k = 1; k < rawCoords.length; k++) {
      segLen += haversineKm(rawCoords[k - 1], rawCoords[k]);
      cumLens.push(segLen);
    }

    let sMinLat = Infinity;
    let sMaxLat = -Infinity;
    let sMinLng = Infinity;
    let sMaxLng = -Infinity;

    const animPoints = rawCoords.map((pt, k) => {
      if (pt.lat < minLat) minLat = pt.lat;
      if (pt.lat > maxLat) maxLat = pt.lat;
      if (pt.lng < minLng) minLng = pt.lng;
      if (pt.lng > maxLng) maxLng = pt.lng;

      if (pt.lat < sMinLat) sMinLat = pt.lat;
      if (pt.lat > sMaxLat) sMaxLat = pt.lat;
      if (pt.lng < sMinLng) sMinLng = pt.lng;
      if (pt.lng > sMaxLng) sMaxLng = pt.lng;

      const progress = segLen > 1e-6 ? cumLens[k] / segLen : k / Math.max(1, rawCoords.length - 1);
      const altitude = isFlight ? Math.sin(progress * Math.PI) : 0;
      const nextPt = rawCoords[Math.min(rawCoords.length - 1, k + 1)];
      const prevPt = rawCoords[Math.max(0, k - 1)];
      const brng =
        haversineKm(prevPt, nextPt) > 0.001
          ? bearingDeg(prevPt, nextPt)
          : k > 0
            ? bearingDeg(rawCoords[k - 1], pt)
            : 0;
      return {
        lat: pt.lat,
        lng: pt.lng,
        progress,
        altitude,
        bearing: brng,
      };
    });

    const spanKm = haversineKm({ lat: sMinLat, lng: sMinLng }, { lat: sMaxLat, lng: sMaxLng });

    // Comfortable, non-dizzy zoom ranges calibrated for MapLibre's CSS viewport (360px wide on 9:16)
    const rawZoom = zoomForSpanKm(Math.max(spanKm * 1.4, isFlight ? 700 : 45), viewportCssMinPx);
    let idealZoom: number;
    if (cameraMode === 'dynamic') {
      idealZoom = isFlight
        ? clamp(rawZoom, 3.6, 5.8)
        : trip.isLongTrip
          ? clamp(rawZoom, 5.6, 8.6)
          : clamp(rawZoom, 8.4, 10.2);
    } else {
      // 'steady': wide, calm, readable regional zoom — never zooms into dizzy street level!
      idealZoom = isFlight
        ? clamp(rawZoom, 3.5, 5.2)
        : trip.isLongTrip
          ? clamp(rawZoom, 5.2, 7.2)
          : clamp(rawZoom, 7.2, 8.4);
    }

    segments.push({
      tripId: trip.id,
      tripGroupIndex: currentTripGroup,
      mode: trip.mode,
      isFlight,
      startAnimSec: cursorSec,
      endAnimSec: cursorSec + segDur,
      startRealTime: trip.startTime,
      endRealTime: trip.endTime,
      distanceKm: trip.distanceKm,
      cumDistStartKm: cumKm,
      points: animPoints,
      idealZoom,
      boundsCenter: {
        lat: (sMinLat + sMaxLat) / 2,
        lng: (sMinLng + sMaxLng) / 2,
      },
    });

    cursorSec += segDur;
    cumKm += trip.distanceKm;
    const d1 = new Date(trip.startTime);
    days.add(`${d1.getFullYear()}-${d1.getMonth()}-${d1.getDate()}`);
    const entry = modeMap.get(trip.mode) ?? { km: 0, count: 0 };
    entry.km += trip.distanceKm;
    entry.count += 1;
    modeMap.set(trip.mode, entry);
  }

  // Overview framing for 'overview' mode and ending card
  const overviewSpanKm = haversineKm({ lat: minLat, lng: minLng }, { lat: maxLat, lng: maxLng });
  const overviewCenter: LatLng = {
    lat: (minLat + maxLat) / 2,
    lng: (minLng + maxLng) / 2,
  };
  const overviewZoom = clamp(
    zoomForSpanKm(Math.max(overviewSpanKm * 1.35, 60), viewportCssMinPx),
    mapMode === '3d' ? 1.05 : 1.8,
    mapMode === '3d' ? 6.5 : 9.2,
  );
  // For 3D ending poster, frame the full glowing Earth sphere in space (just like Travel Wrapped);
  // for 2D, comfortably frame the full journey with clean margin above the 4-column stat strip.
  const endingZoom =
    mapMode === '3d'
      ? clamp(
          Math.min(
            1.45,
            zoomForSpanKm(Math.max(overviewSpanKm * 1.9, 6500), viewportCssMinPx),
          ),
          0.75,
          1.55,
        )
      : clamp(
          zoomForSpanKm(Math.max(overviewSpanKm * 1.45, 70), viewportCssMinPx),
          1.7,
          8.8,
        );

  // Build normalized miniature route silhouette (max 80 sampled points) for the ending card footer
  const allMiniPts: LatLng[] = [];
  for (const s of segments) {
    if (s.points.length > 0) {
      allMiniPts.push({ lat: s.points[0].lat, lng: s.points[0].lng });
      const lastP = s.points[s.points.length - 1];
      allMiniPts.push({ lat: lastP.lat, lng: lastP.lng });
    }
  }
  const latSpan = Math.max(1e-4, maxLat - minLat);
  const lngSpan = Math.max(1e-4, maxLng - minLng);
  const stepMini = Math.max(1, Math.floor(allMiniPts.length / 80));
  const miniRoutePoints: Array<{ x: number; y: number }> = [];
  for (let i = 0; i < allMiniPts.length; i += stepMini) {
    const p = allMiniPts[i];
    miniRoutePoints.push({
      x: (p.lng - minLng) / lngSpan,
      y: 1 - (p.lat - minLat) / latSpan,
    });
  }
  const firstSeg = segments[0];
  const lastSeg = segments[segments.length - 1];
  const startPoint: LatLng = { lat: firstSeg.points[0].lat, lng: firstSeg.points[0].lng };
  const endPoint: LatLng = {
    lat: lastSeg.points[lastSeg.points.length - 1].lat,
    lng: lastSeg.points[lastSeg.points.length - 1].lng,
  };

  // 3. Build camera zoom track with heavy, nausea-free Gaussian smoothing on ZOOM ONLY.
  // Camera CENTER tracks the character pin directly (in steady/dynamic) so the pin is
  // NEVER pushed off-screen!
  const sampleStep = 1 / 15;
  const sampleCount = Math.max(2, Math.ceil(motionDurationSec / sampleStep) + 1);
  const rawZooms: number[] = [];
  const rawSecs: number[] = [];

  for (let i = 0; i < sampleCount; i++) {
    const sec = Math.min(motionDurationSec, i * sampleStep);
    const sample = samplePositionOnly(segments, sec);
    rawSecs.push(sec);
    rawZooms.push(cameraMode === 'overview' ? overviewZoom : sample.idealZoom);
  }

  // Wide smoothing kernel (~2.2s radius) so zoom glides slowly like a cinema camera
  const radiusIdx = Math.max(4, Math.round(2.2 / sampleStep));
  const sigma = radiusIdx * 0.5;
  const smoothedZooms = rawZooms.map((z0, idx) => {
    if (cameraMode === 'overview') return overviewZoom;
    let wSum = 0;
    let zSum = 0;
    let minNear = z0;
    const lo = Math.max(0, idx - radiusIdx);
    const hi = Math.min(rawZooms.length - 1, idx + radiusIdx);
    for (let j = lo; j <= hi; j++) {
      const d = j - idx;
      const w = Math.exp(-(d * d) / (2 * sigma * sigma));
      wSum += w;
      zSum += rawZooms[j] * w;
      if (rawZooms[j] < minNear) minNear = rawZooms[j];
    }
    const avg = zSum / wSum;
    // Prefer staying slightly wider when a flight is nearby rather than zooming in & right back out
    return avg * 0.65 + minNear * 0.35;
  });

  // Rate-limit zoom velocity (max ~0.9 zoom levels per second) so it never whips back & forth
  const maxStepDelta = 0.9 * sampleStep;
  for (let i = 1; i < smoothedZooms.length; i++) {
    const diff = smoothedZooms[i] - smoothedZooms[i - 1];
    if (Math.abs(diff) > maxStepDelta) {
      smoothedZooms[i] = smoothedZooms[i - 1] + Math.sign(diff) * maxStepDelta;
    }
  }

  const cameraTrack: CameraKeyframe[] = rawSecs.map((sec, idx) => ({
    sec,
    lat: overviewCenter.lat,
    lng: overviewCenter.lng,
    zoom: clamp(smoothedZooms[idx], 1.8, cameraMode === 'dynamic' ? 10.2 : 8.4),
  }));

  // 4. Build stationary Region-of-Interest scenes for 'region' mode:
  //    Each region (city/province cluster) or flight leg gets a rock-solid fixed camera
  //    framed tightly around its bounding box so there is zero continuous panning nausea,
  //    with a single calm glide transition only when entering a new region.
  const regionScenes = buildRegionScenes(segments, viewportCssMinPx, mapMode);

  // 5. Auto-detect suggested highlight trip photo slots & schedule post-landing showcase pauses
  const photoSlots = detectTripPhotoSlots(segments, homeAnchor, lang);
  const { photoShowcases, photoDurationSec } = buildPhotoShowcaseSchedule(
    photoSlots,
    segments,
    attachedPhotosBySlot,
  );
  const playbackDurationSec = motionDurationSec + photoDurationSec;

  const modeBreakdown = Array.from(modeMap.entries())
    .map(([mode, v]) => ({ mode, km: v.km, count: v.count }))
    .sort((a, b) => b.km - a.km);

  const computedFlightCount = segments.filter((s) => s.isFlight).length;

  return {
    segments,
    cameraTrack,
    regionScenes,
    photoSlots,
    photoShowcases,
    cameraMode,
    mapMode,
    motionDurationSec,
    photoDurationSec,
    playbackDurationSec,
    endingDurationSec: ENDING_CARD_SEC,
    totalDurationSec: playbackDurationSec + ENDING_CARD_SEC,
    totalDistanceKm: summaryStats ? Math.max(cumKm, summaryStats.distanceKm) : cumKm,
    tripCount: rawTrips.length,
    flightCount: summaryStats?.flightCount ?? computedFlightCount,
    dayCount: summaryStats?.dayCount ?? days.size,
    spanDays: summaryStats?.spanDays ?? Math.max(1, Math.round((lastSeg.endRealTime - firstSeg.startRealTime) / 86_400_000) + 1),
    placesCount: summaryStats?.placesCount ?? Math.max(1, rawTrips.length),
    countries: summaryStats?.countries ?? [],
    majorStops: summaryStats?.majorStops ?? [],
    longestHopKm: summaryStats?.longestHopKm ?? Math.max(...segments.map((s) => s.distanceKm), 0),
    longestHopTime: summaryStats?.longestHopTime ?? firstSeg.startRealTime,
    farthestFromStartKm: summaryStats?.farthestFromStartKm ?? 0,
    biggestDayKm: summaryStats?.biggestDayKm ?? 0,
    biggestDayTime: summaryStats?.biggestDayTime ?? firstSeg.startRealTime,
    startTime: firstSeg.startRealTime,
    endTime: lastSeg.endRealTime,
    startPoint,
    endPoint,
    miniRoutePoints,
    overviewCenter,
    overviewZoom,
    endingZoom,
    modeBreakdown,
  };
}

function findSegmentIndex(segments: AnimatedSegment[], sec: number): number {
  let lo = 0;
  let hi = segments.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (sec < segments[mid].startAnimSec) {
      hi = mid - 1;
    } else if (sec > segments[mid].endAnimSec) {
      lo = mid + 1;
    } else {
      return mid;
    }
  }
  return clamp(lo, 0, segments.length - 1);
}

function samplePositionOnly(
  segments: AnimatedSegment[],
  sec: number,
): {
  segIdx: number;
  segProgress: number;
  lat: number;
  lng: number;
  bearing: number;
  altitude: number;
  mode: TransportMode;
  realTime: number;
  cumulativeKm: number;
  idealZoom: number;
} {
  const segIdx = findSegmentIndex(segments, sec);
  const seg = segments[segIdx];
  const dur = Math.max(1e-6, seg.endAnimSec - seg.startAnimSec);
  const segProgress = clamp((sec - seg.startAnimSec) / dur, 0, 1);

  const pts = seg.points;
  let pIdx = 0;
  for (let i = 0; i < pts.length - 1; i++) {
    if (pts[i + 1].progress >= segProgress) {
      pIdx = i;
      break;
    }
    pIdx = i;
  }
  const p0 = pts[pIdx];
  const p1 = pts[Math.min(pts.length - 1, pIdx + 1)];
  const span = Math.max(1e-6, p1.progress - p0.progress);
  const localT = clamp((segProgress - p0.progress) / span, 0, 1);

  const lat = lerp(p0.lat, p1.lat, localT);
  const lng = lerp(p0.lng, p1.lng, localT);
  const altitude = lerp(p0.altitude, p1.altitude, localT);
  const bearing = lerpAngleDeg(p0.bearing, p1.bearing, localT);
  const realTime = lerp(seg.startRealTime, seg.endRealTime, segProgress);
  const cumulativeKm = seg.cumDistStartKm + seg.distanceKm * segProgress;

  return {
    segIdx,
    segProgress,
    lat,
    lng,
    bearing,
    altitude,
    mode: seg.mode,
    realTime,
    cumulativeKm,
    idealZoom: seg.idealZoom,
  };
}

export function sampleFrameState(track: AnimationTrack, sec: number): FrameState {
  const clampedSec = clamp(sec, 0, track.totalDurationSec);
  const isEnding = clampedSec >= track.playbackDurationSec;
  const endingProgress = isEnding
    ? clamp((clampedSec - track.playbackDurationSec) / track.endingDurationSec, 0, 1)
    : 0;

  if (track.segments.length === 0) {
    return {
      sec: clampedSec,
      motionSec: 0,
      isEnding,
      endingProgress,
      activePhotoShowcase: null,
      photoShowcaseProgress: 0,
      lat: track.overviewCenter.lat,
      lng: track.overviewCenter.lng,
      bearing: 0,
      mode: 'car',
      altitude: 0,
      realTime: Date.now(),
      cumulativeKm: 0,
      activeSegmentIndex: -1,
      activeSegmentProgress: 0,
      cameraCenter: track.overviewCenter,
      cameraZoom: track.overviewZoom,
      cameraPitch: 0,
    };
  }

  // Map playback time -> active concurrent photo showcase (map & character keep moving smoothly!)
  const motionSec = isEnding ? track.motionDurationSec : Math.min(clampedSec, track.motionDurationSec);
  let activePhotoShowcase: PhotoShowcaseEvent | null = null;
  let photoShowcaseProgress = 0;

  if (!isEnding && track.photoShowcases.length > 0) {
    for (const ev of track.photoShowcases) {
      if (motionSec >= ev.revealStartAnimSec && motionSec <= ev.endAnimSec) {
        activePhotoShowcase = ev;
        const revealDur = Math.max(0.05, ev.endAnimSec - ev.revealStartAnimSec);
        photoShowcaseProgress = clamp((motionSec - ev.revealStartAnimSec) / revealDur, 0, 1);
        break;
      }
    }
  }

  const pos = samplePositionOnly(track.segments, motionSec);

  // Interpolate smoothed zoom
  const cam = track.cameraTrack;
  const step = track.motionDurationSec / Math.max(1, cam.length - 1);
  const fIdx = step > 0 ? motionSec / step : 0;
  const i0 = clamp(Math.floor(fIdx), 0, cam.length - 1);
  const i1 = clamp(i0 + 1, 0, cam.length - 1);
  const t = clamp(fIdx - i0, 0, 1);

  let camZoom = lerp(cam[i0].zoom, cam[i1].zoom, t);

  // Camera center & zoom:
  // - 'region': rock-solid fixed camera per Region of Interest (smooth 0.55s glide only between regions)
  // - 'overview': stays completely still on the full journey overview
  // - 'steady' / 'dynamic': locked directly on the character pin so the pin is ALWAYS dead-center
  let camLat: number;
  let camLng: number;

  if (track.cameraMode === 'region' && track.regionScenes.length > 0) {
    const regionCam = sampleRegionCamera(track.regionScenes, motionSec);
    camLat = regionCam.lat;
    camLng = regionCam.lng;
    camZoom = regionCam.zoom;
  } else if (track.cameraMode === 'overview') {
    camLat = track.overviewCenter.lat;
    camLng = track.overviewCenter.lng;
  } else {
    camLat = pos.lat;
    camLng = pos.lng;
  }

  // 3D mode tilts the globe horizon cinematically during travel (32°-44° when closer, gentler when zoomed out)
  // and eases flat to 0° for the full round Earth summary at the end.
  let camPitch = 0;
  if (track.mapMode === '3d') {
    const zoomRatio = clamp((camZoom - 1.5) / 5.5, 0, 1);
    camPitch = lerp(18, 42, zoomRatio);
  }

  if (isEnding) {
    const ease = 1 - Math.pow(1 - Math.min(1, endingProgress * 2.2), 3);
    camLat = lerp(camLat, track.overviewCenter.lat, ease);
    camLng = lerp(camLng, track.overviewCenter.lng, ease);
    camZoom = lerp(camZoom, track.endingZoom, ease);
    camPitch = lerp(camPitch, 0, ease);
  }

  return {
    sec: clampedSec,
    motionSec,
    isEnding,
    endingProgress,
    activePhotoShowcase,
    photoShowcaseProgress,
    lat: pos.lat,
    lng: pos.lng,
    bearing: pos.bearing,
    mode: pos.mode,
    altitude: pos.altitude,
    realTime: pos.realTime,
    cumulativeKm: pos.cumulativeKm,
    activeSegmentIndex: pos.segIdx,
    activeSegmentProgress: pos.segProgress,
    cameraCenter: { lat: camLat, lng: camLng },
    cameraZoom: camZoom,
    cameraPitch: camPitch,
  };
}

function stableDateKey(ms: number): string {
  const d = new Date(ms);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/**
 * Auto-suggests highlight trip photo slots (e.g. "Feb 20 – Mar 1 · Osaka trip", "Mar 4 – Mar 10 · Taipei trip").
 * Splits multi-city away trips when a subsequent flight lands in a distant destination (> 250 km away),
 * and skips pure home-return legs so every slot corresponds to a real visited destination!
 */
function detectTripPhotoSlots(
  segments: AnimatedSegment[],
  homeAnchor: LatLng,
  lang: Lang,
): TripPhotoSlot[] {
  if (segments.length === 0) return [];
  const HOME_RADIUS_KM = 75;

  interface DestBlock {
    tripGroupIndex: number;
    arrivalSeg: AnimatedSegment;
    lastSeg: AnimatedSegment;
    anchor: LatLng;
    startTime: number;
    endTime: number;
  }

  const blocks: DestBlock[] = [];
  let active: DestBlock | null = null;

  const flushActive = () => {
    if (active) {
      blocks.push(active);
      active = null;
    }
  };

  for (const seg of segments) {
    const endPt = seg.points[seg.points.length - 1];
    const endAtHome = haversineKm(endPt, homeAnchor) <= HOME_RADIUS_KM;

    if (seg.tripGroupIndex === 0) {
      flushActive();
      continue;
    }

    if (!active) {
      // Only start a destination slot when arriving AWAY from home
      if (!endAtHome) {
        active = {
          tripGroupIndex: seg.tripGroupIndex,
          arrivalSeg: seg,
          lastSeg: seg,
          anchor: { lat: endPt.lat, lng: endPt.lng },
          startTime: seg.startRealTime,
          endTime: seg.endRealTime,
        };
      }
      continue;
    }

    // Returning home closes the current destination block (keep arrival time as trip end)
    if (endAtHome) {
      active.endTime = Math.max(active.endTime, seg.startRealTime);
      flushActive();
      continue;
    }

    // If a new away trip group starts, or a flight lands in a distant new destination (> 250 km), start a new slot
    const distFromAnchor = haversineKm(endPt, active.anchor);
    if (
      seg.tripGroupIndex !== active.tripGroupIndex ||
      (seg.isFlight && distFromAnchor > 250)
    ) {
      flushActive();
      active = {
        tripGroupIndex: seg.tripGroupIndex,
        arrivalSeg: seg,
        lastSeg: seg,
        anchor: { lat: endPt.lat, lng: endPt.lng },
        startTime: seg.startRealTime,
        endTime: seg.endRealTime,
      };
      continue;
    }

    // Still exploring the same destination (local trains, buses, cars, walks)
    active.lastSeg = seg;
    active.endTime = Math.max(active.endTime, seg.endRealTime);
  }
  flushActive();

  // Fallback if the user selected a purely local date range with no away trips: suggest the main highlight stop
  if (blocks.length === 0 && segments.length > 0) {
    const longest = [...segments].sort((a, b) => b.distanceKm - a.distanceKm)[0];
    if (longest && longest.distanceKm >= 5) {
      const endPt = longest.points[longest.points.length - 1];
      blocks.push({
        tripGroupIndex: longest.tripGroupIndex,
        arrivalSeg: longest,
        lastSeg: segments[segments.length - 1],
        anchor: { lat: endPt.lat, lng: endPt.lng },
        startTime: segments[0].startRealTime,
        endTime: segments[segments.length - 1].endRealTime,
      });
    }
  }

  const usedIds = new Set<string>();
  const slots: TripPhotoSlot[] = [];

  for (const b of blocks) {
    const cityInfo = lookupNearestCity(b.anchor.lat, b.anchor.lng, lang, 160);
    const cityEnInfo = lookupNearestCity(b.anchor.lat, b.anchor.lng, 'en', 160);
    const city = cityInfo?.city ?? (lang === 'th' ? 'ทริปไฮไลต์' : 'Destination');
    const country = cityInfo?.country ?? '';
    const flag = cityInfo?.flag ?? '📍';
    const durationDays = Math.max(1, Math.round((b.endTime - b.startTime) / 86_400_000) + 1);

    // Trigger moment right after landing + a brief settle delay scaled by trip length
    const arrivalEnd = b.arrivalSeg.endAnimSec;
    const stayEnd = b.lastSeg.endAnimSec;
    const stayMotionDur = Math.max(0, stayEnd - arrivalEnd);
    const waitFrac = clamp(0.22 + Math.min(durationDays, 10) * 0.03, 0.22, 0.5);
    const postLandingMove =
      stayMotionDur > 0.15 ? clamp(stayMotionDur * waitFrac, Math.min(0.35, stayMotionDur), 1.6) : 0;
    const triggerMotionSec = arrivalEnd + postLandingMove;

    // Language-independent stable slot ID so attached photos persist across EN <-> TH switches
    const citySlug = (cityEnInfo?.city ?? `${Math.round(b.anchor.lat * 10)}_${Math.round(b.anchor.lng * 10)}`)
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-');
    let id = `slot-${citySlug}-${stableDateKey(b.startTime)}`;
    let suffix = 2;
    while (usedIds.has(id)) {
      id = `slot-${citySlug}-${stableDateKey(b.startTime)}-${suffix++}`;
    }
    usedIds.add(id);

    slots.push({
      id,
      tripGroupIndex: b.tripGroupIndex,
      city,
      country,
      flag,
      startTime: b.startTime,
      endTime: b.endTime,
      durationDays,
      anchorLat: b.anchor.lat,
      anchorLng: b.anchor.lng,
      triggerMotionSec,
    });
  }

  return slots;
}

function buildPhotoShowcaseSchedule(
  slots: TripPhotoSlot[],
  segments: AnimatedSegment[],
  attachedPhotosBySlot?: Map<string, AttachedPhoto[]>,
): { photoShowcases: PhotoShowcaseEvent[]; photoDurationSec: number } {
  if (!attachedPhotosBySlot || attachedPhotosBySlot.size === 0 || slots.length === 0) {
    return { photoShowcases: [], photoDurationSec: 0 };
  }

  const totalMotionSec =
    segments.length > 0 ? segments[segments.length - 1].endAnimSec : 0;

  const activeSlots = slots
    .map((slot) => ({ slot, photos: attachedPhotosBySlot.get(slot.id) ?? [] }))
    .filter((entry) => entry.photos.length > 0)
    .sort((a, b) => a.slot.triggerMotionSec - b.slot.triggerMotionSec);

  if (activeSlots.length === 0) {
    return { photoShowcases: [], photoDurationSec: 0 };
  }

  // Schedule floating photo cards CONCURRENTLY while the character keeps moving on the map!
  // Zero freezing: plane lands -> character moves for a brief settle beat (scaled to trip length)
  // -> floating photo pops smoothly above the moving character -> tucks away before next trip/ending.
  const showcases: PhotoShowcaseEvent[] = [];

  for (let i = 0; i < activeSlots.length; i++) {
    const { slot, photos } = activeSlots[i];
    const nextStart =
      i + 1 < activeSlots.length
        ? activeSlots[i + 1].slot.triggerMotionSec - 0.25
        : totalMotionSec - 0.15;

    const perPhotoSec =
      photos.length === 1
        ? clamp(2.4 + Math.log2(slot.durationDays) * 0.45, 2.4, 4.0)
        : clamp(1.9 + Math.log2(slot.durationDays) * 0.22, 1.9, 2.6);
    const desiredDur = perPhotoSec * photos.length;

    const revealStart = clamp(slot.triggerMotionSec, 0.2, Math.max(0.2, totalMotionSec - 1.2));
    const maxEnd = Math.max(revealStart + 1.0, Math.min(totalMotionSec - 0.1, nextStart));
    const revealEnd = Math.min(maxEnd, revealStart + desiredDur);

    showcases.push({
      slotId: slot.id,
      triggerMotionSec: slot.triggerMotionSec,
      startAnimSec: revealStart,
      revealStartAnimSec: revealStart,
      endAnimSec: revealEnd,
      lat: slot.anchorLat,
      lng: slot.anchorLng,
      city: slot.city,
      country: slot.country,
      flag: slot.flag,
      startTime: slot.startTime,
      endTime: slot.endTime,
      durationDays: slot.durationDays,
      photos,
    });
  }

  return { photoShowcases: showcases, photoDurationSec: 0 };
}

function buildRegionScenes(
  segments: AnimatedSegment[],
  viewportCssMinPx: number,
  mapMode: MapMode = '2d',
): RegionScene[] {
  if (segments.length === 0) return [];

  interface SceneBuilder {
    startAnimSec: number;
    endAnimSec: number;
    minLat: number;
    maxLat: number;
    minLng: number;
    maxLng: number;
    isFlight: boolean;
  }

  const scenes: RegionScene[] = [];
  let current: SceneBuilder | null = null;

  const flushCurrent = () => {
    if (!current) return;
    const spanKm = haversineKm(
      { lat: current.minLat, lng: current.minLng },
      { lat: current.maxLat, lng: current.maxLng },
    );
    const center: LatLng = {
      lat: (current.minLat + current.maxLat) / 2,
      lng: (current.minLng + current.maxLng) / 2,
    };
    const zoom = current.isFlight
      ? clamp(
          zoomForSpanKm(Math.max(spanKm * 1.4, 420), viewportCssMinPx),
          mapMode === '3d' ? 1.5 : 2.3,
          mapMode === '3d' ? 4.8 : 6.4,
        )
      : clamp(
          zoomForSpanKm(Math.max(spanKm * 1.45, 22), viewportCssMinPx),
          mapMode === '3d' ? 4.4 : 5.6,
          mapMode === '3d' ? 7.6 : 9.8,
        );

    scenes.push({
      startAnimSec: current.startAnimSec,
      endAnimSec: current.endAnimSec,
      center,
      zoom,
      isFlight: current.isFlight,
    });
    current = null;
  };

  for (const seg of segments) {
    let sMinLat = Infinity;
    let sMaxLat = -Infinity;
    let sMinLng = Infinity;
    let sMaxLng = -Infinity;
    for (const p of seg.points) {
      if (p.lat < sMinLat) sMinLat = p.lat;
      if (p.lat > sMaxLat) sMaxLat = p.lat;
      if (p.lng < sMinLng) sMinLng = p.lng;
      if (p.lng > sMaxLng) sMaxLng = p.lng;
    }
    const segSpanKm = haversineKm({ lat: sMinLat, lng: sMinLng }, { lat: sMaxLat, lng: sMaxLng });

    // Flights & very long inter-city legs get their own stationary wide arc scene
    if (seg.isFlight || segSpanKm > 340) {
      flushCurrent();
      current = {
        startAnimSec: seg.startAnimSec,
        endAnimSec: seg.endAnimSec,
        minLat: sMinLat,
        maxLat: sMaxLat,
        minLng: sMinLng,
        maxLng: sMaxLng,
        isFlight: true,
      };
      flushCurrent();
      continue;
    }

    if (current && !current.isFlight) {
      const mMinLat = Math.min(current.minLat, sMinLat);
      const mMaxLat = Math.max(current.maxLat, sMaxLat);
      const mMinLng = Math.min(current.minLng, sMinLng);
      const mMaxLng = Math.max(current.maxLng, sMaxLng);
      const mergedSpanKm = haversineKm({ lat: mMinLat, lng: mMinLng }, { lat: mMaxLat, lng: mMaxLng });

      // Keep consecutive trips in the same stationary Region of Interest up to ~260 km span
      if (mergedSpanKm <= 260) {
        current.endAnimSec = seg.endAnimSec;
        current.minLat = mMinLat;
        current.maxLat = mMaxLat;
        current.minLng = mMinLng;
        current.maxLng = mMaxLng;
        continue;
      }
      flushCurrent();
    }

    current = {
      startAnimSec: seg.startAnimSec,
      endAnimSec: seg.endAnimSec,
      minLat: sMinLat,
      maxLat: sMaxLat,
      minLng: sMinLng,
      maxLng: sMaxLng,
      isFlight: false,
    };
  }
  flushCurrent();

  return scenes;
}

function sampleRegionCamera(
  scenes: RegionScene[],
  sec: number,
): { lat: number; lng: number; zoom: number } {
  let idx = 0;
  for (let i = 0; i < scenes.length; i++) {
    if (sec >= scenes[i].startAnimSec) {
      idx = i;
    } else {
      break;
    }
  }

  const curr = scenes[idx];
  if (idx === 0) {
    return { lat: curr.center.lat, lng: curr.center.lng, zoom: curr.zoom };
  }

  const prev = scenes[idx - 1];
  const sceneDur = Math.max(0.05, curr.endAnimSec - curr.startAnimSec);
  const transitionSec = Math.min(0.55, sceneDur * 0.28);
  const elapsed = sec - curr.startAnimSec;

  if (elapsed >= transitionSec || transitionSec <= 1e-4) {
    // 100% locked stationary camera inside the region!
    return { lat: curr.center.lat, lng: curr.center.lng, zoom: curr.zoom };
  }

  // Smooth ease-in-out glide once when transitioning to the new region
  const t = clamp(elapsed / transitionSec, 0, 1);
  const ease = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
  return {
    lat: lerp(prev.center.lat, curr.center.lat, ease),
    lng: lerp(prev.center.lng, curr.center.lng, ease),
    zoom: lerp(prev.zoom, curr.zoom, ease),
  };
}
