import { jsPDF } from 'jspdf';
import QRCode from 'qrcode';
import {
  AppSettings,
  CourseLayer,
  MarshalSheetExportOptions,
  RaceWaypoint,
} from '../types/gpx';
import { buildMergedTrack, distanceMeters } from './geometry';
import { computeTrackBearingsNear } from './intersectionsAndMarshals';
import {
  BW_DASH_PATTERNS,
  computeFittedWorldBox,
  latLonToWorldPx,
  metersPerWorldPixel,
  renderMapSnapshotToCanvas,
  WorldBox,
} from './mapCanvasRenderer';
import { MAP_LAYERS } from './waypointMeta';

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean;
  const n = parseInt(full, 16);
  if (Number.isNaN(n)) return [15, 118, 110];
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function formatDms(deg: number, posHem: string, negHem: string): string {
  const hem = deg >= 0 ? posHem : negHem;
  const abs = Math.abs(deg);
  const d = Math.floor(abs);
  const mFloat = (abs - d) * 60;
  const m = Math.floor(mFloat);
  const s = ((mFloat - m) * 60).toFixed(1);
  return `${d}°${String(m).padStart(2, '0')}'${s}"${hem}`;
}

function cardinalFrench(bearingDeg: number): string {
  const dirs = ['Nord', 'Nord-Est', 'Est', 'Sud-Est', 'Sud', 'Sud-Ouest', 'Ouest', 'Nord-Ouest'];
  const idx = Math.round((((bearingDeg % 360) + 360) % 360) / 45) % 8;
  return dirs[idx];
}

function turnInstructionFrench(turnDeg: number): string {
  const abs = Math.abs(turnDeg);
  if (abs >= 145) return 'Demi-tour';
  if (turnDeg >= 25) return 'Tourner à droite';
  if (turnDeg <= -25) return 'Tourner à gauche';
  return 'Continuer tout droit';
}

interface CoursePassInfo {
  course: CourseLayer;
  courseIndex: number;
  pkMeters: number;
  incomingDeg: number; // Travel heading arriving at intersection
  outgoingDeg: number; // Travel heading leaving intersection
  fromCardinal: string; // Compass side runners arrive FROM
  toCardinal: string;   // Compass side runners leave TOWARD
  instruction: string;
}

function analyzeCoursesAtMarshal(
  marshal: RaceWaypoint,
  courses: CourseLayer[]
): CoursePassInfo[] {
  const results: CoursePassInfo[] = [];
  const preferredIds = new Set(marshal.coveredCourseIds ?? []);

  courses.forEach((course, idx) => {
    const built = buildMergedTrack(course.segments);
    if (built.mergedPoints.length < 2) return;

    // Check closest point on this course
    let bestDist = Infinity;
    let bestPk = 0;
    for (const pt of built.mergedPoints) {
      const d = distanceMeters(marshal, pt);
      if (d < bestDist) {
        bestDist = d;
        bestPk = pt.cumDist;
      }
    }

    const isCovered =
      preferredIds.size > 0 ? preferredIds.has(course.id) : bestDist <= 100;
    if (!isCovered && bestDist > 60) return;

    const bearings = computeTrackBearingsNear(
      marshal.lat,
      marshal.lon,
      built.mergedPoints,
      Math.max(150, bestDist + 20)
    );
    if (!bearings) return;

    // Runners ARRIVE FROM the opposite compass direction of incomingDeg!
    const arriveFromDeg = (bearings.incomingDeg + 180) % 360;

    results.push({
      course,
      courseIndex: idx,
      pkMeters: bestPk,
      incomingDeg: bearings.incomingDeg,
      outgoingDeg: bearings.outgoingDeg,
      fromCardinal: cardinalFrench(arriveFromDeg),
      toCardinal: cardinalFrench(bearings.outgoingDeg),
      instruction: turnInstructionFrench(bearings.turnDeg),
    });
  });

  return results;
}

