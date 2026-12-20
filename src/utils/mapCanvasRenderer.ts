import {
  CourseLayer,
  MapLayerId,
  RaceWaypoint,
  WaypointCategory,
} from '../types/gpx';
import { buildMergedTrack, computeKmMarkers } from './geometry';
import { MAP_LAYERS, WAYPOINT_META } from './waypointMeta';

const TILE_SIZE = 256;

// Distinct dash styles when rendering multiple courses in B&W monochrome print mode
export const BW_DASH_PATTERNS: number[][] = [
  [],            // Solid
  [12, 6],       // Long dash
  [4, 5],        // Dotted
  [14, 5, 3, 5], // Dash-dot
  [8, 4, 2, 4, 2, 4],
];

// Simple in-memory image cache so multi-page exports & marshal sheets reuse tiles cleanly
const tileImageCache = new Map<string, Promise<HTMLImageElement | null>>();

export function latLonToWorldPx(
  lat: number,
  lon: number,
  zoom: number
): { x: number; y: number } {
  const scale = TILE_SIZE * Math.pow(2, zoom);
  const x = ((lon + 180) / 360) * scale;
  const sinLat = Math.sin((lat * Math.PI) / 180);
  const clamped = Math.max(-0.9999, Math.min(0.9999, sinLat));
  const y =
    (0.5 - Math.log((1 + clamped) / (1 - clamped)) / (4 * Math.PI)) * scale;
  return { x, y };
}

export function worldPxToLatLon(
  x: number,
  y: number,
  zoom: number
): { lat: number; lon: number } {
  const scale = TILE_SIZE * Math.pow(2, zoom);
  const lon = (x / scale) * 360 - 180;
  const n = Math.PI - (2 * Math.PI * y) / scale;
  const lat = (180 / Math.PI) * Math.atan(0.5 * (Math.exp(n) - Math.exp(-n)));
  return { lat, lon };
}

export function metersPerWorldPixel(lat: number, zoom: number): number {
  return (156543.03392 * Math.cos((lat * Math.PI) / 180)) / Math.pow(2, zoom);
}

function buildTileUrl(layerId: MapLayerId, z: number, x: number, y: number): string {
  const cfg = MAP_LAYERS[layerId];
  const sub = ['a', 'b', 'c'][Math.abs(x + y) % 3];
  return cfg.url
    .replace('{s}', sub)
    .replace('{z}', String(z))
    .replace('{x}', String(x))
    .replace('{y}', String(y));
}

function loadTileImage(url: string): Promise<HTMLImageElement | null> {
  const cached = tileImageCache.get(url);
  if (cached) return cached;

  const p = new Promise<HTMLImageElement | null>((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    const timer = setTimeout(() => resolve(null), 9000);
    img.onload = () => {
      clearTimeout(timer);
      resolve(img);
    };
    img.onerror = () => {
      clearTimeout(timer);
      resolve(null);
    };
    img.src = url;
  });

  if (tileImageCache.size > 600) {
    tileImageCache.clear();
  }
  tileImageCache.set(url, p);
  return p;
}

async function fetchTilesPool(
  requests: Array<{ url: string; tx: number; ty: number }>,
  concurrency = 8
): Promise<Array<{ img: HTMLImageElement | null; tx: number; ty: number }>> {
  const results: Array<{ img: HTMLImageElement | null; tx: number; ty: number }> =
    new Array(requests.length);
  let cursor = 0;

  const worker = async () => {
    while (cursor < requests.length) {
      const idx = cursor++;
      const req = requests[idx];
      const img = await loadTileImage(req.url);
      results[idx] = { img, tx: req.tx, ty: req.ty };
    }
  };

  await Promise.all(
    Array.from({ length: Math.min(concurrency, requests.length) }, () => worker())
  );
  return results;
}

export interface WorldBox {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
  zoom: number;
}

