import { jsPDF } from 'jspdf';
import {
  CourseLayer,
  MapPdfExportOptions,
  PaperFormat,
  RaceWaypoint,
} from '../types/gpx';
import { buildMergedTrack, formatDistance } from './geometry';
import {
  BW_DASH_PATTERNS,
  computeFittedWorldBox,
  metersPerWorldPixel,
  renderMapSnapshotToCanvas,
  WorldBox,
  worldPxToLatLon,
} from './mapCanvasRenderer';
import { MAP_LAYERS } from './waypointMeta';

export const PAPER_MM: Record<PaperFormat, [number, number]> = {
  a4: [210, 297],
  a3: [297, 420],
  a2: [420, 594],
  a1: [594, 841],
  a0: [841, 1189],
};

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

function niceScaleBarMeters(targetMeters: number): number {
  const candidates = [
    25, 50, 100, 200, 250, 500, 1000, 2000, 2500, 5000, 10000, 20000, 50000,
  ];
  for (const c of candidates) {
    if (c >= targetMeters * 0.7) return c;
  }
  return 50000;
}

function colRowLabel(row: number, col: number): string {
  const rowChar = String.fromCharCode(65 + row); // A, B, C...
  return `${rowChar}${col + 1}`;
}

/**
 * Generates a high-resolution PDF (A4 to A0, single page OR assemblable N×M multi-page mosaic)
 * with crop marks, overlap margins, scale bar, north arrow, legend, and a top-right overview
 * mini-map featuring a red frame around the exact zoomed page area!
 */
