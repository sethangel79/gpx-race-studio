import {
  CourseBifurcation,
  CourseLayer,
  CoursePairOverlap,
  MarshalOptimizationStats,
  MergedPoint,
  OsmIntersectionNode,
  OverlapAnalysisResult,
  RaceWaypoint,
  WaypointCategory,
} from '../types/gpx';
import { buildMergedTrack, distanceMeters, uid } from './geometry';

const GRID_CELL_DEG = 0.0005; // ~55 m

function cellKey(lat: number, lon: number): string {
  return `${Math.floor(lat / GRID_CELL_DEG)}_${Math.floor(lon / GRID_CELL_DEG)}`;
}

interface SpatialIndex<T extends { lat: number; lon: number }> {
  queryNear: (lat: number, lon: number, radiusMeters: number) => Array<{ item: T; dist: number }>;
}

function buildSpatialIndex<T extends { lat: number; lon: number }>(items: T[]): SpatialIndex<T> {
  const buckets = new Map<string, T[]>();
  for (const item of items) {
    const k = cellKey(item.lat, item.lon);
    let arr = buckets.get(k);
    if (!arr) {
      arr = [];
      buckets.set(k, arr);
    }
    arr.push(item);
  }

  return {
    queryNear(lat: number, lon: number, radiusMeters: number) {
      const cellSpan = Math.max(1, Math.ceil(radiusMeters / 45));
      const baseLat = Math.floor(lat / GRID_CELL_DEG);
      const baseLon = Math.floor(lon / GRID_CELL_DEG);
      const results: Array<{ item: T; dist: number }> = [];

      for (let dLat = -cellSpan; dLat <= cellSpan; dLat++) {
        for (let dLon = -cellSpan; dLon <= cellSpan; dLon++) {
          const arr = buckets.get(`${baseLat + dLat}_${baseLon + dLon}`);
          if (!arr) continue;
          for (const item of arr) {
            const d = distanceMeters({ lat, lon }, item);
            if (d <= radiusMeters) {
              results.push({ item, dist: d });
            }
          }
        }
      }
      return results;
    },
  };
}

/**
 * Resamples a MergedPoint track every ~stepMeters so overlap & turn calculations
 * are uniform even if GPX files have uneven point densities.
 */
function resampleTrack(points: MergedPoint[], stepMeters = 20): MergedPoint[] {
  if (points.length < 2) return points;
  const out: MergedPoint[] = [points[0]];
  let lastAddedDist = points[0].cumDist;

  for (let i = 1; i < points.length; i++) {
    const prev = points[i - 1];
    const curr = points[i];
    const segLen = curr.cumDist - prev.cumDist;
    if (segLen <= 0) continue;

    while (curr.cumDist - lastAddedDist >= stepMeters) {
      const nextDist = lastAddedDist + stepMeters;
      const t = Math.max(0, Math.min(1, (nextDist - prev.cumDist) / segLen));
      out.push({
        ...curr,
        lat: prev.lat + (curr.lat - prev.lat) * t,
        lon: prev.lon + (curr.lon - prev.lon) * t,
        ele:
          prev.ele !== undefined && curr.ele !== undefined
            ? prev.ele + (curr.ele - prev.ele) * t
            : curr.ele ?? prev.ele,
        cumDist: nextDist,
      });
      lastAddedDist = nextDist;
    }
  }

  const last = points[points.length - 1];
  if (last.cumDist - lastAddedDist > 2) {
    out.push(last);
  }
  return out;
}

/**
 * Analyzes multi-course superposition (common corridors, lateral offset accuracy,
 * and split/merge bifurcation points between 2+ visible courses).
 */
