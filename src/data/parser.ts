import { haversineKm, isOverseasCrossing } from '../map/geo';
import type {
  LatLng,
  ParsedTimeline,
  TimelineTrip,
  TrackPoint,
  TransportMode,
  VisitCluster,
  VisitRecord,
} from './types';

function parseLatLngString(raw?: string): LatLng | null {
  if (!raw || typeof raw !== 'string') return null;
  const cleaned = raw.replace(/°/g, '').trim();
  const parts = cleaned.split(',');
  if (parts.length !== 2) return null;
  const lat = Number(parts[0].trim());
  const lng = Number(parts[1].trim());
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  if (Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;
  if (lat === 0 && lng === 0) return null;
  return { lat, lng };
}

function mapGoogleActivityType(rawType?: string): TransportMode {
  if (!rawType) return 'unknown';
  const t = rawType.toUpperCase();
  switch (t) {
    case 'FLYING':
      return 'flying';
    case 'IN_PASSENGER_VEHICLE':
    case 'IN_VEHICLE':
    case 'IN_ROAD_VEHICLE':
    case 'DRIVING':
    case 'IN_TAXI':
      return 'car';
    case 'MOTORCYCLING':
      return 'motorcycle';
    case 'IN_BUS':
      return 'bus';
    case 'IN_TRAIN':
    case 'IN_RAIL_VEHICLE':
      return 'train';
    case 'IN_SUBWAY':
    case 'IN_TRAM':
      return 'subway';
    case 'IN_FERRY':
    case 'BOATING':
    case 'SAILING':
      return 'ferry';
    case 'CYCLING':
    case 'ON_BICYCLE':
      return 'cycling';
    case 'WALKING':
    case 'RUNNING':
    case 'ON_FOOT':
    case 'HIKING':
      return 'walking';
    default:
      return 'unknown';
  }
}

export function inferModeFromMotion(
  distanceKm: number,
  durationMs: number,
  start?: LatLng,
  end?: LatLng,
): TransportMode {
  if (start && end && isOverseasCrossing(start, end)) {
    return 'flying';
  }
  // Very long single-leg distances (> 750 km) without explicit train label are flights
  if (distanceKm >= 750) {
    return 'flying';
  }
  const hours = Math.max(0.01, durationMs / 3_600_000);
  const speedKmh = distanceKm / hours;
  if (distanceKm >= 200 && speedKmh >= 135) return 'flying';
  if (speedKmh >= 220 && distanceKm >= 80) return 'flying';
  if (speedKmh >= 22) return 'car';
  if (speedKmh >= 10) return 'cycling';
  return 'walking';
}

/**
 * Upgrades mislabeled long-haul or cross-ocean legs (e.g. Thailand -> Japan mislabeled
 * by Google as IN_PASSENGER_VEHICLE due to airplane mode / layovers) to 'flying'.
 */
function shouldUpgradeToFlight(
  mode: TransportMode,
  start: LatLng,
  end: LatLng,
  straightDistKm: number,
  durationMs: number,
  intermediatePointCount: number,
): boolean {
  if (mode === 'flying') return true;
  // Physically impossible to drive or take a train across open sea between separate landmasses
  if (isOverseasCrossing(start, end) && !(mode === 'ferry' && straightDistKm < 250)) {
    return true;
  }
  // Any massive straight-line jump >= 1,100 km is a flight regardless of layover duration
  if (straightDistKm >= 1100) {
    return true;
  }
  // Sparse straight hop >= 450 km with no intermediate road tracking points (keep explicit trains < 950 km)
  if (straightDistKm >= 450 && intermediatePointCount <= 1 && mode !== 'train') {
    return true;
  }
  const hours = Math.max(0.05, durationMs / 3_600_000);
  const speedKmh = straightDistKm / hours;
  if (mode === 'train') {
    // High-speed rail can cruise ~250-300 km/h; only upgrade if clearly faster than rail
    return straightDistKm >= 300 && speedKmh >= 340;
  }
  return straightDistKm >= 220 && speedKmh >= 180;
}

/**
 * Splits a multi-point segment if it contains an embedded flight jump (e.g. an overseas hop
 * or a sudden >= 380 km gap with zero intermediate points), ensuring each sub-leg has the
 * physically correct mode and clean geodesic flight arc.
 */
function splitMixedFlightSegments(
  baseId: string,
  mode: TransportMode,
  points: TrackPoint[],
  reportedDistKm: number,
): TimelineTrip[] {
  if (mode === 'flying' || points.length <= 2) {
    const start = points[0];
    const end = points[points.length - 1];
    const straight = haversineKm(start, end);
    const dur = Math.max(1000, end.time - start.time);
    const finalMode: TransportMode = shouldUpgradeToFlight(
      mode,
      start,
      end,
      straight,
      dur,
      Math.max(0, points.length - 2),
    )
      ? 'flying'
      : mode;

    const finalPts =
      finalMode === 'flying'
        ? [
            { ...start, mode: 'flying' as const },
            { ...end, mode: 'flying' as const },
          ]
        : points.map((p) => ({ ...p, mode: finalMode }));

    const finalDist =
      finalMode === 'flying' ? straight : Math.max(computePathDistance(finalPts), reportedDistKm);

    return [
      {
        id: baseId,
        startTime: start.time,
        endTime: Math.max(start.time + 1000, end.time),
        mode: finalMode,
        distanceKm: finalDist,
        points: finalPts,
        isLongTrip: finalDist >= 15 || finalMode === 'flying',
      },
    ];
  }

  // Scan consecutive point pairs for embedded overseas or massive unrecorded jumps
  const results: TimelineTrip[] = [];
  let groundBuf: TrackPoint[] = [points[0]];

  const flushGround = () => {
    if (groundBuf.length < 2) {
      groundBuf = [];
      return;
    }
    const dist = computePathDistance(groundBuf);
    if (dist >= 0.05) {
      const start = groundBuf[0];
      const end = groundBuf[groundBuf.length - 1];
      const finalMode: TransportMode = shouldUpgradeToFlight(
        mode,
        start,
        end,
        haversineKm(start, end),
        Math.max(1000, end.time - start.time),
        Math.max(0, groundBuf.length - 2),
      )
        ? 'flying'
        : mode;
      const pts =
        finalMode === 'flying'
          ? [
              { ...start, mode: 'flying' as const },
              { ...end, mode: 'flying' as const },
            ]
          : groundBuf.map((p) => ({ ...p, mode: finalMode }));
      const finalDist = finalMode === 'flying' ? haversineKm(start, end) : dist;
      results.push({
        id: `${baseId}-g${results.length}`,
        startTime: start.time,
        endTime: Math.max(start.time + 1000, end.time),
        mode: finalMode,
        distanceKm: finalDist,
        points: pts,
        isLongTrip: finalDist >= 15 || finalMode === 'flying',
      });
    }
    groundBuf = [];
  };

  for (let k = 1; k < points.length; k++) {
    const prev = points[k - 1];
    const curr = points[k];
    const hopKm = haversineKm(prev, curr);
    const isFlightJump =
      isOverseasCrossing(prev, curr) ||
      hopKm >= 450 ||
      (hopKm >= 260 && mode !== 'train' && hopKm / Math.max(0.05, (curr.time - prev.time) / 3_600_000) >= 180);

    if (isFlightJump) {
      flushGround();
      results.push({
        id: `${baseId}-f${results.length}`,
        startTime: prev.time,
        endTime: Math.max(prev.time + 1000, curr.time),
        mode: 'flying',
        distanceKm: hopKm,
        points: [
          { ...prev, mode: 'flying' },
          { ...curr, mode: 'flying' },
        ],
        isLongTrip: true,
      });
      groundBuf = [curr];
    } else {
      groundBuf.push(curr);
    }
  }
  flushGround();

  if (results.length === 1 && results[0].mode !== 'flying') {
    results[0].distanceKm = Math.max(results[0].distanceKm, reportedDistKm);
  }
  return results;
}

function emptyModeCounts(): Record<TransportMode, number> {
  return {
    flying: 0,
    car: 0,
    motorcycle: 0,
    bus: 0,
    train: 0,
    subway: 0,
    ferry: 0,
    cycling: 0,
    walking: 0,
    unknown: 0,
  };
}

function buildVisitClusters(visits: VisitRecord[]): VisitCluster[] {
  // Spatial grid cell ~ 1.1 km (0.01 deg)
  const grid = new Map<string, { latSum: number; lngSum: number; count: number; totalDurationMs: number }>();
  for (const v of visits) {
    const durationMs = Math.max(60_000, v.endTime - v.startTime);
    const key = `${Math.round(v.lat * 100)},${Math.round(v.lng * 100)}`;
    const existing = grid.get(key);
    if (existing) {
      existing.latSum += v.lat;
      existing.lngSum += v.lng;
      existing.count += 1;
      existing.totalDurationMs += durationMs;
    } else {
      grid.set(key, {
        latSum: v.lat,
        lngSum: v.lng,
        count: 1,
        totalDurationMs: durationMs,
      });
    }
  }

  return Array.from(grid.values())
    .map((c) => ({
      lat: c.latSum / c.count,
      lng: c.lngSum / c.count,
      count: c.count,
      totalDurationMs: c.totalDurationMs,
    }))
    .sort((a, b) => {
      // Rank primarily by dwell time + visit frequency
      const scoreA = a.totalDurationMs / 3_600_000 + a.count * 2;
      const scoreB = b.totalDurationMs / 3_600_000 + b.count * 2;
      return scoreB - scoreA;
    });
}

function computePathDistance(points: TrackPoint[]): number {
  let dist = 0;
  for (let i = 1; i < points.length; i++) {
    dist += haversineKm(points[i - 1], points[i]);
  }
  return dist;
}

/**
 * Remove GPS spikes / duplicate points that are virtually identical.
 */
function cleanPoints(points: TrackPoint[], isFlight: boolean): TrackPoint[] {
  if (points.length <= 2) return points;
  const out: TrackPoint[] = [points[0]];
  for (let i = 1; i < points.length; i++) {
    const prev = out[out.length - 1];
    const curr = points[i];
    const d = haversineKm(prev, curr);
    const isLast = i === points.length - 1;
    // Skip tiny jitter unless it's the final point
    if (!isLast && d < 0.02) continue;
    // Skip impossible ground GPS glitch (> 1500 km in < 30 min) unless flight
    const dtHours = Math.max(0.001, (curr.time - prev.time) / 3_600_000);
    if (!isFlight && d > 500 && d / dtHours > 1200) continue;
    out.push(curr);
  }
  return out;
}

function parseSemanticV2(raw: Record<string, unknown>, fileName: string): ParsedTimeline {
  const segments = Array.isArray(raw.semanticSegments) ? raw.semanticSegments : [];

  // 1. Collect all timestamped timelinePath points & visits
  const pathPoints: Array<{ lat: number; lng: number; time: number }> = [];
  const visits: VisitRecord[] = [];

  interface RawActivity {
    startTime: number;
    endTime: number;
    start: LatLng;
    end: LatLng;
    distanceKm: number;
    mode: TransportMode;
  }
  const activities: RawActivity[] = [];

  for (const seg of segments) {
    if (!seg || typeof seg !== 'object') continue;
    const s = seg as Record<string, unknown>;
    const segStart = typeof s.startTime === 'string' ? Date.parse(s.startTime) : NaN;
    const segEnd = typeof s.endTime === 'string' ? Date.parse(s.endTime) : NaN;

    if (Array.isArray(s.timelinePath)) {
      for (const tp of s.timelinePath) {
        if (!tp || typeof tp !== 'object') continue;
        const pObj = tp as Record<string, unknown>;
        const coords = parseLatLngString(pObj.point as string);
        const t = typeof pObj.time === 'string' ? Date.parse(pObj.time) : segStart;
        if (coords && Number.isFinite(t)) {
          pathPoints.push({ lat: coords.lat, lng: coords.lng, time: t });
        }
      }
    }

    if (s.visit && typeof s.visit === 'object') {
      const visit = s.visit as Record<string, unknown>;
      const top = visit.topCandidate as Record<string, unknown> | undefined;
      const loc = top?.placeLocation as Record<string, unknown> | undefined;
      const coords = parseLatLngString(loc?.latLng as string);
      if (coords && Number.isFinite(segStart) && Number.isFinite(segEnd)) {
        visits.push({
          lat: coords.lat,
          lng: coords.lng,
          startTime: segStart,
          endTime: Math.max(segStart + 60_000, segEnd),
          placeId: typeof top?.placeId === 'string' ? top.placeId : undefined,
        });
      }
    }

    if (s.activity && typeof s.activity === 'object') {
      const act = s.activity as Record<string, unknown>;
      const startCoords = parseLatLngString((act.start as Record<string, unknown>)?.latLng as string);
      const endCoords = parseLatLngString((act.end as Record<string, unknown>)?.latLng as string);
      if (startCoords && endCoords && Number.isFinite(segStart) && Number.isFinite(segEnd)) {
        const top = act.topCandidate as Record<string, unknown> | undefined;
        let mode = mapGoogleActivityType(top?.type as string | undefined);
        const straightDist = haversineKm(startCoords, endCoords);
        const reportedDist =
          typeof act.distanceMeters === 'number' && act.distanceMeters > 0
            ? act.distanceMeters / 1000
            : straightDist;
        const distKm = Math.max(straightDist, reportedDist);
        const durMs = Math.max(1000, segEnd - segStart);
        if (mode === 'unknown') {
          mode = inferModeFromMotion(distKm, durMs, startCoords, endCoords);
        }
        if (shouldUpgradeToFlight(mode, startCoords, endCoords, straightDist, durMs, 0)) {
          // Only pre-upgrade if clearly overseas or >= 1100km or fast; intermediate points checked below too
          if (
            isOverseasCrossing(startCoords, endCoords) ||
            straightDist >= 1100 ||
            straightDist / Math.max(0.05, durMs / 3_600_000) >= (mode === 'train' ? 340 : 180)
          ) {
            mode = 'flying';
          }
        }
        activities.push({
          startTime: segStart,
          endTime: Math.max(segStart + 1000, segEnd),
          start: startCoords,
          end: endCoords,
          distanceKm: distKm,
          mode,
        });
      }
    }
  }

  pathPoints.sort((a, b) => a.time - b.time);
  activities.sort((a, b) => a.startTime - b.startTime);

  const usedPathIndices = new Set<number>();
  const trips: TimelineTrip[] = [];

  // 2. Build trips from activities + matching intermediate timelinePath points
  let pathCursor = 0;
  for (let i = 0; i < activities.length; i++) {
    const act = activities[i];
    const windowStart = act.startTime - 120_000;
    const windowEnd = act.endTime + 120_000;

    while (pathCursor < pathPoints.length && pathPoints[pathCursor].time < windowStart) {
      pathCursor++;
    }

    const innerPts: TrackPoint[] = [];
    let j = pathCursor;
    while (j < pathPoints.length && pathPoints[j].time <= windowEnd) {
      const pp = pathPoints[j];
      innerPts.push({ lat: pp.lat, lng: pp.lng, time: pp.time, mode: act.mode });
      usedPathIndices.add(j);
      j++;
    }

    let pts: TrackPoint[];
    if (act.mode === 'flying') {
      // Flights render cleanly as start -> end geodesic arcs
      pts = [
        { lat: act.start.lat, lng: act.start.lng, time: act.startTime, mode: 'flying' },
        { lat: act.end.lat, lng: act.end.lng, time: act.endTime, mode: 'flying' },
      ];
    } else {
      pts = [{ lat: act.start.lat, lng: act.start.lng, time: act.startTime, mode: act.mode }];
      for (const ip of innerPts) {
        if (ip.time > act.startTime && ip.time < act.endTime) {
          pts.push(ip);
        }
      }
      pts.push({ lat: act.end.lat, lng: act.end.lng, time: act.endTime, mode: act.mode });
      pts = cleanPoints(pts, false);
    }

    const computedDist = computePathDistance(pts);
    const finalDist = act.mode === 'flying' ? haversineKm(act.start, act.end) : Math.max(computedDist, act.distanceKm);
    if (finalDist < 0.05 && pts.length <= 2) continue;

    const splitTrips = splitMixedFlightSegments(`act-${i}`, act.mode, pts, finalDist);
    trips.push(...splitTrips);
  }

  // 3. Turn remaining orphan pathPoints into fallback trips when they show real movement
  const orphans = pathPoints.filter((_, idx) => !usedPathIndices.has(idx));
  let orphanChunk: Array<{ lat: number; lng: number; time: number }> = [];
  const flushOrphanChunk = () => {
    if (orphanChunk.length < 2) {
      orphanChunk = [];
      return;
    }
    const startT = orphanChunk[0].time;
    const endT = orphanChunk[orphanChunk.length - 1].time;
    let dist = 0;
    for (let k = 1; k < orphanChunk.length; k++) {
      dist += haversineKm(orphanChunk[k - 1], orphanChunk[k]);
    }
    if (dist >= 0.3) {
      const mode = inferModeFromMotion(
        dist,
        Math.max(1000, endT - startT),
        orphanChunk[0],
        orphanChunk[orphanChunk.length - 1],
      );
      const pts: TrackPoint[] = cleanPoints(
        orphanChunk.map((p) => ({ lat: p.lat, lng: p.lng, time: p.time, mode })),
        mode === 'flying',
      );
      if (pts.length >= 2) {
        const splitTrips = splitMixedFlightSegments(`path-${trips.length}`, mode, pts, dist);
        trips.push(...splitTrips);
      }
    }
    orphanChunk = [];
  };

  for (const op of orphans) {
    if (orphanChunk.length > 0) {
      const prev = orphanChunk[orphanChunk.length - 1];
      const gapMs = op.time - prev.time;
      if (gapMs > 3 * 3_600_000) {
        flushOrphanChunk();
      }
    }
    orphanChunk.push(op);
  }
  flushOrphanChunk();

  // 4. Bridge missing movements between visits & trips (e.g. flights taken in airplane mode
  //    or visit-only travel days where Google Maps didn't record an activity segment)
  visits.sort((a, b) => a.startTime - b.startTime);
  trips.sort((a, b) => a.startTime - b.startTime);

  interface ChronoAnchor {
    startTime: number;
    endTime: number;
    start: LatLng;
    end: LatLng;
    kind: 'trip' | 'visit';
  }

  const anchors: ChronoAnchor[] = [];
  for (const t of trips) {
    anchors.push({
      startTime: t.startTime,
      endTime: t.endTime,
      start: t.points[0],
      end: t.points[t.points.length - 1],
      kind: 'trip',
    });
  }
  for (const v of visits) {
    // Only add visits that don't overlap inside an existing trip
    const insideTrip = trips.some(
      (t) => v.startTime >= t.startTime - 60_000 && v.endTime <= t.endTime + 60_000,
    );
    if (!insideTrip) {
      anchors.push({
        startTime: v.startTime,
        endTime: v.endTime,
        start: { lat: v.lat, lng: v.lng },
        end: { lat: v.lat, lng: v.lng },
        kind: 'visit',
      });
    }
  }
  anchors.sort((a, b) => a.startTime - b.startTime);

  const bridgedTrips: TimelineTrip[] = [...trips];
  for (let i = 1; i < anchors.length; i++) {
    const prev = anchors[i - 1];
    const curr = anchors[i];
    const gapDistKm = haversineKm(prev.end, curr.start);
    // Only bridge genuine unrecorded travel (> 1.5 km jump where no trip already covers it)
    if (gapDistKm < 1.5) continue;

    // Avoid duplicating if a trip already starts/ends within this gap window
    const gapStart = prev.endTime;
    const gapEnd = Math.max(gapStart + 60_000, curr.startTime);
    const alreadyCovered = trips.some(
      (t) => t.startTime >= gapStart - 120_000 && t.endTime <= gapEnd + 120_000 && t.distanceKm > gapDistKm * 0.5,
    );
    if (alreadyCovered) continue;

    const durationMs = Math.max(60_000, gapEnd - gapStart);
    const mode: TransportMode =
      isOverseasCrossing(prev.end, curr.start) || gapDistKm >= 280
        ? 'flying'
        : inferModeFromMotion(gapDistKm, durationMs, prev.end, curr.start);

    bridgedTrips.push({
      id: `gap-${i}`,
      startTime: gapStart,
      endTime: gapEnd,
      mode,
      distanceKm: gapDistKm,
      points: [
        { lat: prev.end.lat, lng: prev.end.lng, time: gapStart, mode },
        { lat: curr.start.lat, lng: curr.start.lng, time: gapEnd, mode },
      ],
      isLongTrip: gapDistKm >= 15 || mode === 'flying',
    });
  }

  bridgedTrips.sort((a, b) => a.startTime - b.startTime);

  return finalizeTimeline(fileName, 'semantic-v2', bridgedTrips, visits);
}

function parseLegacyRecords(raw: Record<string, unknown>, fileName: string): ParsedTimeline {
  const locations = Array.isArray(raw.locations) ? raw.locations : [];
  const rawPts: Array<{ lat: number; lng: number; time: number; mode: TransportMode }> = [];

  for (const loc of locations) {
    if (!loc || typeof loc !== 'object') continue;
    const l = loc as Record<string, unknown>;
    const latE7 = typeof l.latitudeE7 === 'number' ? l.latitudeE7 : NaN;
    const lngE7 = typeof l.longitudeE7 === 'number' ? l.longitudeE7 : NaN;
    if (!Number.isFinite(latE7) || !Number.isFinite(lngE7)) continue;
    const lat = latE7 / 1e7;
    const lng = lngE7 / 1e7;
    if (Math.abs(lat) > 90 || Math.abs(lng) > 180) continue;

    let time = NaN;
    if (typeof l.timestamp === 'string') time = Date.parse(l.timestamp);
    else if (typeof l.timestampMs === 'string') time = Number(l.timestampMs);
    else if (typeof l.timestampMs === 'number') time = l.timestampMs;
    if (!Number.isFinite(time)) continue;

    let mode: TransportMode = 'unknown';
    if (Array.isArray(l.activity) && l.activity.length > 0) {
      const firstAct = (l.activity[0] as Record<string, unknown>)?.activity;
      if (Array.isArray(firstAct) && firstAct.length > 0) {
        const topType = (firstAct[0] as Record<string, unknown>)?.type as string | undefined;
        mode = mapGoogleActivityType(topType);
      }
    }
    rawPts.push({ lat, lng, time, mode });
  }

  rawPts.sort((a, b) => a.time - b.time);

  // Downsample & split into trips whenever gap > 90 minutes or huge mode jump
  const trips: TimelineTrip[] = [];
  const visits: VisitRecord[] = [];
  let chunk: TrackPoint[] = [];

  const flushChunk = () => {
    if (chunk.length < 2) {
      chunk = [];
      return;
    }
    const dist = computePathDistance(chunk);
    const dur = Math.max(1000, chunk[chunk.length - 1].time - chunk[0].time);
    if (dist < 0.25) {
      visits.push({
        lat: chunk[0].lat,
        lng: chunk[0].lng,
        startTime: chunk[0].time,
        endTime: chunk[chunk.length - 1].time,
      });
      chunk = [];
      return;
    }
    // Majority known mode or inferred
    const counts = new Map<TransportMode, number>();
    for (const p of chunk) {
      if (p.mode !== 'unknown') counts.set(p.mode, (counts.get(p.mode) ?? 0) + 1);
    }
    let dominant: TransportMode = 'unknown';
    let maxC = 0;
    for (const [m, c] of counts.entries()) {
      if (c > maxC) {
        maxC = c;
        dominant = m;
      }
    }
    if (dominant === 'unknown') {
      dominant = inferModeFromMotion(dist, dur, chunk[0], chunk[chunk.length - 1]);
    }
    const cleaned = cleanPoints(
      chunk.map((p) => ({ ...p, mode: dominant })),
      dominant === 'flying',
    );
    if (cleaned.length >= 2) {
      const splitTrips = splitMixedFlightSegments(`rec-${trips.length}`, dominant, cleaned, dist);
      trips.push(...splitTrips);
    }
    chunk = [];
  };

  for (const p of rawPts) {
    if (chunk.length > 0) {
      const prev = chunk[chunk.length - 1];
      const gap = p.time - prev.time;
      const d = haversineKm(prev, p);
      if (gap > 90 * 60_000) {
        if (d < 0.5) {
          visits.push({
            lat: prev.lat,
            lng: prev.lng,
            startTime: prev.time,
            endTime: p.time,
          });
        }
        flushChunk();
      } else if (d < 0.04) {
        continue;
      }
    }
    chunk.push(p);
  }
  flushChunk();

  return finalizeTimeline(fileName, 'legacy-records', trips, visits);
}

export function finalizeTimeline(
  fileName: string,
  sourceFormat: ParsedTimeline['sourceFormat'],
  trips: TimelineTrip[],
  visits: VisitRecord[],
): ParsedTimeline {
  const allPoints: TrackPoint[] = [];
  const modeCounts = emptyModeCounts();
  const yearSet = new Set<number>();
  let totalDistanceKm = 0;
  let minTime = Infinity;
  let maxTime = -Infinity;

  for (const t of trips) {
    modeCounts[t.mode] = (modeCounts[t.mode] ?? 0) + 1;
    totalDistanceKm += t.distanceKm;
    if (t.startTime < minTime) minTime = t.startTime;
    if (t.endTime > maxTime) maxTime = t.endTime;
    yearSet.add(new Date(t.startTime).getFullYear());
    yearSet.add(new Date(t.endTime).getFullYear());
    for (const pt of t.points) {
      allPoints.push(pt);
    }
  }

  for (const v of visits) {
    if (v.startTime < minTime) minTime = v.startTime;
    if (v.endTime > maxTime) maxTime = v.endTime;
    yearSet.add(new Date(v.startTime).getFullYear());
  }

  // Fallback visit clusters from trip start/end points if visits array is empty
  const effectiveVisits: VisitRecord[] =
    visits.length > 0
      ? visits
      : trips.map((t) => ({
          lat: t.points[0].lat,
          lng: t.points[0].lng,
          startTime: t.startTime,
          endTime: t.startTime + 3_600_000,
        }));

  const visitClusters = buildVisitClusters(effectiveVisits);
  const years = Array.from(yearSet).sort((a, b) => b - a);

  return {
    fileName,
    sourceFormat,
    trips,
    allPoints,
    visits: effectiveVisits,
    visitClusters,
    minTime: Number.isFinite(minTime) ? minTime : Date.now(),
    maxTime: Number.isFinite(maxTime) ? maxTime : Date.now(),
    years,
    totalPoints: allPoints.length,
    totalDistanceKm,
    modeCounts,
  };
}

export function parseGoogleTimelineJson(jsonText: string, fileName: string): ParsedTimeline {
  const parsed = JSON.parse(jsonText) as unknown;
  if (!parsed || typeof parsed !== 'object') {
    throw new Error('Invalid JSON structure');
  }

  // iOS Google Maps exports `location-history.json` as a top-level array of semantic segments
  if (Array.isArray(parsed)) {
    const result = parseSemanticV2({ semanticSegments: parsed }, fileName);
    if (result.trips.length === 0) {
      throw new Error('No movement segments found in timeline array');
    }
    return result;
  }

  const obj = parsed as Record<string, unknown>;

  if (Array.isArray(obj.semanticSegments)) {
    const result = parseSemanticV2(obj, fileName);
    if (result.trips.length === 0) {
      throw new Error('No movement segments found in semanticSegments');
    }
    return result;
  }

  if (Array.isArray(obj.locations)) {
    const result = parseLegacyRecords(obj, fileName);
    if (result.trips.length === 0) {
      throw new Error('No movement points found in locations');
    }
    return result;
  }

  throw new Error('Unsupported Google Timeline JSON format');
}