export interface RenderMapSnapshotParams {
  box: WorldBox;
  pixelWidth: number;
  pixelHeight: number;
  includeBaseMap: boolean;
  baseMapLayer: MapLayerId;
  courses: CourseLayer[];
  waypoints: RaceWaypoint[];
  includeSignageArrows: boolean;
  includeMarshals: boolean;
  includeOtherWaypoints: boolean;
  includeKmMarkers: boolean;
  kmInterval?: number;
  monochrome?: boolean;
  highlightZoomBoxLatLon?: {
    minLat: number;
    maxLat: number;
    minLon: number;
    maxLon: number;
  };
  highlightMarshalPoint?: {
    lat: number;
    lon: number;
    label: string;
  };
  focusMarshalId?: string;
}

function drawOrientedArrowOnCanvas(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  size: number,
  bgColor: string,
  category: WaypointCategory,
  inDeg?: number,
  outDeg?: number,
  badgeText?: string,
  monochrome?: boolean
) {
  const half = size / 2;
  const r = size * 0.24;

  ctx.save();
  // Shadow
  ctx.shadowColor = 'rgba(15,23,42,0.32)';
  ctx.shadowBlur = 4;
  ctx.shadowOffsetY = 1.5;

  // Rounded square background (or circle for no entry)
  ctx.beginPath();
  if (category === 'sign_no_entry') {
    ctx.arc(cx, cy, half, 0, Math.PI * 2);
  } else {
    ctx.roundRect(cx - half, cy - half, size, size, r);
  }
  ctx.fillStyle = monochrome ? '#ffffff' : bgColor;
  ctx.fill();
  ctx.shadowColor = 'transparent';
  ctx.lineWidth = Math.max(1.8, size * 0.085);
  ctx.strokeStyle = monochrome ? '#0f172a' : '#ffffff';
  ctx.stroke();

  // Inner symbol
  ctx.strokeStyle = monochrome ? '#0f172a' : '#ffffff';
  ctx.fillStyle = monochrome ? '#0f172a' : '#ffffff';
  ctx.lineWidth = Math.max(2, size * 0.105);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  if (category === 'sign_no_entry') {
    const barW = size * 0.56;
    const barH = size * 0.17;
    ctx.fillRect(cx - barW / 2, cy - barH / 2, barW, barH);
  } else {
    const inAngle = inDeg ?? outDeg ?? 0;
    const outAngle = outDeg ?? inDeg ?? 0;
    const diff = ((outAngle - inAngle + 540) % 360) - 180;
    const toRad = (d: number) => (d * Math.PI) / 180;

    if (category === 'sign_uturn') {
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(toRad(inAngle));
      const u = size / 24;
      ctx.beginPath();
      ctx.moveTo(3.5 * u, 7 * u);
      ctx.lineTo(3.5 * u, -0.5 * u);
      ctx.arc(0, -0.5 * u, 3.5 * u, 0, Math.PI, true);
      ctx.lineTo(-3.5 * u, 4.5 * u);
      ctx.moveTo(-6.3 * u, 1.7 * u);
      ctx.lineTo(-3.5 * u, 4.5 * u);
      ctx.lineTo(-0.7 * u, 1.7 * u);
      ctx.stroke();
      ctx.restore();
    } else if (category === 'sign_straight' || Math.abs(diff) < 18) {
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(toRad(outAngle));
      const u = size / 24;
      ctx.beginPath();
      ctx.moveTo(0, 7 * u);
      ctx.lineTo(0, -6.5 * u);
      ctx.moveTo(-4.8 * u, -1.7 * u);
      ctx.lineTo(0, -6.5 * u);
      ctx.lineTo(4.8 * u, -1.7 * u);
      ctx.stroke();
      ctx.restore();
    } else {
      const u = size / 24;
      const uxIn = Math.sin(toRad(inAngle));
      const uyIn = -Math.cos(toRad(inAngle));
      const uxOut = Math.sin(toRad(outAngle));
      const uyOut = -Math.cos(toRad(outAngle));

      const ex = cx - uxIn * 7.2 * u;
      const ey = cy - uyIn * 7.2 * u;
      const qx = cx + uxIn * 1.4 * u;
      const qy = cy + uyIn * 1.4 * u;
      const tx = cx + uxOut * 7.6 * u;
      const ty = cy + uyOut * 7.6 * u;

      const wingLen = 5.0 * u;
      const w1 = toRad(outAngle + 180 - 38);
      const w2 = toRad(outAngle + 180 + 38);

      ctx.beginPath();
      ctx.moveTo(ex, ey);
      ctx.quadraticCurveTo(qx, qy, tx, ty);
      ctx.moveTo(tx + Math.sin(w1) * wingLen, ty - Math.cos(w1) * wingLen);
      ctx.lineTo(tx, ty);
      ctx.lineTo(tx + Math.sin(w2) * wingLen, ty - Math.cos(w2) * wingLen);
      ctx.stroke();
    }
  }

  // Horizontal course pill underneath when multi-course
  if (badgeText) {
    ctx.font = `bold ${Math.round(size * 0.36)}px system-ui, sans-serif`;
    const tw = ctx.measureText(badgeText).width;
    const pw = tw + 8;
    const ph = Math.round(size * 0.5);
    const py = cy + half + 2;
    ctx.fillStyle = monochrome ? '#ffffff' : bgColor;
    ctx.strokeStyle = monochrome ? '#0f172a' : '#ffffff';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.roundRect(cx - pw / 2, py, pw, ph, 3);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = monochrome ? '#0f172a' : '#ffffff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(badgeText, cx, py + ph / 2 + 0.5);
  }

  ctx.restore();
}

