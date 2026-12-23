import { lookupCountryName, lookupNearestCity } from './cities';
import {
  formatMonthDay,
  formatMonthYear,
  formatShortDate,
} from '../i18n/translations';
import { haversineKm } from '../map/geo';
import type {
  DatePreset,
  FilteredStats,
  Lang,
  MajorStop,
  ParsedTimeline,
  TimelineTrip,
  TransportMode,
  VisitRecord,
} from './types';

function dayKey(ms: number): string {
  const d = new Date(ms);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function filterTrips(
  timeline: ParsedTimeline,
  startTime: number,
  endTime: number,
  longTripsOnly: boolean,
): TimelineTrip[] {
  return timeline.trips.filter((t) => {
    if (t.endTime < startTime || t.startTime > endTime) return false;
    if (longTripsOnly && !t.isLongTrip) return false;
    return true;
  });
}

export function computeFilteredStats(
  trips: TimelineTrip[],
  visits: VisitRecord[] = [],
  lang: Lang = 'en',
): FilteredStats {
  let pointCount = 0;
  let distanceKm = 0;
  let longTripCount = 0;
  let flightCount = 0;
  let longestHopKm = 0;
  let longestHopTime = 0;
  let farthestFromStartKm = 0;
  const days = new Set<string>();
  const dayDistances = new Map<string, { km: number; ms: number }>();
  const modeMap = new Map<TransportMode, { km: number; count: number }>();
  const countryCounts = new Map<string, number>();
  const cityHubs = new Map<
    string,
    {
      lat: number;
      lng: number;
      city: string;
      country: string;
      flag: string;
      weight: number;
      firstSeenTime: number;
    }
  >();

  const registerHub = (lat: number, lng: number, time: number, weight: number) => {
    const info = lookupNearestCity(lat, lng, lang, 120);
    if (!info) return;
    const key = `${info.city}|${info.countryEn}`;
    const existing = cityHubs.get(key);
    if (existing) {
      existing.weight += weight;
      if (time < existing.firstSeenTime) existing.firstSeenTime = time;
    } else {
      cityHubs.set(key, {
        lat,
        lng,
        city: info.city,
        country: info.country,
        flag: info.flag,
        weight,
        firstSeenTime: time,
      });
    }
  };

  const firstPoint = trips[0]?.points[0] ?? null;
  let minT = Infinity;
  let maxT = -Infinity;

  for (const t of trips) {
    pointCount += t.points.length;
    distanceKm += t.distanceKm;
    if (t.isLongTrip) longTripCount++;
    if (t.mode === 'flying') flightCount++;
    if (t.startTime < minT) minT = t.startTime;
    if (t.endTime > maxT) maxT = t.endTime;

    const dk = dayKey(t.startTime);
    days.add(dk);
    days.add(dayKey(t.endTime));

    const prevDay = dayDistances.get(dk);
    if (prevDay) {
      prevDay.km += t.distanceKm;
    } else {
      dayDistances.set(dk, { km: t.distanceKm, ms: t.startTime });
    }

    if (t.distanceKm > longestHopKm) {
      longestHopKm = t.distanceKm;
      longestHopTime = t.startTime;
    }

    if (firstPoint) {
      for (const pt of t.points) {
        const dFromStart = haversineKm(firstPoint, pt);
        if (dFromStart > farthestFromStartKm) farthestFromStartKm = dFromStart;
      }
    }

    // Sample country & hub stops from trip endpoints (flights/long trips weight higher so iconic cities win)
    const hubWeight = t.mode === 'flying' ? 6 : t.isLongTrip ? 3 : 1;
    const cStart = lookupCountryName(t.points[0].lat, t.points[0].lng, lang);
    if (cStart) countryCounts.set(cStart, (countryCounts.get(cStart) ?? 0) + 1);
    registerHub(t.points[0].lat, t.points[0].lng, t.startTime, hubWeight);

    const lastPt = t.points[t.points.length - 1];
    const cEnd = lookupCountryName(lastPt.lat, lastPt.lng, lang);
    if (cEnd) countryCounts.set(cEnd, (countryCounts.get(cEnd) ?? 0) + 1);
    registerHub(lastPt.lat, lastPt.lng, t.endTime, hubWeight);

    const entry = modeMap.get(t.mode) ?? { km: 0, count: 0 };
    entry.km += t.distanceKm;
    entry.count += 1;
    modeMap.set(t.mode, entry);
  }

  // Count distinct places from visits within the selected date span (fallback to trip endpoints)
  const placeKeys = new Set<string>();
  const filteredVisits =
    Number.isFinite(minT) && Number.isFinite(maxT)
      ? visits.filter((v) => v.endTime >= minT - 86_400_000 && v.startTime <= maxT + 86_400_000)
      : visits;

  for (const v of filteredVisits) {
    if (v.placeId) {
      placeKeys.add(v.placeId);
    } else {
      placeKeys.add(`${Math.round(v.lat * 250)},${Math.round(v.lng * 250)}`);
    }
    const c = lookupCountryName(v.lat, v.lng, lang);
    if (c) countryCounts.set(c, (countryCounts.get(c) ?? 0) + 1);
  }

  if (placeKeys.size === 0) {
    for (const t of trips) {
      const last = t.points[t.points.length - 1];
      placeKeys.add(`${Math.round(last.lat * 250)},${Math.round(last.lng * 250)}`);
    }
  }

  let biggestDayKm = 0;
  let biggestDayTime = 0;
  for (const d of dayDistances.values()) {
    if (d.km > biggestDayKm) {
      biggestDayKm = d.km;
      biggestDayTime = d.ms;
    }
  }

  const spanDays =
    Number.isFinite(minT) && Number.isFinite(maxT)
      ? Math.max(1, Math.round((maxT - minT) / 86_400_000) + 1)
      : Math.max(1, days.size);

  const countries = Array.from(countryCounts.entries())
    .sort((a, b) => b[1] - a[1])
    .map(([name]) => name);

  // Smart auto duration between 18s and 55s scaled by activity richness
  const complexity =
    trips.length * 0.12 + longTripCount * 0.9 + Math.log10(Math.max(10, distanceKm)) * 4;
  const autoDurationSec = Math.round(Math.max(18, Math.min(55, 14 + complexity * 0.55)));

  const modeBreakdown = Array.from(modeMap.entries())
    .map(([mode, v]) => ({ mode, km: v.km, count: v.count }))
    .sort((a, b) => b.km - a.km);

  // Select top geographically distinct major city stops for floating map flag pills
  const sortedHubs = Array.from(cityHubs.values()).sort((a, b) => b.weight - a.weight);
  const majorStops: MajorStop[] = [];
  for (const hub of sortedHubs) {
    if (majorStops.length >= 12) break;
    const tooClose = majorStops.some((s) => haversineKm(s, hub) < 55);
    if (tooClose) continue;
    majorStops.push({
      lat: hub.lat,
      lng: hub.lng,
      city: hub.city,
      country: hub.country,
      flag: hub.flag,
      firstSeenTime: hub.firstSeenTime,
    });
  }

  return {
    pointCount,
    distanceKm,
    longTripCount,
    flightCount,
    dayCount: days.size,
    spanDays,
    placesCount: placeKeys.size,
    countries,
    majorStops,
    longestHopKm,
    longestHopTime,
    farthestFromStartKm,
    biggestDayKm,
    biggestDayTime,
    autoDurationSec,
    modeBreakdown,
  };
}

/**
 * Generates smart date highlight cards (Year recap, Trip highlights, Top month, One day)
 * matching the reference site's UX.
 */
export function buildHighlightPresets(
  timeline: ParsedTimeline,
  focusYear: number | 'all',
  lang: Lang,
): DatePreset[] {
  const presets: DatePreset[] = [];
  const trips =
    focusYear === 'all'
      ? timeline.trips
      : timeline.trips.filter((t) => new Date(t.startTime).getFullYear() === focusYear);

  if (trips.length === 0) return presets;

  const minT = trips[0].startTime;
  const maxT = trips[trips.length - 1].endTime;
  const recapStats = computeFilteredStats(trips);

  // 1. Year recap (or All-time recap)
  presets.push({
    id: focusYear === 'all' ? 'recap-all' : `recap-${focusYear}`,
    kind: 'recap',
    titleText: focusYear === 'all' ? undefined : `${focusYear}`,
    titleKey: focusYear === 'all' ? 'allData' : 'yearRecap',
    subtitle: `${formatMonthDay(minT, lang)} – ${formatMonthDay(maxT, lang)}`,
    startTime: minT,
    endTime: maxT,
    distanceKm: recapStats.distanceKm,
    pointCount: recapStats.pointCount,
    longTripCount: recapStats.longTripCount,
    year: focusYear === 'all' ? undefined : focusYear,
  });

  // 2. Trip highlights: cluster long trips within <= 4 days of each other and pick highest-distance multi-day trip
  const longTrips = trips.filter((t) => t.isLongTrip);
  if (longTrips.length > 0) {
    interface MultiDayCluster {
      startTime: number;
      endTime: number;
      distanceKm: number;
      trips: TimelineTrip[];
    }
    const clusters: MultiDayCluster[] = [];
    for (const lt of longTrips) {
      const last = clusters[clusters.length - 1];
      if (last && lt.startTime - last.endTime <= 4 * 86_400_000 && lt.endTime - last.startTime <= 21 * 86_400_000) {
        last.endTime = Math.max(last.endTime, lt.endTime);
        last.distanceKm += lt.distanceKm;
        last.trips.push(lt);
      } else {
        clusters.push({
          startTime: lt.startTime,
          endTime: lt.endTime,
          distanceKm: lt.distanceKm,
          trips: [lt],
        });
      }
    }
    clusters.sort((a, b) => b.distanceKm - a.distanceKm);
    const best = clusters[0];
    if (best && best.distanceKm > 50) {
      const padStart = new Date(best.startTime);
      padStart.setHours(0, 0, 0, 0);
      const padEnd = new Date(best.endTime);
      padEnd.setHours(23, 59, 59, 999);
      const cTrips = filterTrips(timeline, padStart.getTime(), padEnd.getTime(), false);
      const cStats = computeFilteredStats(cTrips);
      presets.push({
        id: `highlight-${padStart.getTime()}`,
        kind: 'trip-highlight',
        titleKey: 'tripHighlights',
        subtitle: `${formatMonthDay(padStart.getTime(), lang)} – ${formatShortDate(padEnd.getTime(), lang)}`,
        startTime: padStart.getTime(),
        endTime: padEnd.getTime(),
        distanceKm: cStats.distanceKm,
        pointCount: cStats.pointCount,
        longTripCount: cStats.longTripCount,
      });
    }
  }

  // 3. Top month by total distance
  const monthBuckets = new Map<string, { year: number; month: number; km: number; trips: TimelineTrip[] }>();
  for (const t of trips) {
    const d = new Date(t.startTime);
    const key = `${d.getFullYear()}-${d.getMonth()}`;
    const bucket = monthBuckets.get(key) ?? { year: d.getFullYear(), month: d.getMonth(), km: 0, trips: [] };
    bucket.km += t.distanceKm;
    bucket.trips.push(t);
    monthBuckets.set(key, bucket);
  }
  const bestMonth = Array.from(monthBuckets.values()).sort((a, b) => b.km - a.km)[0];
  if (bestMonth) {
    const mStart = new Date(bestMonth.year, bestMonth.month, 1, 0, 0, 0, 0).getTime();
    const mEnd = new Date(bestMonth.year, bestMonth.month + 1, 0, 23, 59, 59, 999).getTime();
    const mStats = computeFilteredStats(bestMonth.trips);
    presets.push({
      id: `month-${bestMonth.year}-${bestMonth.month}`,
      kind: 'top-month',
      titleKey: 'topMonth',
      subtitle: formatMonthYear(bestMonth.year, bestMonth.month, lang),
      startTime: mStart,
      endTime: mEnd,
      distanceKm: mStats.distanceKm,
      pointCount: mStats.pointCount,
      longTripCount: mStats.longTripCount,
    });
  }

  // 4. One day: single highest-distance day
  const dayBuckets = new Map<string, { ms: number; km: number; trips: TimelineTrip[] }>();
  for (const t of trips) {
    const k = dayKey(t.startTime);
    const d = new Date(t.startTime);
    const dayStart = new Date(d.getFullYear(), d.getMonth(), d.getDate(), 0, 0, 0, 0).getTime();
    const bucket = dayBuckets.get(k) ?? { ms: dayStart, km: 0, trips: [] };
    bucket.km += t.distanceKm;
    bucket.trips.push(t);
    dayBuckets.set(k, bucket);
  }
  const bestDay = Array.from(dayBuckets.values()).sort((a, b) => b.km - a.km)[0];
  if (bestDay) {
    const dEnd = bestDay.ms + 86_400_000 - 1;
    const dStats = computeFilteredStats(bestDay.trips);
    presets.push({
      id: `day-${bestDay.ms}`,
      kind: 'one-day',
      titleKey: 'oneDay',
      subtitle: formatShortDate(bestDay.ms, lang),
      startTime: bestDay.ms,
      endTime: dEnd,
      distanceKm: dStats.distanceKm,
      pointCount: dStats.pointCount,
      longTripCount: dStats.longTripCount,
    });
  }

  return presets;
}