/**
 * Draws a crisp vector intersection diagram on the A4 Marshal Sheet showing
 * where EACH course arrives from (dashed/light incoming arrow) and where it leaves toward
 * (bold solid/patterned outgoing arrow + course tag), with compass rose N/E/S/O.
 */
function drawIntersectionSchematic(
  doc: jsPDF,
  cx: number,
  cy: number,
  radius: number,
  passes: CoursePassInfo[],
  marshalNumber: number | undefined,
  isBw: boolean
) {
  // Outer compass circle
  doc.setDrawColor(isBw ? 80 : 148, isBw ? 80 : 163, isBw ? 80 : 184);
  doc.setLineWidth(0.3);
  doc.setLineDashPattern([1.2, 1.2], 0);
  doc.circle(cx, cy, radius, 'S');
  doc.setLineDashPattern([], 0);

  // Subtle crosshairs
  doc.setDrawColor(226, 232, 240);
  doc.setLineWidth(0.2);
  doc.line(cx - radius, cy, cx + radius, cy);
  doc.line(cx, cy - radius, cx, cy + radius);

  // Compass labels N / E / S / O
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7);
  doc.setTextColor(71, 85, 105);
  doc.text('N', cx, cy - radius - 1.5, { align: 'center' });
  doc.text('S', cx, cy + radius + 3.2, { align: 'center' });
  doc.text('E', cx + radius + 2.5, cy + 1, { align: 'center' });
  doc.text('O', cx - radius - 2.5, cy + 1, { align: 'center' });

  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dirVec = (deg: number) => ({
    x: Math.sin(toRad(deg)),
    y: -Math.cos(toRad(deg)),
  });

  const drawArrowHead = (
    tipX: number,
    tipY: number,
    headingDeg: number,
    len: number,
    rgb: [number, number, number]
  ) => {
    const v1 = dirVec(headingDeg + 180 - 28);
    const v2 = dirVec(headingDeg + 180 + 28);
    doc.setFillColor(rgb[0], rgb[1], rgb[2]);
    doc.setDrawColor(rgb[0], rgb[1], rgb[2]);
    doc.triangle(
      tipX,
      tipY,
      tipX + v1.x * len,
      tipY + v1.y * len,
      tipX + v2.x * len,
      tipY + v2.y * len,
      'F'
    );
  };

  // Draw each course's arrival & departure vectors (slightly spread laterally so overlapping courses stay readable)
  const count = passes.length;
  passes.forEach((p, idx) => {
    const lateralOffset = count > 1 ? (idx - (count - 1) / 2) * 1.9 : 0;
    const rgb: [number, number, number] = isBw
      ? [15, 23, 42]
      : hexToRgb(p.course.color);

    // 1. Incoming leg (from perimeter at arriveFromDeg -> toward center)
    const inDir = dirVec(p.incomingDeg);
    const inPerp = { x: -inDir.y, y: inDir.x };
    const startX = cx - inDir.x * (radius - 1) + inPerp.x * lateralOffset;
    const startY = cy - inDir.y * (radius - 1) + inPerp.y * lateralOffset;
    const midInX = cx - inDir.x * 4.5 + inPerp.x * lateralOffset;
    const midInY = cy - inDir.y * 4.5 + inPerp.y * lateralOffset;

    doc.setDrawColor(rgb[0], rgb[1], rgb[2]);
    doc.setLineWidth(0.55);
    doc.setLineDashPattern([1.6, 1.3], 0);
    doc.line(startX, startY, midInX, midInY);
    doc.setLineDashPattern([], 0);
    // Small incoming arrowhead halfway in to clearly show ARRIVAL direction
    const inMidArrowX = (startX + midInX) / 2 + inDir.x * 1.2;
    const inMidArrowY = (startY + midInY) / 2 + inDir.y * 1.2;
    drawArrowHead(inMidArrowX, inMidArrowY, p.incomingDeg, 2.1, rgb);

    // 2. Outgoing leg (bold from center -> toward perimeter at outgoingDeg)
    const outDir = dirVec(p.outgoingDeg);
    const outPerp = { x: -outDir.y, y: outDir.x };
    const outStartX = cx + outDir.x * 4.5 + outPerp.x * lateralOffset;
    const outStartY = cy + outDir.y * 4.5 + outPerp.y * lateralOffset;
    const endX = cx + outDir.x * (radius - 2.2) + outPerp.x * lateralOffset;
    const endY = cy + outDir.y * (radius - 2.2) + outPerp.y * lateralOffset;

    doc.setDrawColor(rgb[0], rgb[1], rgb[2]);
    doc.setLineWidth(1.1);
    if (isBw && count > 1) {
      const dash = BW_DASH_PATTERNS[p.courseIndex % BW_DASH_PATTERNS.length].map(
        (v) => v * 0.22
      );
      doc.setLineDashPattern(dash, 0);
    }
    doc.line(outStartX, outStartY, endX, endY);
    doc.setLineDashPattern([], 0);

    // Bold outgoing arrowhead
    drawArrowHead(
      endX + outDir.x * 1.6,
      endY + outDir.y * 1.6,
      p.outgoingDeg,
      3.1,
      rgb
    );

    // Compact course label near outgoing tip
    const lblX = cx + outDir.x * (radius - 6.5) + outPerp.x * (lateralOffset * 2.4 + (lateralOffset >= 0 ? 3.2 : -3.2));
    const lblY = cy + outDir.y * (radius - 6.5) + outPerp.y * (lateralOffset * 2.4 + (lateralOffset >= 0 ? 3.2 : -3.2));
    const tag = p.course.name.slice(0, 8);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(5.8);
    const tw = doc.getTextWidth(tag) + 2.4;
    doc.setFillColor(isBw ? 255 : rgb[0], isBw ? 255 : rgb[1], isBw ? 255 : rgb[2]);
    doc.setDrawColor(rgb[0], rgb[1], rgb[2]);
    doc.setLineWidth(0.25);
    doc.roundedRect(lblX - tw / 2, lblY - 2, tw, 3.6, 0.8, 0.8, 'FD');
    doc.setTextColor(isBw ? 15 : 255, isBw ? 23 : 255, isBw ? 42 : 255);
    doc.text(tag, lblX, lblY + 0.6, { align: 'center' });
  });

  // Center Marshal Post Circle S#
  doc.setFillColor(isBw ? 255 : 250, isBw ? 255 : 204, isBw ? 255 : 21);
  doc.setDrawColor(15, 23, 42);
  doc.setLineWidth(0.6);
  doc.circle(cx, cy, 4.4, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(15, 23, 42);
  doc.text(`S${marshalNumber ?? '?'}`, cx, cy + 1.1, { align: 'center' });
}