function drawMarshalPinOnCanvas(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number,
  marshalNumber: number | undefined,
  riskLevel: 'high' | 'medium' | undefined,
  coveredColors: string[],
  isFocus: boolean,
  monochrome?: boolean
) {
  ctx.save();

  if (isFocus) {
    ctx.beginPath();
    ctx.arc(cx, cy, radius * 1.75, 0, Math.PI * 2);
    ctx.fillStyle = monochrome ? 'rgba(15,23,42,0.14)' : 'rgba(15,118,110,0.22)';
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = monochrome ? '#0f172a' : '#0f766e';
    ctx.stroke();
  }

  ctx.shadowColor = 'rgba(15,23,42,0.38)';
  ctx.shadowBlur = 5;
  ctx.shadowOffsetY = 1.5;

  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.fillStyle = monochrome ? '#ffffff' : '#facc15';
  ctx.fill();
  ctx.shadowColor = 'transparent';
  ctx.lineWidth = Math.max(2.2, radius * 0.2);
  ctx.strokeStyle = monochrome
    ? '#0f172a'
    : riskLevel === 'high'
    ? '#dc2626'
    : '#0f172a';
  ctx.stroke();

  // Label S#
  const label = marshalNumber !== undefined ? `S${marshalNumber}` : 'S';
  ctx.fillStyle = '#0f172a';
  ctx.font = `900 ${Math.round(radius * 0.85)}px ui-monospace, monospace`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, cx, cy + 0.5);

  // Course coverage dots (in color mode)
  if (!monochrome && coveredColors.length > 0) {
    const dotR = Math.max(2.5, radius * 0.22);
    const gap = dotR * 2.6;
    const totalW = (coveredColors.length - 1) * gap + dotR * 2 + 6;
    const py = cy + radius + 3;
    ctx.fillStyle = 'rgba(15,23,42,0.88)';
    ctx.beginPath();
    ctx.roundRect(cx - totalW / 2, py, totalW, dotR * 2 + 4, 999);
    ctx.fill();
    coveredColors.slice(0, 5).forEach((col, i) => {
      const dx = cx - ((coveredColors.length - 1) * gap) / 2 + i * gap;
      ctx.beginPath();
      ctx.arc(dx, py + dotR + 2, dotR, 0, Math.PI * 2);
      ctx.fillStyle = col;
      ctx.fill();
    });
  }

  ctx.restore();
}

/**
 * Renders a crisp high-resolution map image (base tiles + selected courses + oriented arrows + marshals + PK)
 * directly onto an offscreen HTMLCanvasElement.
 */
