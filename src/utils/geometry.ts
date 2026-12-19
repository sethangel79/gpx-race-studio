import {
  JunctionInfo,
  LoopSpliceSuggestion,
  MergedPoint,
  RaceWaypoint,
  SegmentStats,
  TrackPoint,
  TrackSegment,
} from '../types/gpx';

const EARTH_RADIUS_M = 6371000;

export function uid(prefix = 'id'): string {
  return `${prefix}_${Math.random().toString(36).slice(2, 9)}_${Date.now().toString(36)}`;
}

export function distanceMeters(
  a: { lat: number; lon: number },
  b: { lat: number; lon: number }
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLon = toRad(b.lon - a.lon);
  const lat1 = toRad(a.lat);
  const lat2 = toRad(b.lat);

  const sinLat = Math.sin(dLat / 2);
  const sinLon = Math.sin(dLon / 2);
  const h = sinLat * sinLat + Math.cos(lat1) * Math.cos(lat2) * sinLon * sinLon;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.min(1, Math.sqrt(h)));
}

/**
 * Computes distance & elevation gain/loss with a 2.5m elevation hysteresis threshold
 * to prevent raw GPS elevation jitter from inflating trail D+/D-.
 */
export function computePointsStats(points: { lat: number; lon: number; ele?: number }[]): SegmentStats {
  let distance = 0;
  let gain = 0;
  let loss = 0;
  let minEle: number | undefined;
  let maxEle: number | undefined;
  let lastAnchorEle: number | undefined;
  const HYSTERESIS = 2.5;

  for (let i = 0; i < points.length; i++) {
    const p = points[i];
    if (i > 0) {
      distance += distanceMeters(points[i - 1], p);
    }
    if (typeof p.ele === 'number' && !Number.isNaN(p.ele)) {
      if (minEle === undefined || p.ele < minEle) minEle = p.ele;
      if (maxEle === undefined || p.ele > maxEle) maxEle = p.ele;

      if (lastAnchorEle === undefined) {
        lastAnchorEle = p.ele;
      } else {
        const diff = p.ele - lastAnchorEle;
        if (diff >= HYSTERESIS) {
          gain += diff;
          lastAnchorEle = p.ele;
        } else if (diff <= -HYSTERESIS) {
          loss += Math.abs(diff);
          lastAnchorEle = p.ele;
        }
      }
    }
  }

  return {
    distanceMeters: distance,
    elevationGain: Math.round(gain),
    elevationLoss: Math.round(loss),
    minEle: minEle !== undefined ? Math.round(minEle) : undefined,
    maxEle: maxEle !== undefined ? Math.round(maxEle) : undefined,
    pointCount: points.length,
    hasElevation: minEle !== undefined,
  };
}

/**
 * Finds an optimal overlap trim between the tail of segA and the head of segB.
 * Useful when two partial GPX recordings overlap imperfectly.
 */