export function analyzeCourseOverlaps(
  courses: CourseLayer[],
  overlapThresholdMeters = 28
): OverlapAnalysisResult {
  const visible = courses
    .filter((c) => c.visible)
    .map((c) => {
      const built = buildMergedTrack(c.segments);
      return {
        course: c,
        merged: built.mergedPoints,
        sampled: resampleTrack(built.mergedPoints, 20),
        totalDist: built.stats.distanceMeters,
      };
    })
    .filter((item) => item.sampled.length >= 2);

  if (visible.length < 2) {
    return { bifurcations: [], pairStats: [], sharedSegments: [] };
  }

  const indices = visible.map((v) => buildSpatialIndex(v.sampled));
  const pairStats: CoursePairOverlap[] = [];

  // Pairwise superposition metrics
  for (let a = 0; a < visible.length; a++) {
    for (let b = a + 1; b < visible.length; b++) {
      const cA = visible[a];
      const cB = visible[b];
      let sharedCountA = 0;
      let offsetSum = 0;

      for (const pt of cA.sampled) {
        const near = indices[b].queryNear(pt.lat, pt.lon, overlapThresholdMeters);
        if (near.length > 0) {
          sharedCountA++;
          const minD = near.reduce((m, x) => (x.dist < m ? x.dist : m), Infinity);
          offsetSum += minD;
        }
      }

      let sharedCountB = 0;
      for (const pt of cB.sampled) {
        const near = indices[a].queryNear(pt.lat, pt.lon, overlapThresholdMeters);
        if (near.length > 0) sharedCountB++;
      }

      const ratioA = sharedCountA / Math.max(1, cA.sampled.length);
      const ratioB = sharedCountB / Math.max(1, cB.sampled.length);
      const overlapMeters = Math.round(ratioA * cA.totalDist);

      pairStats.push({
        courseAId: cA.course.id,
        courseBId: cB.course.id,
        overlapPercentA: Math.round(ratioA * 100),
        overlapPercentB: Math.round(ratioB * 100),
        overlapMeters,
        avgOffsetMeters:
          sharedCountA > 0 ? Math.round((offsetSum / sharedCountA) * 10) / 10 : 0,
      });
    }
  }

  // Detect shared polylines & split/merge bifurcations
  const sharedSegments: Array<Array<[number, number]>> = [];
  const rawBifurcations: Array<{
    lat: number;
    lon: number;
    ele?: number;
    kind: 'split' | 'merge';
    courseIds: string[];
  }> = [];

  for (let a = 0; a < visible.length; a++) {
    const cA = visible[a];
    let currentShared: Array<[number, number]> = [];
    let prevPartnersKey = '';
    let prevPartners: string[] = [];

    for (let i = 0; i < cA.sampled.length; i++) {
      const pt = cA.sampled[i];
      const partners: string[] = [cA.course.id];

      for (let b = 0; b < visible.length; b++) {
        if (a === b) continue;
        const near = indices[b].queryNear(pt.lat, pt.lon, overlapThresholdMeters);
        if (near.length > 0) {
          partners.push(visible[b].course.id);
        }
      }
      partners.sort();
      const key = partners.join('|');

      // Shared polyline tracking (only record once using lowest index course)
      const isLowestInGroup = partners[0] === cA.course.id;
      if (partners.length >= 2 && isLowestInGroup) {
        currentShared.push([pt.lat, pt.lon]);
      } else {
        if (currentShared.length >= 2) {
          sharedSegments.push(currentShared);
        }
        currentShared = [];
      }

      // Transition detection (skip very first/last 40m of course)
      if (i > 2 && i < cA.sampled.length - 2 && key !== prevPartnersKey && prevPartnersKey !== '') {
        const prevSet = new Set(prevPartners);
        const currSet = new Set(partners);
        const lost = prevPartners.filter((id) => !currSet.has(id));
        const gained = partners.filter((id) => !prevSet.has(id));

        if (lost.length > 0 && prevPartners.length >= 2) {
          rawBifurcations.push({
            lat: cA.sampled[i - 1].lat,
            lon: cA.sampled[i - 1].lon,
            ele: cA.sampled[i - 1].ele,
            kind: 'split',
            courseIds: Array.from(new Set([...prevPartners, ...partners])),
          });
        } else if (gained.length > 0 && partners.length >= 2) {
          rawBifurcations.push({
            lat: pt.lat,
            lon: pt.lon,
            ele: pt.ele,
            kind: 'merge',
            courseIds: Array.from(new Set([...prevPartners, ...partners])),
          });
        }
      }

      prevPartnersKey = key;
      prevPartners = partners;
    }

    if (currentShared.length >= 2) {
      sharedSegments.push(currentShared);
    }
  }

  // Cluster/deduplicate nearby bifurcations within 55m
  const courseNameMap = new Map(courses.map((c) => [c.id, c.name]));
  const clusters: Array<{
    latSum: number;
    lonSum: number;
    count: number;
    ele?: number;
    kind: 'split' | 'merge';
    courseIds: Set<string>;
  }> = [];

  for (const b of rawBifurcations) {
    let matched = false;
    for (const cl of clusters) {
      const cLat = cl.latSum / cl.count;
      const cLon = cl.lonSum / cl.count;
      if (distanceMeters({ lat: cLat, lon: cLon }, b) <= 55) {
        cl.latSum += b.lat;
        cl.lonSum += b.lon;
        cl.count += 1;
        if (b.kind === 'split') cl.kind = 'split';
        for (const cid of b.courseIds) cl.courseIds.add(cid);
        matched = true;
        break;
      }
    }
    if (!matched) {
      clusters.push({
        latSum: b.lat,
        lonSum: b.lon,
        count: 1,
        ele: b.ele,
        kind: b.kind,
        courseIds: new Set(b.courseIds),
      });
    }
  }

  const bifurcations: CourseBifurcation[] = clusters.map((cl) => {
    const ids = Array.from(cl.courseIds);
    const names = ids.map((id) => courseNameMap.get(id) ?? id).join(' / ');
    return {
      id: uid('bif'),
      lat: cl.latSum / cl.count,
      lon: cl.lonSum / cl.count,
      ele: cl.ele,
      kind: cl.kind,
      courseIds: ids,
      label:
        cl.kind === 'split'
          ? `Séparation ${names}`
          : `Regroupement ${names}`,
    };
  });

  return { bifurcations, pairStats, sharedSegments };
}