export async function renderMapSnapshotToCanvas(
  params: RenderMapSnapshotParams
): Promise<HTMLCanvasElement> {
  const {
    box,
    pixelWidth,
    pixelHeight,
    includeBaseMap,
    baseMapLayer,
    courses,
    waypoints,
    includeSignageArrows,
    includeMarshals,
    includeOtherWaypoints,
    includeKmMarkers,
    kmInterval = 1,
    monochrome = false,
    highlightZoomBoxLatLon,
    highlightMarshalPoint,
    focusMarshalId,
  } = params;

  const canvas = document.createElement('canvas');
  canvas.width = Math.max(100, Math.round(pixelWidth));
  canvas.height = Math.max(100, Math.round(pixelHeight));
  const ctx = canvas.getContext('2d')!;

  // Base background
  ctx.fillStyle = includeBaseMap ? '#e2e8f0' : '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  const worldW = box.maxX - box.minX;
  const worldH = box.maxY - box.minY;
  const scaleX = canvas.width / worldW;
  const scaleY = canvas.height / worldH;

  const toCanvas = (lat: number, lon: number) => {
    const wp = latLonToWorldPx(lat, lon, box.zoom);
    return {
      x: (wp.x - box.minX) * scaleX,
      y: (wp.y - box.minY) * scaleY,
    };
  };

  // 1. Base map tiles
  if (includeBaseMap) {
    const cfg = MAP_LAYERS[baseMapLayer];
    const tileZoom = Math.min(box.zoom, cfg.maxNativeZoom ?? cfg.maxZoom);
    const zoomFactor = Math.pow(2, box.zoom - tileZoom);

    const minTileX = Math.floor(box.minX / (TILE_SIZE * zoomFactor));
    const maxTileX = Math.floor(box.maxX / (TILE_SIZE * zoomFactor));
    const minTileY = Math.floor(box.minY / (TILE_SIZE * zoomFactor));
    const maxTileY = Math.floor(box.maxY / (TILE_SIZE * zoomFactor));
    const maxTileIndex = Math.pow(2, tileZoom) - 1;

    const requests: Array<{ url: string; tx: number; ty: number }> = [];
    for (let tx = minTileX; tx <= maxTileX; tx++) {
      for (let ty = minTileY; ty <= maxTileY; ty++) {
        if (ty < 0 || ty > maxTileIndex) continue;
        const wrappedX = ((tx % (maxTileIndex + 1)) + (maxTileIndex + 1)) % (maxTileIndex + 1);
        requests.push({
          url: buildTileUrl(baseMapLayer, tileZoom, wrappedX, ty),
          tx,
          ty,
        });
      }
    }

    const loaded = await fetchTilesPool(requests, 8);
    ctx.save();
    if (monochrome) {
      ctx.filter = 'grayscale(100%) contrast(105%) brightness(112%)';
    }
    for (const item of loaded) {
      if (!item.img) continue;
      const dx = (item.tx * TILE_SIZE * zoomFactor - box.minX) * scaleX;
      const dy = (item.ty * TILE_SIZE * zoomFactor - box.minY) * scaleY;
      const dw = TILE_SIZE * zoomFactor * scaleX;
      const dh = TILE_SIZE * zoomFactor * scaleY;
      ctx.drawImage(item.img, dx, dy, dw + 0.6, dh + 0.6);
    }
    ctx.restore();

    if (monochrome) {
      // Soft white wash so black vector tracks & labels stay ultra crisp on B&W printers
      ctx.fillStyle = 'rgba(255,255,255,0.22)';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
    }
  } else {
    // Subtle clean coordinate grid when printing without base map
    ctx.strokeStyle = '#f1f5f9';
    ctx.lineWidth = 1;
    const step = Math.round(Math.min(canvas.width, canvas.height) / 10);
    for (let x = step; x < canvas.width; x += step) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, canvas.height);
      ctx.stroke();
    }
    for (let y = step; y < canvas.height; y += step) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(canvas.width, y);
      ctx.stroke();
    }
  }

  // Scale strokes relative to canvas resolution
  const unit = Math.max(1, Math.min(canvas.width, canvas.height) / 900);

  // 2. Draw Selected Courses
  const courseMap = new Map(courses.map((c) => [c.id, c]));
  const multiCourse = courses.length >= 2;

  courses.forEach((course, cIdx) => {
    const visibleSegs = course.segments.filter((s) => s.visible && s.points.length >= 2);
    const strokeWidth = Math.max(3, (4.4 + (courses.length - 1 - cIdx) * 0.8) * unit);

    for (const seg of visibleSegs) {
      const pts = seg.points.map((p) => toCanvas(p.lat, p.lon));
      // White casing
      ctx.save();
      ctx.beginPath();
      pts.forEach((p, idx) => (idx === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = strokeWidth + 3.2 * unit;
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';
      ctx.stroke();

      // Main track line
      ctx.beginPath();
      pts.forEach((p, idx) => (idx === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
      ctx.strokeStyle = monochrome ? '#0f172a' : course.color;
      ctx.lineWidth = strokeWidth;
      if (monochrome && multiCourse) {
        const dash = BW_DASH_PATTERNS[cIdx % BW_DASH_PATTERNS.length].map(
          (v) => v * unit
        );
        ctx.setLineDash(dash);
      }
      ctx.stroke();
      ctx.restore();
    }

    // Subtle direction chevrons along course
    const built = buildMergedTrack(course.segments);
    const merged = built.mergedPoints;
    if (merged.length >= 2) {
      const spacingPx = 140 * unit;
      let distAcc = spacingPx * 0.5;
      for (let i = 1; i < merged.length; i++) {
        const p1 = toCanvas(merged[i - 1].lat, merged[i - 1].lon);
        const p2 = toCanvas(merged[i].lat, merged[i].lon);
        const segPx = Math.hypot(p2.x - p1.x, p2.y - p1.y);
        distAcc += segPx;
        if (distAcc < spacingPx) continue;
        distAcc = 0;
        if (
          p2.x < -10 ||
          p2.x > canvas.width + 10 ||
          p2.y < -10 ||
          p2.y > canvas.height + 10
        ) {
          continue;
        }
        const angle = Math.atan2(p2.y - p1.y, p2.x - p1.x);
        const chev = 5.5 * unit;
        ctx.save();
        ctx.translate(p2.x, p2.y);
        ctx.rotate(angle);
        ctx.beginPath();
        ctx.moveTo(chev, 0);
        ctx.lineTo(-chev * 0.8, -chev * 0.75);
        ctx.lineTo(-chev * 0.35, 0);
        ctx.lineTo(-chev * 0.8, chev * 0.75);
        ctx.closePath();
        ctx.fillStyle = monochrome ? '#0f172a' : course.color;
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1.2 * unit;
        ctx.stroke();
        ctx.fill();
        ctx.restore();
      }
    }
  });

  // 3. KM Markers (for first/longest selected course to avoid clutter)
  if (includeKmMarkers && courses.length > 0) {
    const primary = courses[courses.length - 1];
    const merged = buildMergedTrack(primary.segments).mergedPoints;
    const markers = computeKmMarkers(merged, kmInterval);
    const fontSize = Math.round(10 * unit);
    ctx.font = `700 ${fontSize}px system-ui, sans-serif`;

    for (const m of markers) {
      const pt = toCanvas(m.lat, m.lon);
      if (pt.x < 10 || pt.x > canvas.width - 10 || pt.y < 10 || pt.y > canvas.height - 10) {
        continue;
      }
      const txt = `${m.km} km`;
      const tw = ctx.measureText(txt).width;
      const pw = tw + 10 * unit;
      const ph = 16 * unit;
      ctx.save();
      ctx.fillStyle = '#ffffff';
      ctx.strokeStyle = monochrome ? '#0f172a' : '#0f766e';
      ctx.lineWidth = 1.4 * unit;
      ctx.beginPath();
      ctx.roundRect(pt.x - pw / 2, pt.y - ph / 2, pw, ph, 999);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#0f172a';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(txt, pt.x, pt.y + 0.5);
      ctx.restore();
    }
  }

  // 4. Waypoints: Signage arrows, Logistics, Marshals
  const selectedCourseIds = new Set(courses.map((c) => c.id));
  const arrowSize = Math.max(18, Math.round(23 * unit));
  const marshalRadius = Math.max(11, Math.round(13.5 * unit));

  for (const wp of waypoints) {
    const meta = WAYPOINT_META[wp.category];
    const isSign = meta.group === 'signage';
    const isMarshal = wp.category === 'marshal';

    if (isSign && !includeSignageArrows) continue;
    if (isMarshal && !includeMarshals) continue;
    if (!isSign && !isMarshal && !includeOtherWaypoints) continue;

    // Filter course-bound waypoints to selected courses
    if (wp.courseId && selectedCourseIds.size > 0 && !selectedCourseIds.has(wp.courseId)) {
      continue;
    }

    const pt = toCanvas(wp.lat, wp.lon);
    if (
      pt.x < -30 ||
      pt.x > canvas.width + 30 ||
      pt.y < -30 ||
      pt.y > canvas.height + 30
    ) {
      continue;
    }

    if (isSign) {
      const owner = wp.courseId ? courseMap.get(wp.courseId) : undefined;
      const bg =
        wp.category === 'sign_no_entry'
          ? '#dc2626'
          : owner?.color ?? wp.courseColor ?? meta.bgColor;
      const badge =
        multiCourse && owner ? owner.name.slice(0, 7) : undefined;
      drawOrientedArrowOnCanvas(
        ctx,
        pt.x,
        pt.y,
        arrowSize,
        bg,
        wp.category,
        wp.incomingBearingDeg,
        wp.outgoingBearingDeg,
        badge,
        monochrome
      );
    } else if (isMarshal) {
      const coveredColors = (wp.coveredCourseIds ?? [])
        .map((cid) => courseMap.get(cid)?.color)
        .filter((c): c is string => Boolean(c));
      drawMarshalPinOnCanvas(
        ctx,
        pt.x,
        pt.y,
        marshalRadius,
        wp.marshalNumber,
        wp.riskLevel,
        coveredColors,
        wp.id === focusMarshalId,
        monochrome
      );
    } else {
      // Other logistics pin (Start, Finish, Aid, Cutoff, Medical, Danger)
      const r = Math.max(8, Math.round(10 * unit));
      ctx.save();
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, r, 0, Math.PI * 2);
      ctx.fillStyle = monochrome ? '#ffffff' : meta.bgColor;
      ctx.fill();
      ctx.lineWidth = 2 * unit;
      ctx.strokeStyle = monochrome ? '#0f172a' : '#ffffff';
      ctx.stroke();

      const shortCode =
        wp.category === 'start'
          ? 'D'
          : wp.category === 'finish'
          ? 'A'
          : wp.category === 'aid_water' || wp.category === 'aid_food'
          ? 'R'
          : wp.category === 'medical'
          ? '+'
          : wp.category === 'cutoff'
          ? 'BH'
          : '!';
      ctx.fillStyle = monochrome ? '#0f172a' : meta.color;
      ctx.font = `900 ${Math.round(r * 0.95)}px system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(shortCode, pt.x, pt.y + 0.5);
      ctx.restore();
    }
  }

  // 5. Optional Zoom Frame (for Mini-Map in top-right of PDF page!)
  if (highlightZoomBoxLatLon) {
    const tl = toCanvas(highlightZoomBoxLatLon.maxLat, highlightZoomBoxLatLon.minLon);
    const br = toCanvas(highlightZoomBoxLatLon.minLat, highlightZoomBoxLatLon.maxLon);
    const rx = Math.min(tl.x, br.x);
    const ry = Math.min(tl.y, br.y);
    const rw = Math.max(8, Math.abs(br.x - tl.x));
    const rh = Math.max(8, Math.abs(br.y - tl.y));

    ctx.save();
    ctx.fillStyle = monochrome ? 'rgba(15,23,42,0.12)' : 'rgba(220,38,38,0.14)';
    ctx.fillRect(rx, ry, rw, rh);
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = Math.max(3.5, 4 * unit);
    ctx.strokeRect(rx, ry, rw, rh);
    ctx.strokeStyle = monochrome ? '#0f172a' : '#dc2626';
    ctx.lineWidth = Math.max(2, 2.4 * unit);
    ctx.strokeRect(rx, ry, rw, rh);
    ctx.restore();
  }

  // 6. Optional Marshal Target Marker (for Marshal Sheet Mini-Map!)
  if (highlightMarshalPoint) {
    const pt = toCanvas(highlightMarshalPoint.lat, highlightMarshalPoint.lon);
    ctx.save();
    ctx.beginPath();
    ctx.arc(pt.x, pt.y, 12 * unit, 0, Math.PI * 2);
    ctx.fillStyle = monochrome ? 'rgba(15,23,42,0.18)' : 'rgba(220,38,38,0.22)';
    ctx.fill();
    ctx.beginPath();
    ctx.arc(pt.x, pt.y, 6.5 * unit, 0, Math.PI * 2);
    ctx.fillStyle = monochrome ? '#0f172a' : '#dc2626';
    ctx.fill();
    ctx.lineWidth = 2 * unit;
    ctx.strokeStyle = '#ffffff';
    ctx.stroke();
    ctx.restore();
  }

  return canvas;
}

/**
 * Computes the optimal Web Mercator zoom & centered WorldBox to fit a lat/lon bounding box
 * inside a target aspect ratio (width/height), guaranteeing crisp tile resolution.
 */
export function computeFittedWorldBox(
  points: Array<{ lat: number; lon: number }>,
  aspectRatio: number,
  targetPixelWidth: number,
  paddingRatio = 0.08,
  maxZoom = 17
): WorldBox {
  let minLat = Infinity;
  let maxLat = -Infinity;
  let minLon = Infinity;
  let maxLon = -Infinity;

  for (const p of points) {
    if (p.lat < minLat) minLat = p.lat;
    if (p.lat > maxLat) maxLat = p.lat;
    if (p.lon < minLon) minLon = p.lon;
    if (p.lon > maxLon) maxLon = p.lon;
  }

  if (!Number.isFinite(minLat)) {
    minLat = 45.88;
    maxLat = 45.91;
    minLon = 6.13;
    maxLon = 6.18;
  }

  const latSpan = Math.max(0.002, maxLat - minLat);
  const lonSpan = Math.max(0.002, maxLon - minLon);
  minLat -= latSpan * paddingRatio;
  maxLat += latSpan * paddingRatio;
  minLon -= lonSpan * paddingRatio;
  maxLon += lonSpan * paddingRatio;

  // Pick zoom level where geographic span fits close to targetPixelWidth
  let bestZoom = 13;
  for (let z = 18; z >= 5; z--) {
    const tl = latLonToWorldPx(maxLat, minLon, z);
    const br = latLonToWorldPx(minLat, maxLon, z);
    const w = Math.abs(br.x - tl.x);
    const h = Math.abs(br.y - tl.y);
    const neededW = Math.max(w, h * aspectRatio);
    if (neededW <= targetPixelWidth * 1.15) {
      bestZoom = Math.min(z, maxZoom);
      break;
    }
  }

  const tl = latLonToWorldPx(maxLat, minLon, bestZoom);
  const br = latLonToWorldPx(minLat, maxLon, bestZoom);
  let w = Math.max(20, br.x - tl.x);
  let h = Math.max(20, br.y - tl.y);
  const cx = (tl.x + br.x) / 2;
  const cy = (tl.y + br.y) / 2;

  // Expand shorter side to match exact aspectRatio
  if (w / h > aspectRatio) {
    h = w / aspectRatio;
  } else {
    w = h * aspectRatio;
  }

  return {
    minX: cx - w / 2,
    maxX: cx + w / 2,
    minY: cy - h / 2,
    maxY: cy + h / 2,
    zoom: bestZoom,
  };
}