export function detectOverlapSuggestion(
  segA: TrackSegment,
  segB: TrackSegment
): JunctionInfo['overlapSuggestion'] | undefined {
  if (segA.points.length < 4 || segB.points.length < 4) return undefined;

  const endA = segA.points[segA.points.length - 1];
  const startB = segB.points[0];
  const directGap = distanceMeters(endA, startB);

  // Only search tail of A (up to 45% or 250 points) and head of B (up to 45% or 250 points)
  const searchCountA = Math.min(Math.floor(segA.points.length * 0.45), 250);
  const searchCountB = Math.min(Math.floor(segB.points.length * 0.45), 250);
  const startScanA = Math.max(1, segA.points.length - searchCountA);

  // Sample stride to stay fast on huge tracks
  const strideA = Math.max(1, Math.floor(searchCountA / 80));
  const strideB = Math.max(1, Math.floor(searchCountB / 80));

  let bestDist = Infinity;
  let bestIdxA = segA.points.length - 1;
  let bestIdxB = 0;

  for (let i = startScanA; i < segA.points.length; i += strideA) {
    const pA = segA.points[i];
    for (let j = 0; j < searchCountB; j += strideB) {
      // Skip the trivial un-trimmed endpoints
      if (i === segA.points.length - 1 && j === 0) continue;
      const d = distanceMeters(pA, segB.points[j]);
      if (d < bestDist) {
        bestDist = d;
        bestIdxA = i;
        bestIdxB = j;
      }
    }
  }

  // Local refinement around best pair
  const refStartA = Math.max(startScanA, bestIdxA - strideA);
  const refEndA = Math.min(segA.points.length - 1, bestIdxA + strideA);
  const refStartB = Math.max(0, bestIdxB - strideB);
  const refEndB = Math.min(searchCountB - 1, bestIdxB + strideB);

  for (let i = refStartA; i <= refEndA; i++) {
    for (let j = refStartB; j <= refEndB; j++) {
      if (i === segA.points.length - 1 && j === 0) continue;
      const d = distanceMeters(segA.points[i], segB.points[j]);
      if (d < bestDist) {
        bestDist = d;
        bestIdxA = i;
        bestIdxB = j;
      }
    }
  }

  const removedA = segA.points.length - 1 - bestIdxA;
  const removedB = bestIdxB;

  // Suggest overlap trim if we find a close join (< 60m) that improves over the raw gap
  // or cuts at least 2 redundant overlapping points
  if (
    bestDist < 60 &&
    removedA + removedB >= 2 &&
    (directGap > bestDist + 20 || bestDist < 30)
  ) {
    return {
      trimEndA: bestIdxA,
      trimStartB: bestIdxB,
      joinDistanceMeters: Math.round(bestDist),
      removedPointsA: removedA,
      removedPointsB: removedB,
    };
  }
  return undefined;
}

export function computeCumulativeDistances(
  points: { lat: number; lon: number }[]
): number[] {
  const res: number[] = new Array(points.length);
  let total = 0;
  for (let i = 0; i < points.length; i++) {
    if (i > 0) {
      total += distanceMeters(points[i - 1], points[i]);
    }
    res[i] = total;
  }
  return res;
}

export function findClosestPointIndex(
  target: { lat: number; lon: number },
  points: { lat: number; lon: number }[]
): { index: number; distanceMeters: number } {
  let bestIdx = 0;
  let bestDist = Infinity;
  for (let i = 0; i < points.length; i++) {
    const d = distanceMeters(target, points[i]);
    if (d < bestDist) {
      bestDist = d;
      bestIdx = i;
    }
  }
  return { index: bestIdx, distanceMeters: bestDist };
}

/**
 * Analyzes where `loopSeg` exits and rejoins `baseSeg`.
 * Supports all 3 real-world race topologies:
 * - rejoinIdx < exitIdx: loop re-joins earlier on baseSeg (common section run twice!)
 * - rejoinIdx === exitIdx: closed loop returning to the exact same fork
 * - rejoinIdx > exitIdx: detour/variant replacing baseSeg[exitIdx..rejoinIdx]
 */
export function analyzeLoopSplice(
  baseSeg: TrackSegment,
  loopSeg: TrackSegment,
  reverseLoop = false,
  loopStartIdx = 0,
  loopEndIdx?: number
): LoopSpliceSuggestion | null {
  if (baseSeg.points.length < 2 || loopSeg.points.length < 2) return null;

  const rawLoop = reverseLoop ? [...loopSeg.points].reverse() : loopSeg.points;
  const sIdx = Math.max(0, Math.min(loopStartIdx, rawLoop.length - 2));
  const eIdx = Math.max(
    sIdx + 1,
    Math.min(loopEndIdx ?? rawLoop.length - 1, rawLoop.length - 1)
  );

  const loopStart = rawLoop[sIdx];
  const loopEnd = rawLoop[eIdx];

  const baseCum = computeCumulativeDistances(baseSeg.points);
  const exitMatch = findClosestPointIndex(loopStart, baseSeg.points);
  const rejoinMatch = findClosestPointIndex(loopEnd, baseSeg.points);

  return {
    baseSegmentId: baseSeg.id,
    loopSegmentId: loopSeg.id,
    exitIdx: exitMatch.index,
    rejoinIdx: rejoinMatch.index,
    exitPkMeters: baseCum[exitMatch.index],
    rejoinPkMeters: baseCum[rejoinMatch.index],
    exitGapMeters: Math.round(exitMatch.distanceMeters),
    rejoinGapMeters: Math.round(rejoinMatch.distanceMeters),
  };
}