function bearingDeg(a: { lat: number; lon: number }, b: { lat: number; lon: number }): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const lat1 = toRad(a.lat);
  const lat2 = toRad(b.lat);
  const dLon = toRad(b.lon - a.lon);
  const y = Math.sin(dLon) * Math.cos(lat2);
  const x =
    Math.cos(lat1) * Math.sin(lat2) - Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLon);
  return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
}

function signedTurn(bIn: number, bOut: number): number {
  return ((bOut - bIn + 540) % 360) - 180;
}

export function computeTrackBearingsAt(
  points: MergedPoint[],
  idx: number,
  windowM = 28
): { incomingDeg: number; outgoingDeg: number; turnDeg: number } {
  const curr = points[idx];
  let prevIdx = idx - 1;
  while (prevIdx > 0 && curr.cumDist - points[prevIdx].cumDist < windowM) {
    prevIdx--;
  }
  let nextIdx = idx + 1;
  while (nextIdx < points.length - 1 && points[nextIdx].cumDist - curr.cumDist < windowM) {
    nextIdx++;
  }

  const hasPrev = curr.cumDist - points[prevIdx].cumDist >= 4;
  const hasNext = points[nextIdx].cumDist - curr.cumDist >= 4;

  const incomingDeg = hasPrev
    ? bearingDeg(points[prevIdx], curr)
    : hasNext
    ? bearingDeg(curr, points[nextIdx])
    : 0;
  const outgoingDeg = hasNext
    ? bearingDeg(curr, points[nextIdx])
    : incomingDeg;
  const turnDeg = hasPrev && hasNext ? signedTurn(incomingDeg, outgoingDeg) : 0;

  return {
    incomingDeg: Math.round(incomingDeg * 10) / 10,
    outgoingDeg: Math.round(outgoingDeg * 10) / 10,
    turnDeg,
  };
}

/**
 * Finds the course's incoming & outgoing compass bearings at the closest point to (lat, lon).
 * Used to align manual signage arrows with the real running direction of the race!
 */
export function computeTrackBearingsNear(
  lat: number,
  lon: number,
  points: MergedPoint[],
  maxDistMeters = 180
): { incomingDeg: number; outgoingDeg: number; turnDeg: number } | null {
  if (points.length < 2) return null;
  let bestIdx = 0;
  let bestDist = Infinity;
  for (let i = 0; i < points.length; i++) {
    const d = distanceMeters({ lat, lon }, points[i]);
    if (d < bestDist) {
      bestDist = d;
      bestIdx = i;
    }
  }
  if (bestDist > maxDistMeters) return null;
  return computeTrackBearingsAt(points, bestIdx, 28);
}

