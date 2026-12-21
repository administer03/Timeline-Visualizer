import { bearingDeg, haversineKm, offsetPoint } from '../map/geo';
import type { LatLng, TimelineTrip, VisitCluster } from './types';

export interface PrivacyZone {
  shiftedCenter: LatLng;
  radiusKm: number;
}

/**
 * Selects the top 2 distinct most-visited places (typically home & work)
 * and shifts each circle's center slightly in a deterministic direction
 * so the exact coordinate cannot be recovered from the circle edge.
 */
export function buildPrivacyZones(clusters: VisitCluster[], radiusKm: number): PrivacyZone[] {
  if (clusters.length === 0 || radiusKm <= 0) return [];
  const zones: PrivacyZone[] = [];

  for (const c of clusters) {
    if (zones.length >= 2) break;
    const tooClose = zones.some(
      (z) => haversineKm(z.shiftedCenter, c) < Math.max(radiusKm * 1.4, 5),
    );
    if (tooClose) continue;

    const seed = Math.abs(Math.sin(c.lat * 12.9898 + c.lng * 78.233) * 43758.5453);
    const frac = seed - Math.floor(seed);
    const shiftAngle = frac * 360;
    const shiftDist = radiusKm * (0.2 + frac * 0.2);
    const shiftedCenter = offsetPoint(c, shiftDist, shiftAngle);

    zones.push({ shiftedCenter, radiusKm });
  }

  return zones;
}

function isInsideAnyZone(point: LatLng, zones: PrivacyZone[]): boolean {
  return zones.some((z) => haversineKm(z.shiftedCenter, point) < z.radiusKm);
}

/**
 * Pushes any coordinate inside a privacy zone out to the edge of the shifted circle.
 */
export function fuzzPoint(point: LatLng, zones: PrivacyZone[]): LatLng {
  let current = point;
  for (const zone of zones) {
    const d = haversineKm(zone.shiftedCenter, current);
    if (d < zone.radiusKm) {
      const brng =
        d < 0.01
          ? (Math.abs(Math.sin(current.lat * 91.7 + current.lng * 47.3)) * 360) % 360
          : bearingDeg(zone.shiftedCenter, current);
      current = offsetPoint(zone.shiftedCenter, zone.radiusKm, brng);
    }
  }
  return current;
}

/**
 * Returns trips with coordinates fuzzed if hideHomeWork is enabled.
 * Drops purely local trips that stay 100% inside a hidden zone so the map
 * doesn't draw a noisy spiderweb ring around home/work.
 */
export function applyPrivacyToTrips(
  trips: TimelineTrip[],
  clusters: VisitCluster[],
  enabled: boolean,
  radiusKm: number,
): TimelineTrip[] {
  if (!enabled || radiusKm <= 0) return trips;
  const zones = buildPrivacyZones(clusters, radiusKm);
  if (zones.length === 0) return trips;

  const result: TimelineTrip[] = [];
  for (const trip of trips) {
    // If every single point of a trip lies inside a hidden zone, omit it cleanly
    const allInside = trip.points.every((pt) => isInsideAnyZone(pt, zones));
    if (allInside && !trip.isLongTrip) {
      continue;
    }

    const newPoints = trip.points.map((pt) => {
      const fuzzed = fuzzPoint(pt, zones);
      return { ...pt, lat: fuzzed.lat, lng: fuzzed.lng };
    });

    result.push({
      ...trip,
      points: newPoints,
    });
  }

  return result.length > 0 ? result : trips;
}