/**
 * Checks whether two consecutive segments actually represent a main track + a mid-course loop/detour
 * (in either import order), instead of two sequential end-to-end segments.
 */
export function detectLoopSpliceCandidate(
  segA: TrackSegment,
  segB: TrackSegment
): LoopSpliceSuggestion | undefined {
  if (segA.points.length < 4 || segB.points.length < 4) return undefined;

  const directGap = distanceMeters(
    segA.points[segA.points.length - 1],
    segB.points[0]
  );

  const tryPair = (
    base: TrackSegment,
    loop: TrackSegment
  ): LoopSpliceSuggestion | undefined => {
    const analysis = analyzeLoopSplice(base, loop, false);
    if (!analysis) return undefined;
    const baseCum = computeCumulativeDistances(base.points);
    const baseTotal = baseCum[baseCum.length - 1];
    if (baseTotal < 200) return undefined;

    const remainingAfterExit = baseTotal - analysis.exitPkMeters;
    const isInteriorExit =
      analysis.exitIdx > 0 &&
      analysis.exitIdx < base.points.length - 2 &&
      remainingAfterExit > 150;

    // Close enough to the base track at both ends, and clearly branching from interior
    if (
      analysis.exitGapMeters <= 500 &&
      analysis.rejoinGapMeters <= 500 &&
      isInteriorExit &&
      (directGap > analysis.exitGapMeters + 100 || directGap > 150)
    ) {
      return analysis;
    }
    return undefined;
  };

  return tryPair(segA, segB) ?? tryPair(segB, segA);
}

export interface ApplyLoopSpliceParams {
  baseSegmentId: string;
  loopSegmentId: string;
  exitIdx: number;
  rejoinIdx: number;
  reverseLoop: boolean;
  loopStartIdx: number;
  loopEndIdx: number;
  mergeIntoSingle: boolean;
}

/**
 * Splices `loopSegmentId` into `baseSegmentId` at `exitIdx` -> loop -> `rejoinIdx`,
 * eliminating any phantom liaison and allowing full automatic PK recalculation.
 */
export function applyLoopSpliceToSegments(
  segments: TrackSegment[],
  params: ApplyLoopSpliceParams
): TrackSegment[] {
  const baseSeg = segments.find((s) => s.id === params.baseSegmentId);
  const loopSeg = segments.find((s) => s.id === params.loopSegmentId);
  if (!baseSeg || !loopSeg || baseSeg.id === loopSeg.id) return segments;

  const baseCum = computeCumulativeDistances(baseSeg.points);
  const clampedExit = Math.max(0, Math.min(params.exitIdx, baseSeg.points.length - 1));
  const clampedRejoin = Math.max(0, Math.min(params.rejoinIdx, baseSeg.points.length - 1));

  const rawLoop = params.reverseLoop
    ? [...loopSeg.points].reverse()
    : loopSeg.points;
  const sIdx = Math.max(0, Math.min(params.loopStartIdx, rawLoop.length - 1));
  const eIdx = Math.max(sIdx, Math.min(params.loopEndIdx, rawLoop.length - 1));

  const clonePts = (pts: TrackPoint[]) =>
    pts.map((p) => ({ ...p, id: uid('pt') }));

  const part1Points =
    clampedExit > 0 ? clonePts(baseSeg.points.slice(0, clampedExit + 1)) : [];
  const loopPoints = clonePts(rawLoop.slice(sIdx, eIdx + 1));
  const part3Points =
    clampedRejoin < baseSeg.points.length - 1
      ? clonePts(baseSeg.points.slice(clampedRejoin))
      : [];

  const exitKm = (baseCum[clampedExit] / 1000).toFixed(1);
  const rejoinKm = (baseCum[clampedRejoin] / 1000).toFixed(1);

  let replacement: TrackSegment[];
  if (params.mergeIntoSingle) {
    const combined = [...part1Points, ...loopPoints, ...part3Points];
    replacement = [
      {
        id: uid('seg'),
        name: `${baseSeg.name} + ${loopSeg.name}`,
        sourceFile: baseSeg.sourceFile,
        color: baseSeg.color,
        visible: true,
        points: combined,
      },
    ];
  } else {
    replacement = [];
    if (part1Points.length >= 2) {
      replacement.push({
        id: uid('seg'),
        name: `${baseSeg.name} (Départ → PK ${exitKm})`,
        sourceFile: baseSeg.sourceFile,
        color: baseSeg.color,
        visible: true,
        points: part1Points,
      });
    }
    if (loopPoints.length >= 2) {
      replacement.push({
        id: uid('seg'),
        name: params.reverseLoop ? `${loopSeg.name} (inversée)` : loopSeg.name,
        sourceFile: loopSeg.sourceFile,
        color: loopSeg.color,
        visible: true,
        points: loopPoints,
      });
    }
    if (part3Points.length >= 2) {
      replacement.push({
        id: uid('seg'),
        name: `${baseSeg.name} (Retour PK ${rejoinKm} → Arrivée)`,
        sourceFile: baseSeg.sourceFile,
        color: baseSeg.color,
        visible: true,
        points: part3Points,
      });
    }
  }

  // Remove loopSeg and replace baseSeg in place
  const result: TrackSegment[] = [];
  for (const s of segments) {
    if (s.id === params.loopSegmentId) continue;
    if (s.id === params.baseSegmentId) {
      result.push(...replacement);
    } else {
      result.push(s);
    }
  }
  return result;
}