function computeLocalTurnAt(points: MergedPoint[], idx: number, windowM = 28): number {
  return computeTrackBearingsAt(points, idx, windowM).turnDeg;
}

function directionFromAngle(
  angleDeg: number,
  turnThreshold = 25
): { category: WaypointCategory; shortFr: string } {
  const abs = Math.abs(angleDeg);
  if (abs >= 145) return { category: 'sign_uturn', shortFr: 'Demi-tour' };
  if (angleDeg >= turnThreshold) return { category: 'sign_right', shortFr: 'Droite' };
  if (angleDeg <= -turnThreshold) return { category: 'sign_left', shortFr: 'Gauche' };
  return { category: 'sign_straight', shortFr: 'Tout droit' };
}

export interface AutoGenerateOptions {
  generateArrows: boolean;
  generateMarshals: boolean;
  optimizeMarshals: boolean;
  includeStraightAtIntersections: boolean;
  turnAngleThreshold: number;
  minArrowSpacingMeters: number;
  marshalClusterRadiusMeters: number;
  scope: 'all_visible' | 'active_only';
  activeCourseId: string;
}

interface MarshalCandidate {
  lat: number;
  lon: number;
  ele?: number;
  courseId: string;
  courseName: string;
  pkMeters: number;
  directionShort: string;
  riskLevel: 'high' | 'medium';
  reason: string;
}

/**
 * Generates:
 * 1. Course-colored directional arrows at real OSM intersections, multi-course bifurcations,
 *    self-crossings, and sharp turns.
 * 2. Numbered marshal posts (S1, S2, S3...) at every intersection with a risk of getting lost
 *    (bifurcations, road crossings, multi-branch junctions, self-crossings, sharp forks),
 *    optionally optimized/shared across overlapping courses!
 */