/**
 * Generates clean A4 Marshal Sheets (1 page per marshal) in sober Color PDF
 * or ink-saving high-contrast B&W Print mode, with zoomed map, overview mini-map,
 * clickable Google Maps link, scannable QR code, per-course intersection schematic,
 * schedule, parking, instructions, and debalisage notes.
 */
export async function exportMarshalSheetsToPdf(
  eventName: string,
  allCourses: CourseLayer[],
  allWaypoints: RaceWaypoint[],
  settings: AppSettings,
  options: MarshalSheetExportOptions,
  action: 'download' | 'print' = 'download',
  onProgress?: (label: string, pct: number) => void
): Promise<void> {
  const marshals = allWaypoints
    .filter((w) => w.category === 'marshal' && options.marshalIds.includes(w.id))
    .sort((a, b) => (a.marshalNumber ?? 9999) - (b.marshalNumber ?? 9999));

  if (marshals.length === 0) return;

  const isBw = options.colorMode === 'bw';
  const visibleCourses = allCourses.filter((c) => c.visible);
  const coursesForMaps = visibleCourses.length > 0 ? visibleCourses : allCourses;
  const allTrackPoints = coursesForMaps.flatMap((c) =>
    c.segments.flatMap((s) => (s.visible ? s.points : []))
  );

  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
    compress: true,
  });

  const pageW = 210;
  const pageH = 297;
  const margin = 11;
  const contentW = pageW - margin * 2; // 188 mm

  const overviewBox = computeFittedWorldBox(
    allTrackPoints.length > 0 ? allTrackPoints : marshals,
    56 / 40,
    420,
    0.15,
    14
  );

  for (let i = 0; i < marshals.length; i++) {
    const m = marshals[i];
    const postCode = `S${m.marshalNumber ?? i + 1}`;
    onProgress?.(
      `Génération de la fiche ${postCode} (${i + 1}/${marshals.length})…`,
      Math.round(((i + 0.3) / marshals.length) * 100)
    );

    if (i > 0) doc.addPage('a4', 'portrait');

    const gmapsUrl = `https://www.google.com/maps/search/?api=1&query=${m.lat.toFixed(
      6
    )},${m.lon.toFixed(6)}`;
    const qrDataUrl = await QRCode.toDataURL(gmapsUrl, {
      width: 240,
      margin: 1,
      color: { dark: '#0f172a', light: '#ffffff' },
    });

    // === 1. HEADER (18 mm) ===
    const headerY = margin;
    const headerH = 17;
    if (isBw) {
      doc.setFillColor(255, 255, 255);
      doc.setDrawColor(15, 23, 42);
      doc.setLineWidth(0.6);
      doc.roundedRect(margin, headerY, contentW, headerH, 2, 2, 'FD');
    } else {
      doc.setFillColor(15, 23, 42);
      doc.roundedRect(margin, headerY, contentW, headerH, 2, 2, 'F');
    }

    // Marshal badge pill inside header
    doc.setFillColor(isBw ? 255 : 250, isBw ? 255 : 204, isBw ? 255 : 21);
    doc.setDrawColor(isBw ? 15 : 255, isBw ? 23 : 255, isBw ? 42 : 255);
    doc.setLineWidth(0.5);
    doc.roundedRect(margin + 3, headerY + 3, 22, 11, 2, 2, 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12);
    doc.setTextColor(15, 23, 42);
    doc.text(postCode, margin + 14, headerY + 10.2, { align: 'center' });

    // Title & event name
    doc.setTextColor(isBw ? 15 : 255, isBw ? 23 : 255, isBw ? 42 : 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11.5);
    const titleClip = doc.splitTextToSize(m.name || `Poste signaleur ${postCode}`, 115)[0];
    doc.text(titleClip, margin + 28, headerY + 7.2);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(isBw ? 51 : 203, isBw ? 65 : 213, isBw ? 85 : 225);
    const subLine = [
      `FICHE SIGNALEUR`,
      eventName,
      settings.eventDate,
    ]
      .filter(Boolean)
      .join('  •  ');
    doc.text(subLine.slice(0, 75), margin + 28, headerY + 12.6);

    // Risk level badge on far right
    const isHigh = m.riskLevel === 'high';
    const riskTxt = isHigh ? 'RISQUE ÉLEVÉ' : 'VIGILANCE';
    doc.setFillColor(
      isBw ? 255 : isHigh ? 220 : 217,
      isBw ? 255 : isHigh ? 38 : 119,
      isBw ? 255 : isHigh ? 38 : 6
    );
    doc.setDrawColor(isBw ? 15 : 255, isBw ? 23 : 255, isBw ? 42 : 255);
    doc.setLineWidth(isBw ? 0.5 : 0.25);
    doc.roundedRect(margin + contentW - 34, headerY + 4.5, 31, 8, 1.5, 1.5, 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(isBw ? 15 : 255, isBw ? 23 : 255, isBw ? 42 : 255);
    doc.text(riskTxt, margin + contentW - 18.5, headerY + 9.6, { align: 'center' });

    // === 2. MAPS + GPS / QR CODE ROW (86 mm) ===
    const row2Y = headerY + headerH + 4;
    const row2H = 84;
    const zoomMapW = 128;
    const rightColX = margin + zoomMapW + 4;
    const rightColW = contentW - zoomMapW - 4; // 56 mm

    // Build zoomed WorldBox centered on marshal
    const maxNative = MAP_LAYERS[options.baseMapLayer].maxNativeZoom ?? 18;
    const zoomZ = Math.min(options.zoomLevel, maxNative);
    const centerPx = latLonToWorldPx(m.lat, m.lon, zoomZ);
    const spanPxW = 680;
    const spanPxH = Math.round(spanPxW * (row2H / zoomMapW));
    const zoomBox: WorldBox = {
      minX: centerPx.x - spanPxW / 2,
      maxX: centerPx.x + spanPxW / 2,
      minY: centerPx.y - spanPxH / 2,
      maxY: centerPx.y + spanPxH / 2,
      zoom: zoomZ,
    };

    const zoomCanvas = await renderMapSnapshotToCanvas({
      box: zoomBox,
      pixelWidth: 1120,
      pixelHeight: Math.round(1120 * (row2H / zoomMapW)),
      includeBaseMap: options.includeBaseMap,
      baseMapLayer: options.baseMapLayer,
      courses: coursesForMaps,
      waypoints: allWaypoints,
      includeSignageArrows: true,
      includeMarshals: true,
      includeOtherWaypoints: true,
      includeKmMarkers: true,
      monochrome: isBw,
      focusMarshalId: m.id,
    });

    doc.addImage(
      zoomCanvas.toDataURL('image/jpeg', 0.92),
      'JPEG',
      margin,
      row2Y,
      zoomMapW,
      row2H,
      undefined,
      'FAST'
    );
    doc.setDrawColor(15, 23, 42);
    doc.setLineWidth(0.45);
    doc.rect(margin, row2Y, zoomMapW, row2H, 'S');

    // Scale bar & North tag inside Zoom Map (bottom-left)
    const mPerPx = metersPerWorldPixel(m.lat, zoomZ);
    const mapMetersW = spanPxW * mPerPx;
    const barM = mapMetersW > 800 ? 200 : mapMetersW > 400 ? 100 : 50;
    const barMm = (barM / mapMetersW) * zoomMapW;
    doc.setFillColor(255, 255, 255);
    doc.setDrawColor(15, 23, 42);
    doc.setLineWidth(0.2);
    doc.rect(margin + 2.5, row2Y + row2H - 8.5, barMm + 12, 6.5, 'FD');
    doc.setFillColor(15, 23, 42);
    doc.rect(margin + 4, row2Y + row2H - 4.2, barMm, 1.3, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.5);
    doc.setTextColor(15, 23, 42);
    doc.text(`${barM} m`, margin + 4 + barMm / 2, row2Y + row2H - 5.2, {
      align: 'center',
    });
    doc.text('N ↑', margin + 6 + barMm, row2Y + row2H - 4.4);

    // Right column TOP: Overview Mini-Map with Marshal Position (40 mm)
    const miniH = 40;
    const miniCanvas = await renderMapSnapshotToCanvas({
      box: overviewBox,
      pixelWidth: 440,
      pixelHeight: Math.round(440 * (miniH / rightColW)),
      includeBaseMap: options.includeBaseMap,
      baseMapLayer: options.baseMapLayer,
      courses: coursesForMaps,
      waypoints: [],
      includeSignageArrows: false,
      includeMarshals: false,
      includeOtherWaypoints: false,
      includeKmMarkers: false,
      monochrome: isBw,
      highlightMarshalPoint: { lat: m.lat, lon: m.lon, label: postCode },
    });

    doc.addImage(
      miniCanvas.toDataURL('image/jpeg', 0.88),
      'JPEG',
      rightColX,
      row2Y,
      rightColW,
      miniH - 4.5,
      undefined,
      'FAST'
    );
    doc.setDrawColor(15, 23, 42);
    doc.setLineWidth(0.35);
    doc.rect(rightColX, row2Y, rightColW, miniH, 'S');
    doc.setFillColor(isBw ? 255 : 241, isBw ? 255 : 245, isBw ? 255 : 249);
    doc.rect(rightColX, row2Y + miniH - 4.5, rightColW, 4.5, 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.5);
    doc.setTextColor(15, 23, 42);
    doc.text(
      `Position globale (${postCode})`,
      rightColX + rightColW / 2,
      row2Y + miniH - 1.5,
      { align: 'center' }
    );

    // Right column BOTTOM: GPS + Clickable Google Maps + QR Code (41 mm)
    const gpsY = row2Y + miniH + 3;
    const gpsH = row2H - miniH - 3;
    doc.setFillColor(255, 255, 255);
    doc.setDrawColor(15, 23, 42);
    doc.setLineWidth(0.35);
    doc.roundedRect(rightColX, gpsY, rightColW, gpsH, 1.5, 1.5, 'FD');

    // QR Code centered on left/top of GPS box
    const qrSize = 23;
    doc.addImage(qrDataUrl, 'PNG', rightColX + rightColW - qrSize - 2, gpsY + 2, qrSize, qrSize);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.2);
    doc.setTextColor(15, 23, 42);
    doc.text('ACCÈS GPS', rightColX + 2.5, gpsY + 5.2);

    doc.setFont('courier', 'bold');
    doc.setFontSize(6.6);
    doc.text(`${m.lat.toFixed(5)}`, rightColX + 2.5, gpsY + 10.2);
    doc.text(`${m.lon.toFixed(5)}`, rightColX + 2.5, gpsY + 13.8);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(5.8);
    doc.setTextColor(71, 85, 105);
    doc.text(formatDms(m.lat, 'N', 'S'), rightColX + 2.5, gpsY + 18.2);
    doc.text(formatDms(m.lon, 'E', 'O'), rightColX + 2.5, gpsY + 21.4);
    if (m.ele !== undefined) {
      doc.text(`Alt. ${Math.round(m.ele)} m`, rightColX + 2.5, gpsY + 24.6);
    }

    // Clickable Google Maps link at bottom of GPS box
    doc.setDrawColor(226, 232, 240);
    doc.line(rightColX + 2, gpsY + 27.5, rightColX + rightColW - 2, gpsY + 27.5);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.8);
    doc.setTextColor(isBw ? 15 : 29, isBw ? 23 : 78, isBw ? 42 : 216);
    doc.textWithLink(
      'Ouvrir dans Google Maps ↗',
      rightColX + 2.5,
      gpsY + 32,
      { url: gmapsUrl }
    );
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(5.5);
    doc.setTextColor(71, 85, 105);
    doc.text(
      'Scanner le QR code pour lancer le GPS',
      rightColX + 2.5,
      gpsY + 36.2
    );

    // === 3. SCHÉMA DIRECTIONNEL DES COURSES (64 mm) ===
    const schY = row2Y + row2H + 4.5;
    const schH = 62;
    doc.setFillColor(isBw ? 255 : 248, isBw ? 255 : 250, isBw ? 255 : 252);
    doc.setDrawColor(isBw ? 15 : 203, isBw ? 23 : 213, isBw ? 42 : 225);
    doc.setLineWidth(0.4);
    doc.roundedRect(margin, schY, contentW, schH, 2, 2, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(15, 23, 42);
    doc.text(
      'SCHÉMA DE PASSAGE DES COURSES (ARRIVÉE → SORTIE)',
      margin + 3.5,
      schY + 5.5
    );
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.5);
    doc.setTextColor(71, 85, 105);
    doc.text(
      'Pointillés = arrivée coureurs   |   Flèche pleine = direction de sortie à indiquer',
      margin + contentW - 3.5,
      schY + 5.5,
      { align: 'right' }
    );

    const passes = analyzeCoursesAtMarshal(m, coursesForMaps);

    // Left: Vector Intersection Schematic
    const diagCx = margin + 32;
    const diagCy = schY + 34.5;
    drawIntersectionSchematic(doc, diagCx, diagCy, 20.5, passes, m.marshalNumber, isBw);

    // Right: Per-course directional table
    const tblX = margin + 64;
    const tblW = contentW - 67.5;
    let rowY = schY + 11;

    // Table header
    doc.setFillColor(isBw ? 255 : 226, isBw ? 255 : 232, isBw ? 255 : 240);
    doc.setDrawColor(15, 23, 42);
    doc.setLineWidth(0.25);
    doc.rect(tblX, rowY, tblW, 6, isBw ? 'S' : 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7);
    doc.setTextColor(15, 23, 42);
    doc.text('Course', tblX + 2.5, rowY + 4.1);
    doc.text('PK', tblX + 32, rowY + 4.1);
    doc.text('Arrive de', tblX + 47, rowY + 4.1);
    doc.text('Orientation / Sortie', tblX + 74, rowY + 4.1);
    rowY += 6;

    if (passes.length === 0) {
      doc.setFont('helvetica', 'italic');
      doc.setFontSize(7.5);
      doc.setTextColor(100, 116, 139);
      doc.text(
        'Aucune trace de course détectée à proximité immédiate de ce poste.',
        tblX + 2.5,
        rowY + 7
      );
    } else {
      passes.slice(0, 6).forEach((p, idx) => {
        const lineH = 7.4;
        if (idx % 2 === 1 && !isBw) {
          doc.setFillColor(241, 245, 249);
          doc.rect(tblX, rowY, tblW, lineH, 'F');
        }
        doc.setDrawColor(226, 232, 240);
        doc.setLineWidth(0.2);
        doc.line(tblX, rowY + lineH, tblX + tblW, rowY + lineH);

        // Color swatch or B&W line pattern sample
        const rgb: [number, number, number] = isBw
          ? [15, 23, 42]
          : hexToRgb(p.course.color);
        doc.setDrawColor(rgb[0], rgb[1], rgb[2]);
        doc.setLineWidth(1.1);
        if (isBw && passes.length > 1) {
          const dash = BW_DASH_PATTERNS[p.courseIndex % BW_DASH_PATTERNS.length].map(
            (v) => v * 0.22
          );
          doc.setLineDashPattern(dash, 0);
        }
        doc.line(tblX + 2, rowY + 3.8, tblX + 8.5, rowY + 3.8);
        doc.setLineDashPattern([], 0);

        doc.setFont('helvetica', 'bold');
        doc.setFontSize(7.5);
        doc.setTextColor(15, 23, 42);
        doc.text(p.course.name.slice(0, 13), tblX + 10.5, rowY + 4.8);

        doc.setFont('courier', 'bold');
        doc.setFontSize(7.2);
        doc.text(`${(p.pkMeters / 1000).toFixed(1)} km`, tblX + 32, rowY + 4.8);

        doc.setFont('helvetica', 'normal');
        doc.setFontSize(7.2);
        doc.text(p.fromCardinal, tblX + 47, rowY + 4.8);

        doc.setFont('helvetica', 'bold');
        doc.text(`${p.instruction} (${p.toCardinal})`, tblX + 74, rowY + 4.8);

        rowY += lineH;
      });
    }

    // === 4. OPERATIONAL INFO BLOCKS (88 mm) ===
    const infoY = schY + schH + 4.5;
    const drawInfoCard = (
      x: number,
      y: number,
      w: number,
      h: number,
      title: string,
      body: string,
      accentRgb: [number, number, number]
    ) => {
      doc.setFillColor(255, 255, 255);
      doc.setDrawColor(isBw ? 15 : 203, isBw ? 23 : 213, isBw ? 42 : 225);
      doc.setLineWidth(0.35);
      doc.roundedRect(x, y, w, h, 1.5, 1.5, 'FD');

      // Left accent bar
      doc.setFillColor(
        isBw ? 15 : accentRgb[0],
        isBw ? 23 : accentRgb[1],
        isBw ? 42 : accentRgb[2]
      );
      doc.rect(x, y, 2, h, 'F');

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.8);
      doc.setTextColor(15, 23, 42);
      doc.text(title.toUpperCase(), x + 4.5, y + 5.2);

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.2);
      doc.setTextColor(30, 41, 59);
      const wrapped = doc.splitTextToSize(
        body.trim() || '—',
        w - 7.5
      );
      const maxLines = Math.max(1, Math.floor((h - 8) / 4));
      doc.text(wrapped.slice(0, maxLines), x + 4.5, y + 10);
    };

    // Card A: Consignes au poste / infos complémentaires (full width, 28 mm)
    drawInfoCard(
      margin,
      infoY,
      contentW,
      27,
      'Consignes au poste & informations complémentaires',
      m.desc || 'Aucune consigne particulière saisie.',
      [15, 118, 110]
    );

    // Card B & C: Horaires (left) + Stationnement (right) (24 mm)
    const halfW = (contentW - 4) / 2;
    drawInfoCard(
      margin,
      infoY + 30.5,
      halfW,
      24,
      'Horaires de présence / passage',
      m.schedule || 'À confirmer par le PC Course',
      [217, 119, 6]
    );
    drawInfoCard(
      margin + halfW + 4,
      infoY + 30.5,
      halfW,
      24,
      'Stationnement & accès véhicule',
      m.parking || 'Stationnement hors chaussée, laisser libre l’accès secours.',
      [37, 99, 235]
    );

    // Card D: Consignes de débalisage (full width, 25 mm)
    drawInfoCard(
      margin,
      infoY + 58,
      contentW,
      25,
      'Consignes de débalisage (fin de course)',
      m.debalisage?.trim() ||
        settings.defaultDebalisageNote ||
        'Retirer le balisage du secteur après passage du serre-file.',
      [22, 163, 74]
    );

    // === 5. FOOTER (PC COURSE / EMERGENCY CONTACTS) ===
    const footY = pageH - margin - 6.5;
    doc.setDrawColor(15, 23, 42);
    doc.setLineWidth(0.35);
    doc.line(margin, footY, margin + contentW, footY);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(15, 23, 42);
    const contactLine = [
      settings.organizerName,
      settings.pcCoursePhone ? `PC Course : ${settings.pcCoursePhone}` : '',
      settings.emergencyPhone ? `Secours : ${settings.emergencyPhone}` : '',
    ]
      .filter(Boolean)
      .join('   •   ');
    doc.text(contactLine, margin, footY + 4.8);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(71, 85, 105);
    doc.text(
      `Fiche ${postCode} (${i + 1}/${marshals.length})`,
      margin + contentW,
      footY + 4.8,
      { align: 'right' }
    );

    onProgress?.(
      `Fiche ${postCode} prête (${i + 1}/${marshals.length})`,
      Math.round(((i + 1) / marshals.length) * 100)
    );
  }

  const safeEvent = (eventName || 'course')
    .toLowerCase()
    .replace(/[^a-z0-9àâéèêëîïôùûç_-]+/gi, '_')
    .replace(/^_+|_+$/g, '');
  const tag =
    marshals.length === 1
      ? `poste_S${marshals[0].marshalNumber ?? 1}`
      : `fiches_signaleurs_${marshals.length}postes`;
  const modeSuffix = isBw ? '_NB' : '';

  if (action === 'print') {
    doc.autoPrint();
    const url = doc.output('bloburl');
    window.open(url, '_blank');
  } else {
    doc.save(`${safeEvent || 'course'}_${tag}${modeSuffix}.pdf`);
  }
}