export function buildMergedTrack(segments: TrackSegment[]): {
  mergedPoints: MergedPoint[];
  junctions: JunctionInfo[];
  stats: SegmentStats;
} {
  const visibleSegments = segments.filter((s) => s.visible && s.points.length > 0);
  const mergedPoints: MergedPoint[] = [];
  const junctions: JunctionInfo[] = [];

  let cumDist = 0;

  for (let sIdx = 0; sIdx < visibleSegments.length; sIdx++) {
    const seg = visibleSegments[sIdx];
    if (sIdx > 0) {
      const prevSeg = visibleSegments[sIdx - 1];
      const fromPoint = prevSeg.points[prevSeg.points.length - 1];
      const toPoint = seg.points[0];
      const gapMeters = distanceMeters(fromPoint, toPoint);
      const loopSpliceSuggestion = detectLoopSpliceCandidate(prevSeg, seg);
      junctions.push({
        fromSegmentId: prevSeg.id,
        toSegmentId: seg.id,
        fromPoint,
        toPoint,
        gapMeters,
        overlapSuggestion: loopSpliceSuggestion
          ? undefined
          : detectOverlapSuggestion(prevSeg, seg),
        loopSpliceSuggestion,
      });
    }

    for (let pIdx = 0; pIdx < seg.points.length; pIdx++) {
      const pt = seg.points[pIdx];
      if (mergedPoints.length > 0) {
        const prev = mergedPoints[mergedPoints.length - 1];
        cumDist += distanceMeters(prev, pt);
      }
      mergedPoints.push({
        lat: pt.lat,
        lon: pt.lon,
        ele: pt.ele,
        cumDist,
        segmentId: seg.id,
        segmentIndex: sIdx,
        segmentColor: seg.color,
        segmentName: seg.name,
        pointIndexInSegment: pIdx,
      });
    }
  }

  const stats = computePointsStats(mergedPoints);
  return { mergedPoints, junctions, stats };
}

/**
 * Perpendicular distance from point P to segment AB in meters (local equirectangular projection).
 */
function perpendicularDistanceMeters(
  p: { lat: number; lon: number },
  a: { lat: number; lon: number },
  b: { lat: number; lon: number }
): number {
  const latRad = ((a.lat + b.lat) / 2) * (Math.PI / 180);
  const mPerDegLat = 111132.954;
  const mPerDegLon = 111132.954 * Math.cos(latRad);

  const ax = 0;
  const ay = 0;
  const bx = (b.lon - a.lon) * mPerDegLon;
  const by = (b.lat - a.lat) * mPerDegLat;
  const px = (p.lon - a.lon) * mPerDegLon;
  const py = (p.lat - a.lat) * mPerDegLat;

  const dx = bx - ax;
  const dy = by - ay;
  const lenSq = dx * dx + dy * dy;

  if (lenSq === 0) {
    return Math.hypot(px, py);
  }
  const t = Math.max(0, Math.min(1, (px * dx + py * dy) / lenSq));
  const projX = ax + t * dx;
  const projY = ay + t * dy;
  return Math.hypot(px - projX, py - projY);
}