export async function exportMapToPdf(
  allCourses: CourseLayer[],
  waypoints: RaceWaypoint[],
  options: MapPdfExportOptions,
  action: 'download' | 'print' = 'download',
  onProgress?: (label: string, pct: number) => void
): Promise<void> {
  const selectedCourses = allCourses.filter((c) =>
    options.selectedCourseIds.includes(c.id)
  );
  const allPoints = selectedCourses.flatMap((c) =>
    c.segments.flatMap((s) => (s.visible ? s.points : []))
  );

  const [rawW, rawH] = PAPER_MM[options.format];
  const pageW = options.orientation === 'landscape' ? rawH : rawW;
  const pageH = options.orientation === 'landscape' ? rawW : rawH;

  // Scale typography gracefully for larger paper formats (A3..A0)
  const sizeScale = Math.max(1, Math.min(2.2, pageW / 297));
  const margin = 10 * sizeScale;
  const headerH = 14 * sizeScale;
  const footerH = 13 * sizeScale;

  const mapX = margin;
  const mapY = margin + headerH;
  const mapW = pageW - margin * 2;
  const mapH = pageH - margin * 2 - headerH - footerH;

  const cols = Math.max(1, Math.min(6, options.gridCols));
  const rows = Math.max(1, Math.min(6, options.gridRows));
  const isMosaic = cols > 1 || rows > 1;
  const overlapMm = isMosaic ? Math.max(0, Math.min(25, options.overlapMm)) : 0;

  // Virtual assembled mosaic physical dimensions (in mm)
  const stepW = Math.max(20, mapW - overlapMm);
  const stepH = Math.max(20, mapH - overlapMm);
  const totalVirtualW = mapW + (cols - 1) * stepW;
  const totalVirtualH = mapH + (rows - 1) * stepH;
  const virtualAspect = totalVirtualW / totalVirtualH;

  // Pick a crisp raster pixel size per page (capped sensibly so A0 doesn't blow browser Canvas memory)
  const MAX_CANVAS_DIM = 2200;
  const targetPagePxW = Math.min(
    MAX_CANVAS_DIM,
    Math.round(mapW * (isMosaic ? 5.2 : 6.0))
  );
  const targetPagePxH = Math.round(targetPagePxW * (mapH / mapW));

  const maxNative = MAP_LAYERS[options.baseMapLayer].maxNativeZoom ?? 18;
  const virtualTotalPxW = targetPagePxW * (totalVirtualW / mapW);
  const fullMosaicBox = computeFittedWorldBox(
    allPoints.length > 0 ? allPoints : waypoints,
    virtualAspect,
    Math.min(virtualTotalPxW, 8500),
    0.07,
    Math.min(18, maxNative)
  );

  // Overview box for the top-right mini-map
  const miniMapW = Math.min(mapW * 0.24, 62 * sizeScale);
  const miniMapH = miniMapW * 0.72;
  const overviewBox = computeFittedWorldBox(
    allPoints.length > 0 ? allPoints : waypoints,
    miniMapW / miniMapH,
    460,
    0.14,
    15
  );

  const doc = new jsPDF({
    orientation: options.orientation,
    unit: 'mm',
    format: [pageW, pageH],
    compress: true,
  });

  const totalPages = cols * rows;
  let pageNum = 0;

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      pageNum++;
      const gridCode = colRowLabel(r, c);
      onProgress?.(
        `Rendu de la feuille ${gridCode} (${pageNum}/${totalPages})…`,
        Math.round(((pageNum - 0.7) / totalPages) * 100)
      );

      if (pageNum > 1) {
        doc.addPage([pageW, pageH], options.orientation);
      }

      // Compute exact geographic WorldBox for this tile (r, c)
      const mmLeft = c * stepW;
      const mmTop = r * stepH;
      const fracLeft = mmLeft / totalVirtualW;
      const fracRight = (mmLeft + mapW) / totalVirtualW;
      const fracTop = mmTop / totalVirtualH;
      const fracBottom = (mmTop + mapH) / totalVirtualH;

      const worldSpanX = fullMosaicBox.maxX - fullMosaicBox.minX;
      const worldSpanY = fullMosaicBox.maxY - fullMosaicBox.minY;

      const tileBox: WorldBox = {
        minX: fullMosaicBox.minX + fracLeft * worldSpanX,
        maxX: fullMosaicBox.minX + fracRight * worldSpanX,
        minY: fullMosaicBox.minY + fracTop * worldSpanY,
        maxY: fullMosaicBox.minY + fracBottom * worldSpanY,
        zoom: fullMosaicBox.zoom,
      };

      const tlLatLon = worldPxToLatLon(tileBox.minX, tileBox.minY, tileBox.zoom);
      const brLatLon = worldPxToLatLon(tileBox.maxX, tileBox.maxY, tileBox.zoom);

      // 1. Render main map canvas for this page
      const pageCanvas = await renderMapSnapshotToCanvas({
        box: tileBox,
        pixelWidth: targetPagePxW,
        pixelHeight: targetPagePxH,
        includeBaseMap: options.includeBaseMap,
        baseMapLayer: options.baseMapLayer,
        courses: selectedCourses,
        waypoints,
        includeSignageArrows: options.includeSignageArrows,
        includeMarshals: options.includeMarshals,
        includeOtherWaypoints: options.includeOtherWaypoints,
        includeKmMarkers: options.includeKmMarkers,
        monochrome: options.monochrome,
      });

      // === HEADER ===
      doc.setFillColor(options.monochrome ? 255 : 15, options.monochrome ? 255 : 23, options.monochrome ? 255 : 42);
      doc.rect(mapX, margin, mapW, headerH - 1.5 * sizeScale, options.monochrome ? 'S' : 'F');
      if (options.monochrome) {
        doc.setDrawColor(15, 23, 42);
        doc.setLineWidth(0.5);
        doc.rect(mapX, margin, mapW, headerH - 1.5 * sizeScale, 'S');
      }

      doc.setTextColor(options.monochrome ? 15 : 255, options.monochrome ? 23 : 255, options.monochrome ? 42 : 255);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(12 * sizeScale);
      doc.text(
        options.title || 'Plan de course',
        mapX + 3.5 * sizeScale,
        margin + 6 * sizeScale
      );

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8 * sizeScale);
      const subText = [
        options.subtitle,
        options.includeBaseMap ? MAP_LAYERS[options.baseMapLayer].name : 'Fond blanc',
        `Format ${options.format.toUpperCase()}`,
      ]
        .filter(Boolean)
        .join('  •  ');
      doc.text(subText, mapX + 3.5 * sizeScale, margin + 10.5 * sizeScale);

      // Grid ref badge on right of header
      if (isMosaic) {
        const badgeText = `GRILLE ${gridCode}  —  Page ${pageNum}/${totalPages}`;
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(9 * sizeScale);
        doc.text(
          badgeText,
          mapX + mapW - 3.5 * sizeScale,
          margin + 8 * sizeScale,
          { align: 'right' }
        );
      } else {
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(8 * sizeScale);
        doc.text(
          new Date().toLocaleDateString('fr-FR'),
          mapX + mapW - 3.5 * sizeScale,
          margin + 8 * sizeScale,
          { align: 'right' }
        );
      }

      // === MAIN MAP IMAGE ===
      const imgData = pageCanvas.toDataURL('image/jpeg', 0.92);
      doc.addImage(imgData, 'JPEG', mapX, mapY, mapW, mapH, undefined, 'FAST');

      // Map outer border
      doc.setDrawColor(15, 23, 42);
      doc.setLineWidth(0.4 * sizeScale);
      doc.rect(mapX, mapY, mapW, mapH, 'S');

      // === OVERLAP GUIDES & CROP MARKS FOR MULTI-PAGE ASSEMBLY ===
      if (isMosaic && options.showCropMarks) {
        doc.setDrawColor(100, 116, 139);
        doc.setLineWidth(0.25);
        const tick = 4 * sizeScale;

        // Corner crop marks outside map frame
        const corners = [
          [mapX, mapY, -1, -1],
          [mapX + mapW, mapY, 1, -1],
          [mapX, mapY + mapH, -1, 1],
          [mapX + mapW, mapY + mapH, 1, 1],
        ];
        for (const [cx, cy, dx, dy] of corners) {
          doc.line(cx + dx * 1, cy, cx + dx * tick, cy);
          doc.line(cx, cy + dy * 1, cx, cy + dy * tick);
        }

        // Dashed overlap line on edges shared with adjacent pages
        if (overlapMm > 0) {
          doc.setLineDashPattern([2, 2], 0);
          doc.setDrawColor(options.monochrome ? 30 : 220, options.monochrome ? 30 : 38, options.monochrome ? 30 : 38);
          if (c < cols - 1) {
            const xCut = mapX + mapW - overlapMm / 2;
            doc.line(xCut, mapY, xCut, mapY + mapH);
          }
          if (c > 0) {
            const xCut = mapX + overlapMm / 2;
            doc.line(xCut, mapY, xCut, mapY + mapH);
          }
          if (r < rows - 1) {
            const yCut = mapY + mapH - overlapMm / 2;
            doc.line(mapX, yCut, mapX + mapW, yCut);
          }
          if (r > 0) {
            const yCut = mapY + overlapMm / 2;
            doc.line(mapX, yCut, mapX + mapW, yCut);
          }
          doc.setLineDashPattern([], 0);
        }

        // Edge neighbor indicators (e.g. "← A1", "A3 →", "↑ A2", "↓ C2")
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(7.5 * sizeScale);
        doc.setTextColor(71, 85, 105);
        if (c > 0) {
          doc.text(`← ${colRowLabel(r, c - 1)}`, mapX + 2, mapY + mapH / 2);
        }
        if (c < cols - 1) {
          doc.text(`${colRowLabel(r, c + 1)} →`, mapX + mapW - 2, mapY + mapH / 2, {
            align: 'right',
          });
        }
        if (r > 0) {
          doc.text(`↑ ${colRowLabel(r - 1, c)}`, mapX + mapW / 2, mapY + 3.5 * sizeScale, {
            align: 'center',
          });
        }
        if (r < rows - 1) {
          doc.text(
            `↓ ${colRowLabel(r + 1, c)}`,
            mapX + mapW / 2,
            mapY + mapH - 2 * sizeScale,
            { align: 'center' }
          );
        }
      }

      // === TOP-RIGHT MINI-MAP WITH ZOOM FRAME ===
      if (options.showMiniMap) {
        const insetPad = 3.5 * sizeScale;
        const mmX = mapX + mapW - miniMapW - insetPad;
        const mmY = mapY + insetPad;

        const miniCanvas = await renderMapSnapshotToCanvas({
          box: overviewBox,
          pixelWidth: 460,
          pixelHeight: Math.round(460 * (miniMapH / miniMapW)),
          includeBaseMap: options.includeBaseMap,
          baseMapLayer: options.baseMapLayer,
          courses: selectedCourses,
          waypoints: [],
          includeSignageArrows: false,
          includeMarshals: false,
          includeOtherWaypoints: false,
          includeKmMarkers: false,
          monochrome: options.monochrome,
          highlightZoomBoxLatLon: {
            minLat: brLatLon.lat,
            maxLat: tlLatLon.lat,
            minLon: tlLatLon.lon,
            maxLon: brLatLon.lon,
          },
        });

        // White backing card + shadow-like border
        doc.setFillColor(255, 255, 255);
        doc.setDrawColor(15, 23, 42);
        doc.setLineWidth(0.45 * sizeScale);
        doc.rect(
          mmX - 1.2 * sizeScale,
          mmY - 1.2 * sizeScale,
          miniMapW + 2.4 * sizeScale,
          miniMapH + 6.5 * sizeScale,
          'FD'
        );

        doc.addImage(
          miniCanvas.toDataURL('image/jpeg', 0.88),
          'JPEG',
          mmX,
          mmY,
          miniMapW,
          miniMapH,
          undefined,
          'FAST'
        );

        doc.setDrawColor(148, 163, 184);
        doc.setLineWidth(0.2);
        doc.rect(mmX, mmY, miniMapW, miniMapH, 'S');

        doc.setFont('helvetica', 'bold');
        doc.setFontSize(6.8 * sizeScale);
        doc.setTextColor(15, 23, 42);
        doc.text(
          isMosaic
            ? `Vue d'ensemble — Zone ${gridCode} (${pageNum}/${totalPages})`
            : `Vue d'ensemble — Zone affichée`,
          mmX + miniMapW / 2,
          mmY + miniMapH + 3.6 * sizeScale,
          { align: 'center' }
        );
      }

      // === SCALE BAR + NORTH ARROW (bottom-left inside map) ===
      const midLat = (tlLatLon.lat + brLatLon.lat) / 2;
      const mPerWorldPx = metersPerWorldPixel(midLat, tileBox.zoom);
      const metersAcrossMap = (tileBox.maxX - tileBox.minX) * mPerWorldPx;
      const metersPerMm = metersAcrossMap / mapW;
      const barMeters = niceScaleBarMeters(metersPerMm * 32 * sizeScale);
      const barWidthMm = barMeters / metersPerMm;

      const sbX = mapX + 4 * sizeScale;
      const sbY = mapY + mapH - 9 * sizeScale;
      doc.setFillColor(255, 255, 255);
      doc.setDrawColor(15, 23, 42);
      doc.setLineWidth(0.25);
      doc.rect(sbX - 2, sbY - 4 * sizeScale, barWidthMm + 16 * sizeScale, 8.5 * sizeScale, 'FD');

      // Alternating black/white scale bar
      doc.setFillColor(15, 23, 42);
      doc.rect(sbX, sbY, barWidthMm / 2, 1.8 * sizeScale, 'F');
      doc.setFillColor(255, 255, 255);
      doc.rect(sbX + barWidthMm / 2, sbY, barWidthMm / 2, 1.8 * sizeScale, 'FD');
      doc.rect(sbX, sbY, barWidthMm, 1.8 * sizeScale, 'S');

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(6.5 * sizeScale);
      doc.setTextColor(15, 23, 42);
      const scaleLabel =
        barMeters >= 1000 ? `${barMeters / 1000} km` : `${barMeters} m`;
      doc.text('0', sbX, sbY - 0.8 * sizeScale);
      doc.text(scaleLabel, sbX + barWidthMm, sbY - 0.8 * sizeScale, {
        align: 'right',
      });

      // North arrow next to scale bar
      const nx = sbX + barWidthMm + 7.5 * sizeScale;
      const ny = sbY + 0.5 * sizeScale;
      doc.setFontSize(7.5 * sizeScale);
      doc.text('N', nx, ny - 2.2 * sizeScale, { align: 'center' });
      doc.setLineWidth(0.5 * sizeScale);
      doc.line(nx, ny + 2.5 * sizeScale, nx, ny - 1.5 * sizeScale);

      // === FOOTER LEGEND ===
      const footY = mapY + mapH + 4.5 * sizeScale;
      let cursorX = mapX;

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.5 * sizeScale);
      doc.setTextColor(15, 23, 42);
      doc.text('Légende :', cursorX, footY);
      cursorX += 16 * sizeScale;

      selectedCourses.forEach((course, idx) => {
        const built = buildMergedTrack(course.segments);
        const rgb = options.monochrome ? ([15, 23, 42] as [number, number, number]) : hexToRgb(course.color);
        doc.setDrawColor(rgb[0], rgb[1], rgb[2]);
        doc.setLineWidth(1.2 * sizeScale);
        if (options.monochrome && selectedCourses.length > 1) {
          const dash = BW_DASH_PATTERNS[idx % BW_DASH_PATTERNS.length].map((v) => v * 0.25);
          doc.setLineDashPattern(dash, 0);
        }
        doc.line(cursorX, footY - 1 * sizeScale, cursorX + 7 * sizeScale, footY - 1 * sizeScale);
        doc.setLineDashPattern([], 0);

        doc.setFont('helvetica', 'normal');
        doc.setFontSize(7.2 * sizeScale);
        const cLabel = `${course.name} (${formatDistance(built.stats.distanceMeters)}${
          built.stats.hasElevation ? `, +${built.stats.elevationGain}m` : ''
        })`;
        doc.text(cLabel, cursorX + 8.5 * sizeScale, footY);
        cursorX += (doc.getTextWidth(cLabel) + 14 * sizeScale);
      });

      // Attribution right-aligned
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(6.5 * sizeScale);
      doc.setTextColor(100, 116, 139);
      doc.text(
        'TraceCourse Studio v02 • Cartes libres (IGN / OSM)',
        mapX + mapW,
        footY + 4 * sizeScale,
        { align: 'right' }
      );
      if (isMosaic && overlapMm > 0) {
        doc.text(
          `Assemblage : chevauchement ${overlapMm} mm — découper/aligner sur les repères pointillés.`,
          mapX,
          footY + 4 * sizeScale
        );
      }

      onProgress?.(
        `Feuille ${gridCode} terminée (${pageNum}/${totalPages})`,
        Math.round((pageNum / totalPages) * 100)
      );
    }
  }

  const safeTitle = (options.title || 'carte_course')
    .toLowerCase()
    .replace(/[^a-z0-9àâéèêëîïôùûç_-]+/gi, '_')
    .replace(/^_+|_+$/g, '');
  const suffix = isMosaic ? `_${options.format}_${cols}x${rows}` : `_${options.format}`;

  if (action === 'print') {
    doc.autoPrint();
    const url = doc.output('bloburl');
    window.open(url, '_blank');
  } else {
    doc.save(`${safeTitle || 'carte'}${suffix}.pdf`);
  }
}
