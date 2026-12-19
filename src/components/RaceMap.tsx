import React, { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import {
  CourseLayer,
  EditorMode,
  JunctionInfo,
  LoopSplicePreview,
  MapContextMenuState,
  MapLayerId,
  MergedPoint,
  OverlapAnalysisResult,
  RaceWaypoint,
  TrackSegment,
  TrimPreview,
  WaypointCategory,
} from '../types/gpx';
import {
  buildMergedTrack,
  computeKmMarkers,
  distanceMeters,
  formatDistance,
  formatPk,
} from '../utils/geometry';
import {
  createWaypointIconHtml,
  MAP_LAYERS,
  WAYPOINT_META,
} from '../utils/waypointMeta';

interface RaceMapProps {
  courses: CourseLayer[];
  activeCourseId: string;
  segments: TrackSegment[];
  mergedPoints: MergedPoint[];
  junctions: JunctionInfo[];
  waypoints: RaceWaypoint[];
  overlapAnalysis: OverlapAnalysisResult;
  highlightOverlaps: boolean;
  activeLayer: MapLayerId;
  editorMode: EditorMode;
  selectedSegmentId: string | null;
  selectedWaypointId: string | null;
  activeWaypointCategory: WaypointCategory;
  snapWaypointsToTrack: boolean;
  unifiedColorView: boolean;
  showKmMarkers: boolean;
  kmInterval: number;
  showDirectionArrows: boolean;
  showJunctions: boolean;
  showSignage: boolean;
  showLogistics: boolean;
  trimPreview: TrimPreview | null;
  loopSplicePreview: LoopSplicePreview | null;
  hoveredProfilePoint: MergedPoint | null;
  fitBoundsToken: number;
  focusTarget: { lat: number; lon: number; zoom?: number; token: number } | null;

  onSelectCourse: (id: string) => void;
  onSelectSegment: (id: string | null) => void;
  onSelectWaypoint: (id: string | null) => void;
  onMoveTrackPoint: (segmentId: string, pointIndex: number, lat: number, lon: number) => void;
  onInsertTrackPoint: (segmentId: string, afterIndex: number, lat: number, lon: number) => void;
  onDeleteTrackPoint: (segmentId: string, pointIndex: number) => void;
  onSplitSegmentAt: (segmentId: string, pointIndex: number) => void;
  onTrimSegmentBefore: (segmentId: string, pointIndex: number) => void;
  onTrimSegmentAfter: (segmentId: string, pointIndex: number) => void;
  onAppendPoint: (lat: number, lon: number) => void;
  onPlaceWaypoint: (lat: number, lon: number) => void;
  onMoveWaypoint: (id: string, lat: number, lon: number) => void;
  onOpenContextMenu: (menu: MapContextMenuState | null) => void;
  onOpenLoopSpliceFromJunction: (baseId: string, loopId: string) => void;
}

function computeBearingDeg(a: { lat: number; lon: number }, b: { lat: number; lon: number }): number {
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLon = toRad(b.lon - a.lon);
  const lat1 = toRad(a.lat);
  const lat2 = toRad(b.lat);
  const y = Math.sin(dLon) * Math.cos(lat2);
  const x = Math.cos(lat1) * Math.sin(lat2) - Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLon);
  return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
}