/**
 * Iterative Douglas-Peucker simplification (safe for large tracks without stack overflow).
 */
export function simplifyTrackPoints(points: TrackPoint[], toleranceMeters: number): TrackPoint[] {
  if (points.length <= 2 || toleranceMeters <= 0) return points;

  const keep = new Uint8Array(points.length);
  keep[0] = 1;
  keep[points.length - 1] = 1;

  const stack: Array<[number, number]> = [[0, points.length - 1]];

  while (stack.length > 0) {
    const [start, end] = stack.pop()!;
    let maxDist = 0;
    let maxIdx = -1;

    for (let i = start + 1; i < end; i++) {
      const d = perpendicularDistanceMeters(points[i], points[start], points[end]);
      if (d > maxDist) {
        maxDist = d;
        maxIdx = i;
      }
    }

    if (maxDist > toleranceMeters && maxIdx !== -1) {
      keep[maxIdx] = 1;
      stack.push([start, maxIdx], [maxIdx, end]);
    }
  }

  return points.filter((_, idx) => keep[idx] === 1);
}

export interface KmMarker {
  km: number;
  lat: number;
  lon: number;
  ele?: number;
}

export function computeKmMarkers(mergedPoints: MergedPoint[], intervalKm: number): KmMarker[] {
  if (mergedPoints.length < 2 || intervalKm <= 0) return [];
  const markers: KmMarker[] = [];
  const intervalM = intervalKm * 1000;
  let nextTarget = intervalM;

  for (let i = 1; i < mergedPoints.length; i++) {
    const prev = mergedPoints[i - 1];
    const curr = mergedPoints[i];
    const segLen = curr.cumDist - prev.cumDist;
    if (segLen <= 0) continue;

    while (curr.cumDist >= nextTarget) {
      const ratio = (nextTarget - prev.cumDist) / segLen;
      const lat = prev.lat + (curr.lat - prev.lat) * ratio;
      const lon = prev.lon + (curr.lon - prev.lon) * ratio;
      const ele =
        prev.ele !== undefined && curr.ele !== undefined
          ? prev.ele + (curr.ele - prev.ele) * ratio
          : curr.ele ?? prev.ele;
      markers.push({
        km: Math.round((nextTarget / 1000) * 10) / 10,
        lat,
        lon,
        ele,
      });
      nextTarget += intervalM;
    }
  }
  return markers;
}

export function snapToMergedTrack(
  lat: number,
  lon: number,
  mergedPoints: MergedPoint[]
): {
  lat: number;
  lon: number;
  ele?: number;
  pkMeters: number;
  distanceFromTrack: number;
  pointIndex: number;
} | null {
  if (mergedPoints.length === 0) return null;

  let bestDist = Infinity;
  let bestIdx = 0;

  for (let i = 0; i < mergedPoints.length; i++) {
    const d = distanceMeters({ lat, lon }, mergedPoints[i]);
    if (d < bestDist) {
      bestDist = d;
      bestIdx = i;
    }
  }

  const best = mergedPoints[bestIdx];
  return {
    lat: best.lat,
    lon: best.lon,
    ele: best.ele,
    pkMeters: best.cumDist,
    distanceFromTrack: bestDist,
    pointIndex: bestIdx,
  };
}

export function computeWaypointPk(
  wp: { lat: number; lon: number },
  mergedPoints: MergedPoint[]
): number | undefined {
  const snapped = snapToMergedTrack(wp.lat, wp.lon, mergedPoints);
  if (!snapped || snapped.distanceFromTrack > 500) return undefined;
  return snapped.pkMeters;
}

function bearingDegrees(
  a: { lat: number; lon: number },
  b: { lat: number; lon: number }
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const lat1 = toRad(a.lat);
  const lat2 = toRad(b.lat);
  const dLon = toRad(b.lon - a.lon);
  const y = Math.sin(dLon) * Math.cos(lat2);
  const x =
    Math.cos(lat1) * Math.sin(lat2) - Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLon);
  return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
}

