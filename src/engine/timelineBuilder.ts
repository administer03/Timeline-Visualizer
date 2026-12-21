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
  CameraMode,
  FilteredStats,
  LatLng,
  TimelineTrip,
  TransportMode,
} from '../data/types';

export interface AnimatedSegment {
  tripId: string;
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

export interface AnimationTrack {
  segments: AnimatedSegment[];
  cameraTrack: CameraKeyframe[];
  regionScenes: RegionScene[];
  cameraMode: CameraMode;
  motionDurationSec: number;
  endingDurationSec: number;
  totalDurationSec: number;
  totalDistanceKm: number;
  tripCount: number;
  dayCount: number;
  spanDays: number;
  placesCount: number;
  countries: string[];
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
  isEnding: boolean;
  endingProgress: number; // 0..1 during ending card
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
): AnimationTrack {
  if (rawTrips.length === 0) {
    const fallbackPt = { lat: 13.7563, lng: 100.5018 };
    return {
      segments: [],
      cameraTrack: [],
      regionScenes: [],
      cameraMode,
      motionDurationSec,
      endingDurationSec: ENDING_CARD_SEC,
      totalDurationSec: motionDurationSec + ENDING_CARD_SEC,
      totalDistanceKm: 0,
      tripCount: 0,
      dayCount: 0,
      spanDays: 1,
      placesCount: 0,
      countries: [],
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
      overviewZoom: 4.5,
      endingZoom: 4.0,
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

  for (let i = 0; i < trips.length; i++) {
    const trip = trips[i];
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
    1.8,
    9.2,
  );
  // Slightly wider framing for the ending poster's upper map window
  const endingZoom = clamp(
    zoomForSpanKm(Math.max(overviewSpanKm * 1.65, 80), viewportCssMinPx),
    1.6,
    8.6,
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
  const regionScenes = buildRegionScenes(segments, viewportCssMinPx);

  const modeBreakdown = Array.from(modeMap.entries())
    .map(([mode, v]) => ({ mode, km: v.km, count: v.count }))
    .sort((a, b) => b.km - a.km);

  return {
    segments,
    cameraTrack,
    regionScenes,
    cameraMode,
    motionDurationSec,
    endingDurationSec: ENDING_CARD_SEC,
    totalDurationSec: motionDurationSec + ENDING_CARD_SEC,
    totalDistanceKm: summaryStats ? Math.max(cumKm, summaryStats.distanceKm) : cumKm,
    tripCount: rawTrips.length,
    dayCount: summaryStats?.dayCount ?? days.size,
    spanDays: summaryStats?.spanDays ?? Math.max(1, Math.round((lastSeg.endRealTime - firstSeg.startRealTime) / 86_400_000) + 1),
    placesCount: summaryStats?.placesCount ?? Math.max(1, rawTrips.length),
    countries: summaryStats?.countries ?? [],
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
  const isEnding = clampedSec >= track.motionDurationSec;
  const endingProgress = isEnding
    ? clamp((clampedSec - track.motionDurationSec) / track.endingDurationSec, 0, 1)
    : 0;

  if (track.segments.length === 0) {
    return {
      sec: clampedSec,
      isEnding,
      endingProgress,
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
    };
  }

  const motionSec = Math.min(clampedSec, track.motionDurationSec);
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

  if (isEnding) {
    const ease = 1 - Math.pow(1 - Math.min(1, endingProgress * 2.2), 3);
    camLat = lerp(camLat, track.overviewCenter.lat, ease);
    camLng = lerp(camLng, track.overviewCenter.lng, ease);
    camZoom = lerp(camZoom, track.endingZoom, ease);
  }

  return {
    sec: clampedSec,
    isEnding,
    endingProgress,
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
  };
}

function buildRegionScenes(
  segments: AnimatedSegment[],
  viewportCssMinPx: number,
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
      ? clamp(zoomForSpanKm(Math.max(spanKm * 1.4, 420), viewportCssMinPx), 2.3, 6.4)
      : clamp(zoomForSpanKm(Math.max(spanKm * 1.45, 22), viewportCssMinPx), 5.6, 9.8);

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