export function generateIntersectionsAndMarshals(
  courses: CourseLayer[],
  osmIntersections: OsmIntersectionNode[],
  overlapAnalysis: OverlapAnalysisResult,
  options: AutoGenerateOptions
): {
  arrows: RaceWaypoint[];
  marshals: RaceWaypoint[];
  stats: MarshalOptimizationStats;
} {
  const targetCourses = courses
    .filter((c) => {
      if (options.scope === 'active_only') return c.id === options.activeCourseId;
      return c.visible;
    })
    .map((c) => {
      const built = buildMergedTrack(c.segments);
      return { course: c, merged: built.mergedPoints, totalDist: built.stats.distanceMeters };
    })
    .filter((item) => item.merged.length >= 3);

  if (targetCourses.length === 0) {
    return {
      arrows: [],
      marshals: [],
      stats: {
        rawPostsCount: 0,
        optimizedPostsCount: 0,
        savedMarshals: 0,
        sharedPostsCount: 0,
        arrowsGenerated: 0,
        usedOsmIntersections: osmIntersections.length > 0,
      },
    };
  }

  const osmIndex = buildSpatialIndex(osmIntersections);
  const allArrows: RaceWaypoint[] = [];
  const allMarshalCandidates: MarshalCandidate[] = [];

  for (let cIdx = 0; cIdx < targetCourses.length; cIdx++) {
    const { course, merged } = targetCourses[cIdx];
    const sampled = resampleTrack(merged, 15);
    const sampledIndex = buildSpatialIndex(sampled);

    interface CourseEvent {
      idx: number;
      pt: MergedPoint;
      angle: number;
      priority: number; // higher = more important
      arrowCategory: WaypointCategory;
      directionShort: string;
      reason: string;
      needsMarshal: boolean;
      riskLevel: 'high' | 'medium';
    }

    const events: CourseEvent[] = [];

    // 1. Multi-course Bifurcations (highest priority!)
    for (const bif of overlapAnalysis.bifurcations) {
      if (!bif.courseIds.includes(course.id)) continue;
      const near = sampledIndex.queryNear(bif.lat, bif.lon, 40);
      if (near.length === 0) continue;
      near.sort((a, b) => a.dist - b.dist);
      const bestPt = near[0].item;
      const bestIdx = sampled.indexOf(bestPt);
      if (bestIdx <= 1 || bestIdx >= sampled.length - 2) continue;

      const angle = computeLocalTurnAt(sampled, bestIdx, 30);
      const dir = directionFromAngle(angle, 22);
      events.push({
        idx: bestIdx,
        pt: bestPt,
        angle,
        priority: 100,
        arrowCategory: dir.category,
        directionShort: dir.shortFr,
        reason: bif.label,
        needsMarshal: true,
        riskLevel: 'high',
      });
    }

    // 2. Real OSM Intersections along this course
    if (osmIntersections.length > 0) {
      for (let i = 2; i < sampled.length - 2; i++) {
        const pt = sampled[i];
        const nearOsm = osmIndex.queryNear(pt.lat, pt.lon, 22);
        if (nearOsm.length === 0) continue;

        // Pick most complex OSM node near this point
        nearOsm.sort((a, b) => {
          const scoreA = (a.item.hasRoad ? 10 : 0) + a.item.wayCount;
          const scoreB = (b.item.hasRoad ? 10 : 0) + b.item.wayCount;
          return scoreB - scoreA || a.dist - b.dist;
        });
        const node = nearOsm[0].item;
        const angle = computeLocalTurnAt(sampled, i, 28);
        const absAngle = Math.abs(angle);
        const dir = directionFromAngle(angle, 25);

        if (dir.category === 'sign_straight' && !options.includeStraightAtIntersections) {
          continue;
        }

        // Risk assessment: road crossing, 4+ way junction, or turning at 3+ way fork
        const isHighRisk =
          node.hasRoad ||
          node.wayCount >= 4 ||
          (node.wayCount >= 3 && absAngle >= 35);
        const isMediumRisk = node.wayCount >= 3 && absAngle >= 20;

        events.push({
          idx: i,
          pt,
          angle,
          priority: isHighRisk ? 85 : 65,
          arrowCategory: dir.category,
          directionShort: dir.shortFr,
          reason: node.hasRoad
            ? `Intersection route (${node.wayCount} branches)`
            : `Croisement sentiers (${node.wayCount} branches)`,
          needsMarshal: isHighRisk || isMediumRisk,
          riskLevel: isHighRisk ? 'high' : 'medium',
        });
      }
    }

    // 3. Self-Crossings (true crossing or entry/exit of a shared loop / out-and-back corridor)
    let wasSelfOverlapping = false;
    for (let i = 4; i < sampled.length - 4; i++) {
      const pt = sampled[i];
      const nearSelf = sampledIndex.queryNear(pt.lat, pt.lon, 20);
      const hasDistantPass = nearSelf.some(
        (n) => Math.abs(n.item.cumDist - pt.cumDist) >= 400
      );

      // Only trigger at the transition (entry/exit of shared section or point crossing),
      // avoiding spamming marshals every 40m along an out-and-back road!
      if (hasDistantPass !== wasSelfOverlapping) {
        const triggerIdx = hasDistantPass ? i : i - 1;
        const triggerPt = sampled[triggerIdx];
        const angle = computeLocalTurnAt(sampled, triggerIdx, 28);
        const dir = directionFromAngle(angle, 25);
        events.push({
          idx: triggerIdx,
          pt: triggerPt,
          angle,
          priority: 90,
          arrowCategory: dir.category,
          directionShort: dir.shortFr,
          reason: 'Embranchement / croisement interne du parcours',
          needsMarshal: true,
          riskLevel: 'high',
        });
      }
      wasSelfOverlapping = hasDistantPass;
    }

    // 4. Sharp Geometric Turns (works even offline without OSM)
    for (let i = 2; i < sampled.length - 2; i++) {
      const angle = computeLocalTurnAt(sampled, i, 28);
      const absAngle = Math.abs(angle);
      if (absAngle < options.turnAngleThreshold) continue;

      const dir = directionFromAngle(angle, options.turnAngleThreshold);
      const isVerySharp = absAngle >= 75;
      events.push({
        idx: i,
        pt: sampled[i],
        angle,
        priority: isVerySharp ? 55 : 40,
        arrowCategory: dir.category,
        directionShort: dir.shortFr,
        reason: `Virage marqué (~${Math.round(absAngle)}°)`,
        needsMarshal: isVerySharp,
        riskLevel: absAngle >= 115 ? 'high' : 'medium',
      });
    }

    // Non-maximum suppression along this course by priority & spacing
    events.sort((a, b) => b.priority - a.priority || Math.abs(b.angle) - Math.abs(a.angle));
    const keptArrows: CourseEvent[] = [];
    const keptMarshals: CourseEvent[] = [];

    for (const ev of events) {
      const tooCloseArrow = keptArrows.some(
        (k) =>
          Math.abs(k.pt.cumDist - ev.pt.cumDist) < options.minArrowSpacingMeters &&
          distanceMeters(k.pt, ev.pt) < options.minArrowSpacingMeters
      );
      if (!tooCloseArrow) {
        keptArrows.push(ev);
      }

      if (ev.needsMarshal) {
        const tooCloseMarshal = keptMarshals.some(
          (k) => distanceMeters(k.pt, ev.pt) < options.marshalClusterRadiusMeters
        );
        if (!tooCloseMarshal) {
          keptMarshals.push(ev);
        }
      }
    }

    keptArrows.sort((a, b) => a.pt.cumDist - b.pt.cumDist);
    keptMarshals.sort((a, b) => a.pt.cumDist - b.pt.cumDist);

    // Subtle visual spread offset if multiple courses share the exact same intersection
    const angleRad = (cIdx * 2 * Math.PI) / Math.max(1, targetCourses.length);
    const offsetLat = targetCourses.length > 1 ? Math.sin(angleRad) * 0.000055 : 0;
    const offsetLon = targetCourses.length > 1 ? Math.cos(angleRad) * 0.000075 : 0;

    if (options.generateArrows) {
      for (const ev of keptArrows) {
        const pkStr = (ev.pt.cumDist / 1000).toFixed(2);
        const bearings = computeTrackBearingsAt(sampled, ev.idx, 28);
        allArrows.push({
          id: uid('wpt'),
          lat: ev.pt.lat + offsetLat,
          lon: ev.pt.lon + offsetLon,
          ele: ev.pt.ele,
          category: ev.arrowCategory,
          name: `${course.name} — ${ev.directionShort} (PK ${pkStr})`,
          desc: ev.reason,
          pkMeters: ev.pt.cumDist,
          courseId: course.id,
          courseColor: course.color,
          incomingBearingDeg: bearings.incomingDeg,
          outgoingBearingDeg: bearings.outgoingDeg,
          autoGenerated: true,
        });
      }
    }

    if (options.generateMarshals) {
      for (const ev of keptMarshals) {
        allMarshalCandidates.push({
          lat: ev.pt.lat,
          lon: ev.pt.lon,
          ele: ev.pt.ele,
          courseId: course.id,
          courseName: course.name,
          pkMeters: ev.pt.cumDist,
          directionShort: ev.directionShort,
          riskLevel: ev.riskLevel,
          reason: ev.reason,
        });
      }
    }
  }

  // === Step B: Marshal Optimization & Sequential Numbering ===
  const rawPostsCount = allMarshalCandidates.length;
  const marshals: RaceWaypoint[] = [];
  let sharedPostsCount = 0;

  if (options.generateMarshals && allMarshalCandidates.length > 0) {
    interface MarshalCluster {
      latSum: number;
      lonSum: number;
      ele?: number;
      items: MarshalCandidate[];
    }

    const clusters: MarshalCluster[] = [];

    if (options.optimizeMarshals) {
      // Cluster candidates from ALL courses within marshalClusterRadiusMeters
      for (const cand of allMarshalCandidates) {
        let bestCluster: MarshalCluster | null = null;
        let bestDist = Infinity;
        for (const cl of clusters) {
          const cLat = cl.latSum / cl.items.length;
          const cLon = cl.lonSum / cl.items.length;
          const d = distanceMeters({ lat: cLat, lon: cLon }, cand);
          if (d <= options.marshalClusterRadiusMeters && d < bestDist) {
            bestDist = d;
            bestCluster = cl;
          }
        }
        if (bestCluster) {
          bestCluster.latSum += cand.lat;
          bestCluster.lonSum += cand.lon;
          bestCluster.items.push(cand);
        } else {
          clusters.push({
            latSum: cand.lat,
            lonSum: cand.lon,
            ele: cand.ele,
            items: [cand],
          });
        }
      }
    } else {
      for (const cand of allMarshalCandidates) {
        clusters.push({
          latSum: cand.lat,
          lonSum: cand.lon,
          ele: cand.ele,
          items: [cand],
        });
      }
    }

    // Order posts cleanly along the primary/longest course PK
    const primaryTrack =
      targetCourses.find((t) => t.course.id === options.activeCourseId)?.merged ??
      targetCourses.reduce((a, b) => (b.totalDist > a.totalDist ? b : a)).merged;

    const enrichedClusters = clusters.map((cl) => {
      const lat = cl.latSum / cl.items.length;
      const lon = cl.lonSum / cl.items.length;

      // Deduplicate instructions per course inside this post
      const perCourse = new Map<string, MarshalCandidate>();
      for (const item of cl.items) {
        const existing = perCourse.get(item.courseId);
        if (!existing || (item.riskLevel === 'high' && existing.riskLevel !== 'high')) {
          perCourse.set(item.courseId, item);
        }
      }

      const uniqueItems = Array.from(perCourse.values());
      const coveredCourseIds = uniqueItems.map((i) => i.courseId);
      const isShared = coveredCourseIds.length >= 2;
      const riskLevel: 'high' | 'medium' = uniqueItems.some((i) => i.riskLevel === 'high')
        ? 'high'
        : 'medium';

      // Sort key: PK along primary track if close, else min PK among covered courses
      let sortPk = Math.min(...uniqueItems.map((i) => i.pkMeters));
      if (primaryTrack.length > 0) {
        let bestD = Infinity;
        let bestPk = sortPk;
        for (const mp of primaryTrack) {
          const d = distanceMeters({ lat, lon }, mp);
          if (d < bestD) {
            bestD = d;
            bestPk = mp.cumDist;
          }
        }
        if (bestD < 100) sortPk = bestPk;
      }

      return {
        lat,
        lon,
        ele: cl.ele,
        uniqueItems,
        coveredCourseIds,
        isShared,
        riskLevel,
        sortPk,
      };
    });

    enrichedClusters.sort((a, b) => a.sortPk - b.sortPk);

    enrichedClusters.forEach((cl, idx) => {
      const num = idx + 1;
      if (cl.isShared) sharedPostsCount++;

      const courseInstructions = cl.uniqueItems
        .map(
          (i) =>
            `${i.courseName} (PK ${(i.pkMeters / 1000).toFixed(1)}) : ${i.directionShort}`
        )
        .join(' | ');
      const mainReason = cl.uniqueItems[0]?.reason ?? 'Intersection à risque';
      const riskText = cl.riskLevel === 'high' ? 'Risque élevé' : 'Vigilance';
      const titleScope = cl.isShared
        ? `Mutualisé (${cl.uniqueItems.map((i) => i.courseName).join(' + ')})`
        : cl.uniqueItems[0]?.courseName ?? '';

      marshals.push({
        id: uid('wpt'),
        lat: cl.lat,
        lon: cl.lon,
        ele: cl.ele,
        category: 'marshal',
        marshalNumber: num,
        riskLevel: cl.riskLevel,
        coveredCourseIds: cl.coveredCourseIds,
        courseId: cl.isShared ? undefined : cl.coveredCourseIds[0],
        name: `Poste S${num} — ${titleScope}`,
        desc: `[${riskText}] ${mainReason} • ${courseInstructions}`,
        pkMeters: cl.sortPk,
        autoGenerated: true,
      });
    });
  }

  return {
    arrows: allArrows,
    marshals,
    stats: {
      rawPostsCount,
      optimizedPostsCount: marshals.length,
      savedMarshals: Math.max(0, rawPostsCount - marshals.length),
      sharedPostsCount,
      arrowsGenerated: allArrows.length,
      usedOsmIntersections: osmIntersections.length > 0,
    },
  };
}