/**
 * Signed turn angle in degrees: positive = right turn, negative = left turn.
 */
function signedTurnAngle(bearingIn: number, bearingOut: number): number {
  let diff = ((bearingOut - bearingIn + 540) % 360) - 180;
  return diff;
}

/**
 * Automatically detects significant turns along the merged track to suggest
 * directional signage waypoints (left / right / U-turn arrows).
 */
export function detectTurnSignage(
  mergedPoints: MergedPoint[],
  angleThresholdDeg = 50,
  minSpacingMeters = 120
): RaceWaypoint[] {
  if (mergedPoints.length < 5) return [];

  const WINDOW_M = 28;
  const candidates: Array<{
    idx: number;
    angle: number;
    absAngle: number;
    cumDist: number;
  }> = [];

  for (let i = 1; i < mergedPoints.length - 1; i++) {
    const curr = mergedPoints[i];
    // Find look-behind point ~WINDOW_M before
    let prevIdx = i - 1;
    while (prevIdx > 0 && curr.cumDist - mergedPoints[prevIdx].cumDist < WINDOW_M) {
      prevIdx--;
    }
    // Find look-ahead point ~WINDOW_M after
    let nextIdx = i + 1;
    while (
      nextIdx < mergedPoints.length - 1 &&
      mergedPoints[nextIdx].cumDist - curr.cumDist < WINDOW_M
    ) {
      nextIdx++;
    }

    if (
      curr.cumDist - mergedPoints[prevIdx].cumDist < 12 ||
      mergedPoints[nextIdx].cumDist - curr.cumDist < 12
    ) {
      continue;
    }

    const bIn = bearingDegrees(mergedPoints[prevIdx], curr);
    const bOut = bearingDegrees(curr, mergedPoints[nextIdx]);
    const turn = signedTurnAngle(bIn, bOut);
    const absTurn = Math.abs(turn);

    if (absTurn >= angleThresholdDeg) {
      candidates.push({
        idx: i,
        angle: turn,
        absAngle: absTurn,
        cumDist: curr.cumDist,
      });
    }
  }

  // Non-maximum suppression within minSpacingMeters windows
  const selected: typeof candidates = [];
  let cluster: typeof candidates = [];

  const flushCluster = () => {
    if (cluster.length === 0) return;
    const peak = cluster.reduce((best, cur) => (cur.absAngle > best.absAngle ? cur : best));
    if (
      selected.length === 0 ||
      peak.cumDist - selected[selected.length - 1].cumDist >= minSpacingMeters
    ) {
      selected.push(peak);
    }
    cluster = [];
  };

  for (const c of candidates) {
    if (cluster.length === 0 || c.cumDist - cluster[cluster.length - 1].cumDist < minSpacingMeters * 0.6) {
      cluster.push(c);
    } else {
      flushCluster();
      cluster.push(c);
    }
  }
  flushCluster();

  return selected.map((item) => {
    const pt = mergedPoints[item.idx];
    const pkStr = (pt.cumDist / 1000).toFixed(2);
    const isUTurn = item.absAngle >= 145;
    const category = isUTurn
      ? 'sign_uturn'
      : item.angle > 0
      ? 'sign_right'
      : 'sign_left';
    const label = isUTurn
      ? 'Demi-tour'
      : item.angle > 0
      ? 'Flèche à droite'
      : 'Flèche à gauche';

    return {
      id: uid('wpt'),
      lat: pt.lat,
      lon: pt.lon,
      ele: pt.ele,
      category,
      name: `${label} (PK ${pkStr})`,
      desc: `Virage détecté automatiquement (~${Math.round(item.absAngle)}°)`,
      pkMeters: pt.cumDist,
    };
  });
}

export function formatDistance(meters: number): string {
  if (meters < 1000) {
    return `${Math.round(meters)} m`;
  }
  return `${(meters / 1000).toFixed(2)} km`;
}

export function formatPk(meters?: number): string {
  if (meters === undefined) return 'Hors trace';
  return `PK ${(meters / 1000).toFixed(2)}`;
}