export const RaceMap: React.FC<RaceMapProps> = ({
  courses,
  activeCourseId,
  segments,
  mergedPoints,
  junctions,
  waypoints,
  overlapAnalysis,
  highlightOverlaps,
  activeLayer,
  editorMode,
  selectedSegmentId,
  selectedWaypointId,
  activeWaypointCategory,
  snapWaypointsToTrack,
  unifiedColorView,
  showKmMarkers,
  kmInterval,
  showDirectionArrows,
  showJunctions,
  showSignage,
  showLogistics,
  trimPreview,
  loopSplicePreview,
  hoveredProfilePoint,
  fitBoundsToken,
  focusTarget,
  onSelectCourse,
  onSelectSegment,
  onSelectWaypoint,
  onMoveTrackPoint,
  onInsertTrackPoint,
  onDeleteTrackPoint,
  onSplitSegmentAt,
  onTrimSegmentBefore,
  onTrimSegmentAfter,
  onAppendPoint,
  onPlaceWaypoint,
  onMoveWaypoint,
  onOpenContextMenu,
  onOpenLoopSpliceFromJunction,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const tileLayerRef = useRef<L.TileLayer | null>(null);

  // Layer groups for clean updates
  const overlapsGroupRef = useRef<L.LayerGroup | null>(null);
  const otherCoursesGroupRef = useRef<L.LayerGroup | null>(null);
  const tracksGroupRef = useRef<L.LayerGroup | null>(null);
  const arrowsGroupRef = useRef<L.LayerGroup | null>(null);
  const junctionsGroupRef = useRef<L.LayerGroup | null>(null);
  const loopPreviewGroupRef = useRef<L.LayerGroup | null>(null);
  const kmGroupRef = useRef<L.LayerGroup | null>(null);
  const editGroupRef = useRef<L.LayerGroup | null>(null);
  const waypointsGroupRef = useRef<L.LayerGroup | null>(null);
  const hoverMarkerRef = useRef<L.CircleMarker | null>(null);
  const drawPreviewLineRef = useRef<L.Polyline | null>(null);

  const [viewportTick, setViewportTick] = useState(0);
  const [editSamplingNotice, setEditSamplingNotice] = useState<string | null>(null);

  // Latest callbacks refs for stable event handlers
  const callbacksRef = useRef({
    editorMode,
    selectedSegmentId,
    segments,
    mergedPoints,
    onSelectCourse,
    onSelectSegment,
    onSelectWaypoint,
    onMoveTrackPoint,
    onInsertTrackPoint,
    onDeleteTrackPoint,
    onSplitSegmentAt,
    onTrimSegmentBefore,
    onTrimSegmentAfter,
    onAppendPoint,
    onPlaceWaypoint,
    onMoveWaypoint,
    onOpenContextMenu,
    onOpenLoopSpliceFromJunction,
  });

  useEffect(() => {
    callbacksRef.current = {
      editorMode,
      selectedSegmentId,
      segments,
      mergedPoints,
      onSelectCourse,
      onSelectSegment,
      onSelectWaypoint,
      onMoveTrackPoint,
      onInsertTrackPoint,
      onDeleteTrackPoint,
      onSplitSegmentAt,
      onTrimSegmentBefore,
      onTrimSegmentAfter,
      onAppendPoint,
      onPlaceWaypoint,
      onMoveWaypoint,
      onOpenContextMenu,
      onOpenLoopSpliceFromJunction,
    };
  });

  // 1. Initialize Leaflet map once
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      center: [45.894, 6.156],
      zoom: 13,
      zoomControl: false,
      preferCanvas: true,
    });

    L.control.zoom({ position: 'topright' }).addTo(map);
    L.control.scale({ imperial: false, position: 'bottomright' }).addTo(map);

    overlapsGroupRef.current = L.layerGroup().addTo(map);
    otherCoursesGroupRef.current = L.layerGroup().addTo(map);
    tracksGroupRef.current = L.layerGroup().addTo(map);
    junctionsGroupRef.current = L.layerGroup().addTo(map);
    loopPreviewGroupRef.current = L.layerGroup().addTo(map);
    arrowsGroupRef.current = L.layerGroup().addTo(map);
    kmGroupRef.current = L.layerGroup().addTo(map);
    waypointsGroupRef.current = L.layerGroup().addTo(map);
    editGroupRef.current = L.layerGroup().addTo(map);

    const onViewChange = () => setViewportTick((t) => t + 1);
    map.on('moveend zoomend', onViewChange);
    map.on('movestart zoomstart', () => {
      callbacksRef.current.onOpenContextMenu(null);
    });

    map.on('click', (e: L.LeafletMouseEvent) => {
      const cb = callbacksRef.current;
      cb.onOpenContextMenu(null);
      if (cb.editorMode === 'draw_points') {
        cb.onAppendPoint(e.latlng.lat, e.latlng.lng);
      } else if (cb.editorMode === 'place_waypoint') {
        cb.onPlaceWaypoint(e.latlng.lat, e.latlng.lng);
      }
    });

    map.on('contextmenu', (e: L.LeafletMouseEvent) => {
      L.DomEvent.preventDefault(e.originalEvent);
      callbacksRef.current.onOpenContextMenu({
        kind: 'map',
        x: e.originalEvent.clientX,
        y: e.originalEvent.clientY,
        lat: e.latlng.lat,
        lon: e.latlng.lng,
      });
    });

    map.on('mousemove', (e: L.LeafletMouseEvent) => {
      const cb = callbacksRef.current;
      if (cb.editorMode === 'draw_points') {
        const targetSeg =
          cb.segments.find((s) => s.id === cb.selectedSegmentId && s.visible) ||
          cb.segments.filter((s) => s.visible).slice(-1)[0];
        if (targetSeg && targetSeg.points.length > 0) {
          const last = targetSeg.points[targetSeg.points.length - 1];
          const latlngs: L.LatLngExpression[] = [
            [last.lat, last.lon],
            [e.latlng.lat, e.latlng.lng],
          ];
          if (!drawPreviewLineRef.current) {
            drawPreviewLineRef.current = L.polyline(latlngs, {
              color: '#0f766e',
              weight: 2.5,
              dashArray: '6, 6',
              opacity: 0.8,
              interactive: false,
            }).addTo(map);
          } else {
            drawPreviewLineRef.current.setLatLngs(latlngs);
          }
          return;
        }
      }
      if (drawPreviewLineRef.current) {
        drawPreviewLineRef.current.remove();
        drawPreviewLineRef.current = null;
      }
    });

    mapRef.current = map;

    const resizeObserver = new ResizeObserver(() => {
      map.invalidateSize();
    });
    resizeObserver.observe(containerRef.current);

    return () => {
      resizeObserver.disconnect();
      map.remove();
      mapRef.current = null;
    };
  }, []);

  // Clear draw rubberband when leaving draw_points mode
  useEffect(() => {
    if (editorMode !== 'draw_points' && drawPreviewLineRef.current) {
      drawPreviewLineRef.current.remove();
      drawPreviewLineRef.current = null;
    }
  }, [editorMode]);

  // 2. Switch base map layer
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (tileLayerRef.current) {
      tileLayerRef.current.remove();
    }
    const cfg = MAP_LAYERS[activeLayer];
    const layer = L.tileLayer(cfg.url, {
      attribution: cfg.attribution,
      maxZoom: cfg.maxZoom,
      maxNativeZoom: cfg.maxNativeZoom,
    });
    layer.addTo(map);
    layer.bringToBack();
    tileLayerRef.current = layer;
  }, [activeLayer]);

  // 2b. Render other visible courses (multi-course superposition layers)
  useEffect(() => {
    const group = otherCoursesGroupRef.current;
    if (!group) return;
    group.clearLayers();

    const otherCourses = courses.filter(
      (c) => c.visible && c.id !== activeCourseId
    );

    otherCourses.forEach((course, idx) => {
      const visibleSegs = course.segments.filter((s) => s.visible && s.points.length > 1);
      const weight = 4.5 + (otherCourses.length - 1 - idx) * 1.4;
      for (const seg of visibleSegs) {
        const latlngs = seg.points.map((p) => [p.lat, p.lon] as [number, number]);
        L.polyline(latlngs, {
          color: '#ffffff',
          weight: weight + 3,
          opacity: 0.72,
          lineJoin: 'round',
          lineCap: 'round',
          interactive: false,
        }).addTo(group);

        const bgLine = L.polyline(latlngs, {
          color: course.color,
          weight,
          opacity: 0.84,
          lineJoin: 'round',
          lineCap: 'round',
        });

        bgLine.bindTooltip(
          `<div class="text-xs font-bold text-slate-900 flex items-center gap-1.5">
            <span style="display:inline-block;width:8px;height:8px;border-radius:9999px;background:${course.color};"></span>
            ${course.name}
          </div>
          <div class="text-[11px] text-slate-500">Cliquer pour activer ce calque</div>`,
          { sticky: true, opacity: 0.95 }
        );

        bgLine.on('click', (e: L.LeafletMouseEvent) => {
          const cb = callbacksRef.current;
          if (cb.editorMode === 'navigate') {
            L.DomEvent.stopPropagation(e);
            cb.onSelectCourse(course.id);
          }
        });

        bgLine.addTo(group);
      }
    });
  }, [courses, activeCourseId]);

  // 2c. Render superposition highlights & multi-course bifurcation pins
  useEffect(() => {
    const group = overlapsGroupRef.current;
    if (!group) return;
    group.clearLayers();
    if (!highlightOverlaps) return;

    for (const segCoords of overlapAnalysis.sharedSegments) {
      L.polyline(segCoords, {
        color: '#10b981',
        weight: 14,
        opacity: 0.35,
        lineJoin: 'round',
        lineCap: 'round',
        interactive: false,
      }).addTo(group);
    }

    const courseColorMap = new Map(courses.map((c) => [c.id, c.color]));

    for (const bif of overlapAnalysis.bifurcations) {
      const dots = bif.courseIds
        .map(
          (id) =>
            `<span style="width:6px;height:6px;border-radius:9999px;background:${
              courseColorMap.get(id) ?? '#64748b'
            };display:inline-block;"></span>`
        )
        .join('');

      const marker = L.marker([bif.lat, bif.lon], {
        zIndexOffset: 500,
        icon: L.divIcon({
          className: '',
          iconSize: [24, 24],
          iconAnchor: [12, 12],
          html: `<div style="width:22px;height:22px;transform:rotate(45deg);background:#7c3aed;border:2px solid #ffffff;border-radius:4px;box-shadow:0 2px 7px rgba(0,0,0,0.35);display:flex;align-items:center;justify-content:center;">
            <div style="transform:rotate(-45deg);color:#fff;font-size:11px;font-weight:900;">⑂</div>
          </div>`,
        }),
      });

      marker.bindTooltip(
        `<div class="text-xs font-bold text-purple-900">${bif.label}</div>
         <div class="flex items-center gap-1 mt-1">${dots}<span class="text-[10px] text-slate-500 ml-1">${
          bif.kind === 'split' ? 'Point de séparation' : 'Point de regroupement'
        }</span></div>`,
        { direction: 'top', offset: [0, -12] }
      );
      marker.addTo(group);
    }
  }, [highlightOverlaps, overlapAnalysis, courses]);

  // 3. Render active course tracks + trim previews
  useEffect(() => {
    const group = tracksGroupRef.current;
    if (!group) return;
    group.clearLayers();

    const activeCourse = courses.find((c) => c.id === activeCourseId);
    if (activeCourse && !activeCourse.visible) return;
    const activeCourseColor = activeCourse?.color ?? '#0f766e';
    const hasMultipleVisibleCourses = courses.filter((c) => c.visible).length >= 2;
    const visibleSegs = segments.filter((s) => s.visible && s.points.length > 0);

    for (const seg of visibleSegs) {
      const isSelected = seg.id === selectedSegmentId;
      const strokeColor =
        unifiedColorView || hasMultipleVisibleCourses ? activeCourseColor : seg.color;
      const isTrimming = trimPreview && trimPreview.segmentId === seg.id;

      if (isTrimming && trimPreview) {
        const startIdx = Math.max(0, Math.min(trimPreview.startIdx, seg.points.length - 1));
        const endIdx = Math.max(startIdx, Math.min(trimPreview.endIdx, seg.points.length - 1));

        // Trimmed-out head
        if (startIdx > 0) {
          const headCoords = seg.points
            .slice(0, startIdx + 1)
            .map((p) => [p.lat, p.lon] as [number, number]);
          L.polyline(headCoords, {
            color: '#ef4444',
            weight: 4,
            dashArray: '5, 6',
            opacity: 0.75,
            interactive: false,
          }).addTo(group);
        }

        // Trimmed-out tail
        if (endIdx < seg.points.length - 1) {
          const tailCoords = seg.points
            .slice(endIdx)
            .map((p) => [p.lat, p.lon] as [number, number]);
          L.polyline(tailCoords, {
            color: '#ef4444',
            weight: 4,
            dashArray: '5, 6',
            opacity: 0.75,
            interactive: false,
          }).addTo(group);
        }

        // Kept portion
        const keptCoords = seg.points
          .slice(startIdx, endIdx + 1)
          .map((p) => [p.lat, p.lon] as [number, number]);
        L.polyline(keptCoords, {
          color: '#ffffff',
          weight: 8,
          opacity: 0.9,
          interactive: false,
        }).addTo(group);
        L.polyline(keptCoords, {
          color: strokeColor,
          weight: 5,
          opacity: 1,
          interactive: false,
        }).addTo(group);

        // Cut markers
        const cutStart = seg.points[startIdx];
        const cutEnd = seg.points[endIdx];
        [
          { pt: cutStart, label: 'Début conservé' },
          { pt: cutEnd, label: 'Fin conservée' },
        ].forEach(({ pt, label }) => {
          L.circleMarker([pt.lat, pt.lon], {
            radius: 7,
            color: '#ffffff',
            weight: 2.5,
            fillColor: '#0f766e',
            fillOpacity: 1,
          })
            .bindTooltip(label, { direction: 'top', offset: [0, -6] })
            .addTo(group);
        });
        continue;
      }

      const latlngs = seg.points.map((p) => [p.lat, p.lon] as [number, number]);

      // White casing for high legibility on topo & satellite
      L.polyline(latlngs, {
        color: '#ffffff',
        weight: isSelected ? 9 : 7,
        opacity: isSelected ? 0.95 : 0.85,
        lineJoin: 'round',
        lineCap: 'round',
        interactive: false,
      }).addTo(group);

      const line = L.polyline(latlngs, {
        color: strokeColor,
        weight: isSelected ? 5.5 : 4,
        opacity: isSelected ? 1 : 0.92,
        lineJoin: 'round',
        lineCap: 'round',
      });

      line.on('click', (e: L.LeafletMouseEvent) => {
        const cb = callbacksRef.current;
        if (cb.editorMode === 'split_segment') {
          L.DomEvent.stopPropagation(e);
          // Find closest point index on this segment
          let bestIdx = 0;
          let bestDist = Infinity;
          for (let i = 0; i < seg.points.length; i++) {
            const d = distanceMeters(
              { lat: e.latlng.lat, lon: e.latlng.lng },
              seg.points[i]
            );
            if (d < bestDist) {
              bestDist = d;
              bestIdx = i;
            }
          }
          if (bestIdx > 0 && bestIdx < seg.points.length - 1) {
            cb.onSplitSegmentAt(seg.id, bestIdx);
          }
        } else if (cb.editorMode === 'navigate' || cb.editorMode === 'edit_points') {
          L.DomEvent.stopPropagation(e);
          cb.onSelectSegment(seg.id);
        }
      });

      line.on('contextmenu', (e: L.LeafletMouseEvent) => {
        L.DomEvent.stopPropagation(e);
        L.DomEvent.preventDefault(e.originalEvent);
        let bestIdx = 0;
        let bestDist = Infinity;
        for (let i = 0; i < seg.points.length; i++) {
          const d = distanceMeters(
            { lat: e.latlng.lat, lon: e.latlng.lng },
            seg.points[i]
          );
          if (d < bestDist) {
            bestDist = d;
            bestIdx = i;
          }
        }
        const pt = seg.points[bestIdx];
        const mergedMatch = callbacksRef.current.mergedPoints.find(
          (mp) => mp.segmentId === seg.id && mp.pointIndexInSegment === bestIdx
        );
        callbacksRef.current.onSelectSegment(seg.id);
        callbacksRef.current.onOpenContextMenu({
          kind: 'segment',
          x: e.originalEvent.clientX,
          y: e.originalEvent.clientY,
          lat: pt.lat,
          lon: pt.lon,
          segmentId: seg.id,
          pointIndex: bestIdx,
          pkMeters: mergedMatch?.cumDist,
          ele: pt.ele,
        });
      });

      line.bindTooltip(
        `<div class="text-xs font-semibold text-slate-800">${seg.name}</div><div class="text-[11px] text-slate-500">${seg.points.length} pts${
          editorMode === 'split_segment' ? ' — Cliquer pour couper ici' : ' — Clic droit pour actions'
        }</div>`,
        { sticky: true, opacity: 0.95 }
      );

      line.addTo(group);
    }

    // Overall start & finish markers on the merged track
    if (mergedPoints.length >= 2) {
      const first = mergedPoints[0];
      const last = mergedPoints[mergedPoints.length - 1];
      L.circleMarker([first.lat, first.lon], {
        radius: 6,
        color: '#ffffff',
        weight: 2.5,
        fillColor: '#16a34a',
        fillOpacity: 1,
        interactive: false,
      }).addTo(group);
      L.circleMarker([last.lat, last.lon], {
        radius: 6,
        color: '#ffffff',
        weight: 2.5,
        fillColor: '#0f172a',
        fillOpacity: 1,
        interactive: false,
      }).addTo(group);
    }
  }, [segments, mergedPoints, selectedSegmentId, unifiedColorView, trimPreview, editorMode, courses, activeCourseId]);

  // 4. Render junction connectors & gap badges
  useEffect(() => {
    const group = junctionsGroupRef.current;
    if (!group) return;
    group.clearLayers();
    if (!showJunctions) return;

    for (const j of junctions) {
      if (j.gapMeters < 3 && !j.overlapSuggestion && !j.loopSpliceSuggestion) continue;
      const isOverlap = Boolean(j.overlapSuggestion);
      const isLoop = Boolean(j.loopSpliceSuggestion);

      L.polyline(
        [
          [j.fromPoint.lat, j.fromPoint.lon],
          [j.toPoint.lat, j.toPoint.lon],
        ],
        {
          color: isLoop ? '#7c3aed' : isOverlap ? '#ef4444' : '#f59e0b',
          weight: 3.5,
          dashArray: '6, 6',
          opacity: 0.95,
          interactive: false,
        }
      ).addTo(group);

      const midLat = (j.fromPoint.lat + j.toPoint.lat) / 2;
      const midLon = (j.fromPoint.lon + j.toPoint.lon) / 2;
      const label = isLoop
        ? `Boucle détectée — Insérer`
        : isOverlap
        ? `Chevauchement (${formatDistance(j.gapMeters)})`
        : `Écart ${formatDistance(j.gapMeters)}`;

      const badge = L.marker([midLat, midLon], {
        icon: L.divIcon({
          className: '',
          html: `<div class="junction-badge ${
            isLoop
              ? 'junction-badge-loop'
              : isOverlap
              ? 'junction-badge-overlap'
              : ''
          }">${label}</div>`,
          iconSize: [0, 0],
          iconAnchor: [55, 10],
        }),
        interactive: isLoop,
      });

      if (isLoop && j.loopSpliceSuggestion) {
        const suggestion = j.loopSpliceSuggestion;
        badge.on('click', (e: L.LeafletMouseEvent) => {
          L.DomEvent.stopPropagation(e);
          callbacksRef.current.onOpenLoopSpliceFromJunction(
            suggestion.baseSegmentId,
            suggestion.loopSegmentId
          );
        });
      }

      badge.addTo(group);
    }
  }, [junctions, showJunctions]);

  // 4b. Render live Loop Splice Preview (Exit & Rejoin markers)
  useEffect(() => {
    const group = loopPreviewGroupRef.current;
    if (!group) return;
    group.clearLayers();
    if (!loopSplicePreview) return;

    const { exitPoint, rejoinPoint, loopStartPoint, loopEndPoint } = loopSplicePreview;

    // Dashed connectors from base to loop endpoints
    L.polyline(
      [
        [exitPoint.lat, exitPoint.lon],
        [loopStartPoint.lat, loopStartPoint.lon],
      ],
      {
        color: '#059669',
        weight: 3,
        dashArray: '5, 5',
        interactive: false,
      }
    ).addTo(group);

    L.polyline(
      [
        [loopEndPoint.lat, loopEndPoint.lon],
        [rejoinPoint.lat, rejoinPoint.lon],
      ],
      {
        color: '#7c3aed',
        weight: 3,
        dashArray: '5, 5',
        interactive: false,
      }
    ).addTo(group);

    // Exit pin (emerald)
    L.circleMarker([exitPoint.lat, exitPoint.lon], {
      radius: 9,
      color: '#ffffff',
      weight: 3,
      fillColor: '#059669',
      fillOpacity: 1,
      interactive: false,
    }).addTo(group);

    L.marker([exitPoint.lat, exitPoint.lon], {
      interactive: false,
      icon: L.divIcon({
        className: '',
        iconSize: [0, 0],
        iconAnchor: [45, 26],
        html: `<div style="background:#059669;color:#fff;padding:2px 8px;border-radius:9999px;font-size:11px;font-weight:700;white-space:nowrap;box-shadow:0 3px 8px rgba(0,0,0,0.3);border:1.5px solid #fff;">Sortie → Boucle</div>`,
      }),
    }).addTo(group);

    // Rejoin pin (purple)
    L.circleMarker([rejoinPoint.lat, rejoinPoint.lon], {
      radius: 9,
      color: '#ffffff',
      weight: 3,
      fillColor: '#7c3aed',
      fillOpacity: 1,
      interactive: false,
    }).addTo(group);

    L.marker([rejoinPoint.lat, rejoinPoint.lon], {
      interactive: false,
      icon: L.divIcon({
        className: '',
        iconSize: [0, 0],
        iconAnchor: [45, -10],
        html: `<div style="background:#7c3aed;color:#fff;padding:2px 8px;border-radius:9999px;font-size:11px;font-weight:700;white-space:nowrap;box-shadow:0 3px 8px rgba(0,0,0,0.3);border:1.5px solid #fff;">← Retour parcours</div>`,
      }),
    }).addTo(group);
  }, [loopSplicePreview]);

  // 5. Render direction arrows along all visible courses
  useEffect(() => {
    const group = arrowsGroupRef.current;
    const map = mapRef.current;
    if (!group || !map) return;
    group.clearLayers();
    if (!showDirectionArrows) return;

    const zoom = map.getZoom();
    const spacingMeters =
      zoom >= 16 ? 180 : zoom >= 14 ? 420 : zoom >= 12 ? 950 : 2200;
    const bounds = map.getBounds().pad(0.1);

    const visibleCourses = courses.filter((c) => c.visible);
    const multiCourse = visibleCourses.length >= 2;

    const drawArrowsForPoints = (pts: MergedPoint[], forceColor?: string) => {
      if (pts.length < 2) return;
      const totalDist = pts[pts.length - 1].cumDist;
      if (totalDist <= 0) return;

      let nextDist = spacingMeters * 0.5;
      for (let i = 1; i < pts.length; i++) {
        const prev = pts[i - 1];
        const curr = pts[i];
        if (curr.cumDist < nextDist) continue;
        nextDist = curr.cumDist + spacingMeters;

        if (!bounds.contains([curr.lat, curr.lon])) continue;
        const bearing = computeBearingDeg(prev, curr);
        const arrowColor = forceColor ?? (unifiedColorView ? '#0f766e' : curr.segmentColor);

        L.marker([curr.lat, curr.lon], {
          interactive: false,
          icon: L.divIcon({
            className: '',
            iconSize: [16, 16],
            iconAnchor: [8, 8],
            html: `<div style="width:16px;height:16px;display:flex;align-items:center;justify-content:center;transform:rotate(${bearing.toFixed(
              1
            )}deg);">
              <svg width="13" height="13" viewBox="0 0 14 14">
                <path d="M7 1L12.5 12L7 9.3L1.5 12L7 1Z" fill="${arrowColor}" stroke="#ffffff" stroke-width="1.4" stroke-linejoin="round"/>
              </svg>
            </div>`,
          }),
        }).addTo(group);
      }
    };

    if (multiCourse) {
      for (const c of visibleCourses) {
        const pts = c.id === activeCourseId ? mergedPoints : buildMergedTrack(c.segments).mergedPoints;
        drawArrowsForPoints(pts, c.color);
      }
    } else {
      const activeColor = courses.find((c) => c.id === activeCourseId)?.color;
      drawArrowsForPoints(mergedPoints, unifiedColorView ? activeColor : undefined);
    }
  }, [mergedPoints, courses, activeCourseId, showDirectionArrows, unifiedColorView, viewportTick]);

  // 6. Render Kilometer markers (PK)
  useEffect(() => {
    const group = kmGroupRef.current;
    if (!group) return;
    group.clearLayers();
    if (!showKmMarkers || mergedPoints.length < 2) return;

    const markers = computeKmMarkers(mergedPoints, kmInterval);
    for (const m of markers) {
      L.marker([m.lat, m.lon], {
        interactive: false,
        icon: L.divIcon({
          className: '',
          iconSize: [0, 0],
          iconAnchor: [16, 10],
          html: `<div class="km-badge">${m.km} km</div>`,
        }),
      }).addTo(group);
    }
  }, [mergedPoints, showKmMarkers, kmInterval]);

  // 7. Render interactive vertex & midpoint handles in `edit_points` mode
  useEffect(() => {
    const group = editGroupRef.current;
    const map = mapRef.current;
    if (!group || !map) return;
    group.clearLayers();

    if (editorMode !== 'edit_points') {
      setEditSamplingNotice(null);
      return;
    }

    const seg =
      segments.find((s) => s.id === selectedSegmentId && s.visible) ||
      segments.find((s) => s.visible);
    if (!seg || seg.points.length === 0) {
      setEditSamplingNotice(null);
      return;
    }

    const bounds = map.getBounds().pad(0.12);
    const visibleIndices: number[] = [];
    for (let i = 0; i < seg.points.length; i++) {
      const p = seg.points[i];
      if (
        i === 0 ||
        i === seg.points.length - 1 ||
        bounds.contains([p.lat, p.lon])
      ) {
        visibleIndices.push(i);
      }
    }

    const MAX_HANDLES = 140;
    let indicesToRender = visibleIndices;
    let isSampled = false;
    if (visibleIndices.length > MAX_HANDLES) {
      isSampled = true;
      const stride = Math.ceil(visibleIndices.length / MAX_HANDLES);
      indicesToRender = visibleIndices.filter(
        (idx, pos) =>
          pos % stride === 0 || idx === 0 || idx === seg.points.length - 1
      );
      setEditSamplingNotice(
        `${indicesToRender.length} / ${visibleIndices.length} points affichés dans la zone — zoomez pour éditer tous les points et insérer des points intermédiaires.`
      );
    } else {
      setEditSamplingNotice(null);
    }

    // Midpoint insertion handles (only when not sampled, so insertions are exact)
    if (!isSampled && indicesToRender.length <= 120) {
      for (let k = 0; k < indicesToRender.length - 1; k++) {
        const iA = indicesToRender[k];
        const iB = indicesToRender[k + 1];
        if (iB !== iA + 1) continue;
        const pA = seg.points[iA];
        const pB = seg.points[iB];
        // Skip tiny sub-meter gaps on screen
        const pxA = map.latLngToContainerPoint([pA.lat, pA.lon]);
        const pxB = map.latLngToContainerPoint([pB.lat, pB.lon]);
        if (pxA.distanceTo(pxB) < 22) continue;

        const midLat = (pA.lat + pB.lat) / 2;
        const midLon = (pA.lon + pB.lon) / 2;
        const midMarker = L.marker([midLat, midLon], {
          icon: L.divIcon({
            className: '',
            iconSize: [14, 14],
            iconAnchor: [7, 7],
            html: `<div class="midpoint-handle" title="Insérer un point ici">+</div>`,
          }),
        });
        midMarker.on('click', (e: L.LeafletMouseEvent) => {
          L.DomEvent.stopPropagation(e);
          callbacksRef.current.onInsertTrackPoint(seg.id, iA, midLat, midLon);
        });
        midMarker.addTo(group);
      }
    }

    // Draggable vertex markers
    for (const idx of indicesToRender) {
      const pt = seg.points[idx];
      const isFirst = idx === 0;
      const isLast = idx === seg.points.length - 1;
      const borderColor = isFirst ? '#16a34a' : isLast ? '#0f172a' : seg.color;
      const size = isFirst || isLast ? 15 : 12;

      const marker = L.marker([pt.lat, pt.lon], {
        draggable: true,
        icon: L.divIcon({
          className: '',
          iconSize: [size, size],
          iconAnchor: [size / 2, size / 2],
          html: `<div class="vertex-handle ${
            isFirst || isLast ? 'vertex-handle-endpoint' : ''
          }" style="border-color:${borderColor};"></div>`,
        }),
      });

      marker.on('dragend', () => {
        const pos = marker.getLatLng();
        callbacksRef.current.onMoveTrackPoint(seg.id, idx, pos.lat, pos.lng);
      });

      marker.on('contextmenu', (e: L.LeafletMouseEvent) => {
        L.DomEvent.stopPropagation(e);
        L.DomEvent.preventDefault(e.originalEvent);
        callbacksRef.current.onOpenContextMenu({
          kind: 'vertex',
          x: e.originalEvent.clientX,
          y: e.originalEvent.clientY,
          lat: pt.lat,
          lon: pt.lon,
          segmentId: seg.id,
          pointIndex: idx,
          ele: pt.ele,
        });
      });

      marker.on('click', (e: L.LeafletMouseEvent) => {
        L.DomEvent.stopPropagation(e);
        if (e.originalEvent.shiftKey && seg.points.length > 2) {
          callbacksRef.current.onDeleteTrackPoint(seg.id, idx);
          return;
        }

        const popupEl = document.createElement('div');
        popupEl.className = 'text-xs min-w-[185px]';
        popupEl.innerHTML = `
          <div class="font-semibold text-slate-800 mb-1">Point #${idx + 1} / ${seg.points.length}</div>
          <div class="text-[11px] font-mono text-slate-500 mb-2">
            ${pt.lat.toFixed(5)}, ${pt.lon.toFixed(5)}${pt.ele !== undefined ? ` • ${Math.round(pt.ele)} m` : ''}
          </div>
          <div class="flex flex-col gap-1">
            <button data-act="split" class="w-full text-left px-2 py-1 rounded bg-slate-100 hover:bg-teal-50 hover:text-teal-800 font-medium transition ${
              idx === 0 || idx === seg.points.length - 1 ? 'opacity-40 pointer-events-none' : ''
            }">✂️ Couper le segment ici</button>
            <button data-act="trim-before" class="w-full text-left px-2 py-1 rounded bg-slate-100 hover:bg-amber-50 hover:text-amber-800 font-medium transition ${
              idx === 0 || idx >= seg.points.length - 2 ? 'opacity-40 pointer-events-none' : ''
            }">⬅️ Supprimer tout avant</button>
            <button data-act="trim-after" class="w-full text-left px-2 py-1 rounded bg-slate-100 hover:bg-amber-50 hover:text-amber-800 font-medium transition ${
              idx === seg.points.length - 1 || idx <= 1 ? 'opacity-40 pointer-events-none' : ''
            }">➡️ Supprimer tout après</button>
            <button data-act="delete" class="w-full text-left px-2 py-1 rounded bg-red-50 hover:bg-red-100 text-red-700 font-medium transition ${
              seg.points.length <= 2 ? 'opacity-40 pointer-events-none' : ''
            }">🗑️ Supprimer ce point</button>
          </div>
        `;

        popupEl.querySelector('[data-act="split"]')?.addEventListener('click', () => {
          map.closePopup();
          callbacksRef.current.onSplitSegmentAt(seg.id, idx);
        });
        popupEl.querySelector('[data-act="trim-before"]')?.addEventListener('click', () => {
          map.closePopup();
          callbacksRef.current.onTrimSegmentBefore(seg.id, idx);
        });
        popupEl.querySelector('[data-act="trim-after"]')?.addEventListener('click', () => {
          map.closePopup();
          callbacksRef.current.onTrimSegmentAfter(seg.id, idx);
        });
        popupEl.querySelector('[data-act="delete"]')?.addEventListener('click', () => {
          map.closePopup();
          callbacksRef.current.onDeleteTrackPoint(seg.id, idx);
        });

        L.popup({ offset: [0, -6] })
          .setLatLng([pt.lat, pt.lon])
          .setContent(popupEl)
          .openOn(map);
      });

      marker.addTo(group);
    }
  }, [editorMode, segments, selectedSegmentId, viewportTick]);

  // 8. Render Waypoints (Course-Colored Signage + Numbered Marshals + Logistics)
  useEffect(() => {
    const group = waypointsGroupRef.current;
    if (!group) return;
    group.clearLayers();

    const courseMap = new Map(courses.map((c) => [c.id, c]));
    const multiCourse = courses.length >= 2;

    for (const wp of waypoints) {
      const meta = WAYPOINT_META[wp.category];
      if (meta.group === 'signage' && !showSignage) continue;
      if (meta.group === 'logistics' && !showLogistics) continue;

      if (wp.courseId) {
        const owner = courseMap.get(wp.courseId);
        if (owner && !owner.visible) continue;
      } else if (wp.coveredCourseIds && wp.coveredCourseIds.length > 0) {
        const anyVisible = wp.coveredCourseIds.some(
          (cid) => courseMap.get(cid)?.visible !== false
        );
        if (!anyVisible) continue;
      }

      const ownerCourse = wp.courseId ? courseMap.get(wp.courseId) : undefined;
      const colorOverride = ownerCourse?.color ?? wp.courseColor;
      const badgeLabel =
        multiCourse && meta.group === 'signage' && ownerCourse
          ? ownerCourse.name.slice(0, 8)
          : undefined;
      const coveredColors =
        wp.coveredCourseIds && wp.coveredCourseIds.length > 0
          ? wp.coveredCourseIds
              .map((cid) => courseMap.get(cid)?.color)
              .filter((c): c is string => Boolean(c))
          : ownerCourse && wp.category === 'marshal'
          ? [ownerCourse.color]
          : undefined;

      const isSelected = wp.id === selectedWaypointId;
      const isMarshal = wp.category === 'marshal' && wp.marshalNumber !== undefined;
      const marker = L.marker([wp.lat, wp.lon], {
        draggable: true,
        zIndexOffset: isSelected ? 700 : isMarshal ? 450 : 250,
        icon: L.divIcon({
          className: '',
          iconSize: [30, 30],
          iconAnchor: [15, 15],
          html: createWaypointIconHtml(wp.category, {
            selected: isSelected,
            colorOverride,
            marshalNumber: wp.marshalNumber,
            riskLevel: wp.riskLevel,
            badgeLabel,
            coveredColors,
            incomingBearingDeg: wp.incomingBearingDeg,
            outgoingBearingDeg: wp.outgoingBearingDeg,
          }),
        }),
      });

      const courseSubtitle = ownerCourse
        ? ` • <span style="color:${ownerCourse.color};font-weight:700;">${ownerCourse.name}</span>`
        : wp.coveredCourseIds && wp.coveredCourseIds.length > 0
        ? ` • ${wp.coveredCourseIds
            .map((cid) => courseMap.get(cid)?.name)
            .filter(Boolean)
            .join(' + ')}`
        : '';

      marker.bindTooltip(
        `<div class="text-xs font-semibold text-slate-800">${wp.name}</div>
         <div class="text-[11px] text-slate-500">${meta.label}${courseSubtitle} • ${formatPk(wp.pkMeters)}${
          wp.ele !== undefined ? ` • ${Math.round(wp.ele)} m` : ''
        }</div>${wp.desc ? `<div class="text-[11px] text-slate-600 mt-0.5 max-w-[230px]">${wp.desc}</div>` : ''}`,
        { direction: 'top', offset: [0, -14] }
      );

      marker.on('click', (e: L.LeafletMouseEvent) => {
        L.DomEvent.stopPropagation(e);
        callbacksRef.current.onSelectWaypoint(wp.id);
      });

      marker.on('contextmenu', (e: L.LeafletMouseEvent) => {
        L.DomEvent.stopPropagation(e);
        L.DomEvent.preventDefault(e.originalEvent);
        callbacksRef.current.onSelectWaypoint(wp.id);
        callbacksRef.current.onOpenContextMenu({
          kind: 'waypoint',
          x: e.originalEvent.clientX,
          y: e.originalEvent.clientY,
          waypointId: wp.id,
        });
      });

      marker.on('dragend', () => {
        const pos = marker.getLatLng();
        callbacksRef.current.onMoveWaypoint(wp.id, pos.lat, pos.lng);
      });

      marker.addTo(group);
    }
  }, [waypoints, selectedWaypointId, showSignage, showLogistics, courses]);

  // 9. Synced hover marker from Elevation Profile
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (!hoveredProfilePoint) {
      if (hoverMarkerRef.current) {
        hoverMarkerRef.current.remove();
        hoverMarkerRef.current = null;
      }
      return;
    }

    if (!hoverMarkerRef.current) {
      hoverMarkerRef.current = L.circleMarker(
        [hoveredProfilePoint.lat, hoveredProfilePoint.lon],
        {
          radius: 8,
          color: '#ffffff',
          weight: 3,
          fillColor: '#f97316',
          fillOpacity: 1,
          interactive: false,
        }
      ).addTo(map);
    } else {
      hoverMarkerRef.current.setLatLng([hoveredProfilePoint.lat, hoveredProfilePoint.lon]);
    }
  }, [hoveredProfilePoint]);

  // 10. Fit bounds when requested
  useEffect(() => {
    const map = mapRef.current;
    if (!map || fitBoundsToken === 0) return;

    const coords: [number, number][] = [];
    for (const c of courses) {
      if (!c.visible) continue;
      for (const s of c.segments) {
        if (!s.visible) continue;
        for (const p of s.points) coords.push([p.lat, p.lon]);
      }
    }
    if (coords.length === 0) {
      for (const wp of waypoints) coords.push([wp.lat, wp.lon]);
    }
    if (coords.length > 0) {
      const bounds = L.latLngBounds(coords);
      map.fitBounds(bounds, { padding: [45, 45], maxZoom: 16 });
    }
  }, [fitBoundsToken]);

  // 11. Focus specific point or segment
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !focusTarget) return;
    map.flyTo([focusTarget.lat, focusTarget.lon], focusTarget.zoom ?? Math.max(map.getZoom(), 15), {
      duration: 0.45,
    });
  }, [focusTarget]);

  const activeModeBanner = () => {
    if (editorMode === 'edit_points') {
      const seg =
        segments.find((s) => s.id === selectedSegmentId && s.visible) ||
        segments.find((s) => s.visible);
      return (
        <div className="bg-slate-900/90 text-white text-xs px-3.5 py-2 rounded-full shadow-lg backdrop-blur flex items-center gap-2 max-w-[92%]">
          <span
            className="w-2.5 h-2.5 rounded-full shrink-0"
            style={{ background: seg?.color ?? '#0f766e' }}
          />
          <span className="truncate">
            <strong>Édition ({seg?.name ?? 'aucun segment'}) :</strong> glisser un point,{' '}
            <span className="text-teal-300 font-semibold">+</span> insérer, clic pour couper/rogner, clic droit ou Maj+Clic pour supprimer.
          </span>
        </div>
      );
    }
    if (editorMode === 'split_segment') {
      return (
        <div className="bg-amber-600/95 text-white text-xs px-3.5 py-2 rounded-full shadow-lg backdrop-blur">
          <strong>Mode découpe :</strong> cliquez n'importe où sur une trace pour la scinder en deux segments indépendants.
        </div>
      );
    }
    if (editorMode === 'draw_points') {
      return (
        <div className="bg-teal-700/95 text-white text-xs px-3.5 py-2 rounded-full shadow-lg backdrop-blur">
          <strong>Mode ajout de points :</strong> cliquez sur la carte pour prolonger le segment sélectionné (ou créer un nouveau tracé).
        </div>
      );
    }
    if (editorMode === 'place_waypoint') {
      const meta = WAYPOINT_META[activeWaypointCategory];
      return (
        <div className="bg-blue-700/95 text-white text-xs px-3.5 py-2 rounded-full shadow-lg backdrop-blur flex items-center gap-2">
          <span>
            <strong>Placement : {meta.label}</strong> — cliquez sur la carte
            {snapWaypointsToTrack ? ' (aimanté sur le tracé < 120 m)' : ' (position libre)'}.
          </span>
        </div>
      );
    }
    return null;
  };

  return (
    <div
      className={`relative w-full h-full ${
        editorMode === 'draw_points' ||
        editorMode === 'place_waypoint' ||
        editorMode === 'split_segment'
          ? 'cursor-crosshair'
          : ''
      }`}
    >
      <div ref={containerRef} className="w-full h-full z-0" />

      {/* Top-center contextual mode hint */}
      <div className="pointer-events-none absolute top-3 left-1/2 -translate-x-1/2 z-[450] flex flex-col items-center gap-1.5 w-full px-12">
        {activeModeBanner()}
        {editSamplingNotice && (
          <div className="bg-amber-50/95 text-amber-900 border border-amber-300 text-[11px] font-medium px-3 py-1 rounded-full shadow">
            {editSamplingNotice}
          </div>
        )}
      </div>
    </div>
  );
};