/**
 * Optimizes & renumbers all existing marshal waypoints (manual + auto) in course PK order,
 * merging nearby posts within `clusterRadiusMeters` when requested.
 */
export function optimizeAndRenumberMarshals(
  waypoints: RaceWaypoint[],
  courses: CourseLayer[],
  activeCourseId: string,
  clusterRadiusMeters = 35
): { waypoints: RaceWaypoint[]; saved: number } {
  const nonMarshals = waypoints.filter((w) => w.category !== 'marshal');
  const existingMarshals = waypoints.filter((w) => w.category === 'marshal');
  if (existingMarshals.length === 0) return { waypoints, saved: 0 };

  const visibleTracks = courses
    .filter((c) => c.visible)
    .map((c) => ({
      course: c,
      merged: buildMergedTrack(c.segments).mergedPoints,
    }))
    .filter((t) => t.merged.length >= 2);

  // Cluster nearby marshals
  const clusters: Array<{ latSum: number; lonSum: number; items: RaceWaypoint[] }> = [];
  for (const m of existingMarshals) {
    let matched = false;
    for (const cl of clusters) {
      const cLat = cl.latSum / cl.items.length;
      const cLon = cl.lonSum / cl.items.length;
      if (distanceMeters({ lat: cLat, lon: cLon }, m) <= clusterRadiusMeters) {
        cl.latSum += m.lat;
        cl.lonSum += m.lon;
        cl.items.push(m);
        matched = true;
        break;
      }
    }
    if (!matched) {
      clusters.push({ latSum: m.lat, lonSum: m.lon, items: [m] });
    }
  }

  const primaryMerged =
    visibleTracks.find((t) => t.course.id === activeCourseId)?.merged ??
    visibleTracks[0]?.merged ??
    [];

  const rebuilt = clusters.map((cl) => {
    const lat = cl.latSum / cl.items.length;
    const lon = cl.lonSum / cl.items.length;

    // Detect which visible courses pass within 45m of this marshal
    const coveredSet = new Set<string>();
    for (const m of cl.items) {
      if (m.courseId) coveredSet.add(m.courseId);
      m.coveredCourseIds?.forEach((id) => coveredSet.add(id));
    }
    for (const vt of visibleTracks) {
      for (const pt of vt.merged) {
        if (distanceMeters({ lat, lon }, pt) <= 45) {
          coveredSet.add(vt.course.id);
          break;
        }
      }
    }

    let sortPk = cl.items[0].pkMeters ?? Number.POSITIVE_INFINITY;
    if (primaryMerged.length > 0) {
      let bestD = Infinity;
      for (const pt of primaryMerged) {
        const d = distanceMeters({ lat, lon }, pt);
        if (d < bestD) {
          bestD = d;
          if (d <= 120) sortPk = pt.cumDist;
        }
      }
    }

    const riskLevel: 'high' | 'medium' = cl.items.some((i) => i.riskLevel === 'high')
      ? 'high'
      : 'medium';
    const combinedDesc = Array.from(
      new Set(cl.items.map((i) => i.desc.trim()).filter(Boolean))
    ).join(' / ');

    return {
      base: cl.items[0],
      lat,
      lon,
      coveredCourseIds: Array.from(coveredSet),
      riskLevel,
      desc: combinedDesc,
      sortPk,
    };
  });

  rebuilt.sort((a, b) => a.sortPk - b.sortPk);

  const courseNameMap = new Map(courses.map((c) => [c.id, c.name]));
  const numberedMarshals: RaceWaypoint[] = rebuilt.map((item, idx) => {
    const num = idx + 1;
    const scopeNames = item.coveredCourseIds
      .map((id) => courseNameMap.get(id))
      .filter(Boolean)
      .join(' + ');
    return {
      ...item.base,
      id: item.base.id,
      lat: item.lat,
      lon: item.lon,
      marshalNumber: num,
      riskLevel: item.riskLevel,
      coveredCourseIds: item.coveredCourseIds,
      pkMeters: Number.isFinite(item.sortPk) ? item.sortPk : item.base.pkMeters,
      name: scopeNames ? `Poste S${num} — ${scopeNames}` : `Poste signaleur S${num}`,
      desc: item.desc,
    };
  });

  return {
    waypoints: [...nonMarshals, ...numberedMarshals],
    saved: Math.max(0, existingMarshals.length - numberedMarshals.length),
  };
}
