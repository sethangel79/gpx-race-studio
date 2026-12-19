import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Download,
  FolderOpen,
  Layers,
  MapPin,
  Maximize2,
  Milestone,
  MousePointer2,
  PanelLeftClose,
  PanelLeftOpen,
  Pencil,
  Play,
  PlusCircle,
  Redo2,
  Route,
  Save,
  Scissors,
  SlidersHorizontal,
  Undo2,
  Upload,
} from 'lucide-react';
import {
  EditorMode,
  ExportOptions,
  JunctionInfo,
  LoopSplicePreview,
  MapContextMenuState,
  MapLayerId,
  MergedPoint,
  ProjectStateSnapshot,
  RaceWaypoint,
  RouteProfile,
  TrackSegment,
  TrimPreview,
  WaypointCategory,
} from './types/gpx';
import {
  ApplyLoopSpliceParams,
  applyLoopSpliceToSegments,
  buildMergedTrack,
  computeCumulativeDistances,
  computeWaypointPk,
  detectTurnSignage,
  formatDistance,
  simplifyTrackPoints,
  snapToMergedTrack,
  uid,
} from './utils/geometry';
import {
  downloadTextFile,
  generateGpxXml,
  generateRoadbookCsv,
  parseGpxXml,
} from './utils/gpxIO';
import {
  fetchAutoRoute,
  fetchElevationsBatch,
  fetchSingleElevation,
} from './utils/freeApis';
import { createDemoProject } from './utils/demoData';
import { MAP_LAYERS, SEGMENT_COLORS, WAYPOINT_META } from './utils/waypointMeta';
import { RaceMap } from './components/RaceMap';
import { SegmentsPanel } from './components/SegmentsPanel';
import { WaypointsPanel } from './components/WaypointsPanel';
import { DisplayPanel } from './components/DisplayPanel';
import { ElevationProfile } from './components/ElevationProfile';
import { ExportModal } from './components/ExportModal';
import { LoopSpliceModal } from './components/LoopSpliceModal';
import { MapContextMenu } from './components/MapContextMenu';

type SidebarTab = 'segments' | 'waypoints' | 'display';

interface ToastMsg {
  id: string;
  text: string;
  tone: 'info' | 'success' | 'error';
}

const MAX_HISTORY = 40;

export default function App() {
  // Core project state
  const [courseName, setCourseName] = useState('Nouveau parcours course');
  const [segments, setSegments] = useState<TrackSegment[]>([]);
  const [waypoints, setWaypoints] = useState<RaceWaypoint[]>([]);

  // Undo / Redo stacks
  const [past, setPast] = useState<ProjectStateSnapshot[]>([]);
  const [future, setFuture] = useState<ProjectStateSnapshot[]>([]);

  // UI & Map states
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [sidebarTab, setSidebarTab] = useState<SidebarTab>('segments');
  const [activeLayer, setActiveLayer] = useState<MapLayerId>('ign_plan');
  const [editorMode, setEditorMode] = useState<EditorMode>('navigate');
  const [selectedSegmentId, setSelectedSegmentId] = useState<string | null>(null);
  const [selectedWaypointId, setSelectedWaypointId] = useState<string | null>(null);
  const [activeWaypointCategory, setActiveWaypointCategory] =
    useState<WaypointCategory>('sign_right');
  const [snapWaypointsToTrack, setSnapWaypointsToTrack] = useState(true);
  const [routeProfile, setRouteProfile] = useState<RouteProfile>('trail');

  // Display options
  const [unifiedColorView, setUnifiedColorView] = useState(false);
  const [showKmMarkers, setShowKmMarkers] = useState(true);
  const [kmInterval, setKmInterval] = useState(1);
  const [showDirectionArrows, setShowDirectionArrows] = useState(true);
  const [showJunctions, setShowJunctions] = useState(true);
  const [showSignage, setShowSignage] = useState(true);
  const [showLogistics, setShowLogistics] = useState(true);
  const [autoFetchPointElevation, setAutoFetchPointElevation] = useState(true);
  const [profileCollapsed, setProfileCollapsed] = useState(false);

  // Interactive transient state
  const [trimPreview, setTrimPreview] = useState<TrimPreview | null>(null);
  const [loopSplicePreview, setLoopSplicePreview] = useState<LoopSplicePreview | null>(null);
  const [loopSpliceModal, setLoopSpliceModal] = useState<{
    open: boolean;
    baseId: string | null;
    loopId: string | null;
  }>({ open: false, baseId: null, loopId: null });
  const [contextMenu, setContextMenu] = useState<MapContextMenuState | null>(null);
  const [hoveredProfilePoint, setHoveredProfilePoint] = useState<MergedPoint | null>(null);
  const [fitBoundsToken, setFitBoundsToken] = useState(0);
  const [focusTarget, setFocusTarget] = useState<{
    lat: number;
    lon: number;
    zoom?: number;
    token: number;
  } | null>(null);

  const [routingJunctionKey, setRoutingJunctionKey] = useState<string | null>(null);
  const [isFetchingElevations, setIsFetchingElevations] = useState(false);
  const [elevationProgress, setElevationProgress] = useState<{
    done: number;
    total: number;
  } | null>(null);
  const [exportModalOpen, setExportModalOpen] = useState(false);
  const [layerQuickMenuOpen, setLayerQuickMenuOpen] = useState(false);
  const [isWindowDragging, setIsWindowDragging] = useState(false);
  const [toasts, setToasts] = useState<ToastMsg[]>([]);

  const projectInputRef = useRef<HTMLInputElement | null>(null);
  const gpxTopInputRef = useRef<HTMLInputElement | null>(null);

  const showToast = useCallback((text: string, tone: ToastMsg['tone'] = 'info') => {
    const id = uid('toast');
    setToasts((prev) => [...prev.slice(-3), { id, text, tone }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4200);
  }, []);

  // Push current state snapshot to history before mutating
  const pushHistory = useCallback(() => {
    setPast((prev) => [
      ...prev.slice(-(MAX_HISTORY - 1)),
      { courseName, segments, waypoints },
    ]);
    setFuture([]);
  }, [courseName, segments, waypoints]);

  const handleUndo = useCallback(() => {
    setPast((prev) => {
      if (prev.length === 0) return prev;
      const previous = prev[prev.length - 1];
      setFuture((f) => [{ courseName, segments, waypoints }, ...f.slice(0, MAX_HISTORY - 1)]);
      setCourseName(previous.courseName);
      setSegments(previous.segments);
      setWaypoints(previous.waypoints);
      setTrimPreview(null);
      return prev.slice(0, -1);
    });
  }, [courseName, segments, waypoints]);

  const handleRedo = useCallback(() => {
    setFuture((prev) => {
      if (prev.length === 0) return prev;
      const next = prev[0];
      setPast((p) => [...p.slice(-(MAX_HISTORY - 1)), { courseName, segments, waypoints }]);
      setCourseName(next.courseName);
      setSegments(next.segments);
      setWaypoints(next.waypoints);
      setTrimPreview(null);
      return prev.slice(1);
    });
  }, [courseName, segments, waypoints]);

  // Keyboard shortcuts (Ctrl/Cmd+Z, Ctrl/Cmd+Y, Escape)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isInput =
        target?.tagName === 'INPUT' ||
        target?.tagName === 'TEXTAREA' ||
        target?.tagName === 'SELECT';

      if ((e.metaKey || e.ctrlKey) && !isInput) {
        if (e.key.toLowerCase() === 'z') {
          e.preventDefault();
          if (e.shiftKey) handleRedo();
          else handleUndo();
        } else if (e.key.toLowerCase() === 'y') {
          e.preventDefault();
          handleRedo();
        }
      } else if (e.key === 'Escape') {
        setEditorMode('navigate');
        setTrimPreview(null);
        setContextMenu(null);
        setLayerQuickMenuOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleUndo, handleRedo]);

  // Build merged track + junctions + stats
  const { mergedPoints, junctions, stats } = useMemo(
    () => buildMergedTrack(segments),
    [segments]
  );

  // Compute live PK for all waypoints relative to mergedPoints
  const waypointsWithPk = useMemo(() => {
    if (mergedPoints.length === 0) return waypoints;
    return waypoints.map((wp) => ({
      ...wp,
      pkMeters: computeWaypointPk(wp, mergedPoints),
    }));
  }, [waypoints, mergedPoints]);

  // === Import GPX files ===
  const handleImportFiles = useCallback(
    async (files: FileList | File[]) => {
      const fileArr = Array.from(files).filter((f) =>
        f.name.toLowerCase().endsWith('.gpx')
      );
      if (fileArr.length === 0) {
        showToast('Veuillez sélectionner des fichiers au format .gpx', 'error');
        return;
      }

      const newSegments: TrackSegment[] = [];
      const newWaypoints: RaceWaypoint[] = [];
      let colorOffset = segments.length;

      for (const file of fileArr) {
        try {
          const text = await file.text();
          const parsed = parseGpxXml(text, file.name, colorOffset);
          newSegments.push(...parsed.segments);
          newWaypoints.push(...parsed.waypoints);
          colorOffset += parsed.segments.length;
        } catch (err) {
          showToast(
            err instanceof Error ? err.message : `Erreur lecture ${file.name}`,
            'error'
          );
        }
      }

      if (newSegments.length > 0 || newWaypoints.length > 0) {
        pushHistory();
        setSegments((prev) => [...prev, ...newSegments]);
        setWaypoints((prev) => [...prev, ...newWaypoints]);
        if (newSegments.length > 0) {
          setSelectedSegmentId(newSegments[0].id);
        }
        setFitBoundsToken((t) => t + 1);
        showToast(
          `Importé : ${newSegments.length} trace(s) et ${newWaypoints.length} waypoint(s).`,
          'success'
        );
      }
    },
    [segments.length, pushHistory, showToast]
  );

  // Load Demo Project
  const handleLoadDemo = () => {
    pushHistory();
    const demo = createDemoProject();
    setCourseName(demo.courseName);
    setSegments(demo.segments);
    setWaypoints(demo.waypoints);
    setSelectedSegmentId(demo.segments[0]?.id ?? null);
    setSelectedWaypointId(null);
    setTrimPreview(null);
    setEditorMode('navigate');
    setFitBoundsToken((t) => t + 1);
    showToast(
      'Démo Annecy chargée : testez le raccord de chevauchement (tronçons 1→2) et le routage automatique (tronçons 2→3) !',
      'success'
    );
  };

  // === Segment operations ===
  const handleMoveSegment = (fromIdx: number, toIdx: number) => {
    if (toIdx < 0 || toIdx >= segments.length || fromIdx === toIdx) return;
    pushHistory();
    setSegments((prev) => {
      const next = [...prev];
      const [item] = next.splice(fromIdx, 1);
      next.splice(toIdx, 0, item);
      return next;
    });
  };

  const handleReverseSegment = (id: string) => {
    pushHistory();
    setSegments((prev) =>
      prev.map((s) => (s.id === id ? { ...s, points: [...s.points].reverse() } : s))
    );
    showToast('Sens du segment inversé.', 'info');
  };

  const handleToggleVisibility = (id: string) => {
    pushHistory();
    setSegments((prev) =>
      prev.map((s) => (s.id === id ? { ...s, visible: !s.visible } : s))
    );
  };

  const handleRenameSegment = (id: string, name: string) => {
    pushHistory();
    setSegments((prev) => prev.map((s) => (s.id === id ? { ...s, name } : s)));
  };

  const handleChangeColor = (id: string, color: string) => {
    setSegments((prev) => prev.map((s) => (s.id === id ? { ...s, color } : s)));
  };

  const handleDuplicateSegment = (id: string) => {
    const seg = segments.find((s) => s.id === id);
    if (!seg) return;
    pushHistory();
    const copy: TrackSegment = {
      ...seg,
      id: uid('seg'),
      name: `${seg.name} (copie)`,
      color: SEGMENT_COLORS[segments.length % SEGMENT_COLORS.length],
      points: seg.points.map((p) => ({ ...p, id: uid('pt') })),
    };
    setSegments((prev) => [...prev, copy]);
    setSelectedSegmentId(copy.id);
  };

  const handleDeleteSegment = (id: string) => {
    pushHistory();
    setSegments((prev) => prev.filter((s) => s.id !== id));
    if (selectedSegmentId === id) setSelectedSegmentId(null);
    if (trimPreview?.segmentId === id) setTrimPreview(null);
  };

  const handleZoomSegment = (id: string) => {
    const seg = segments.find((s) => s.id === id);
    if (!seg || seg.points.length === 0) return;
    const mid = seg.points[Math.floor(seg.points.length / 2)];
    setFocusTarget({ lat: mid.lat, lon: mid.lon, zoom: 14, token: Date.now() });
  };

  const handleApplyTrim = (segmentId: string, startIdx: number, endIdx: number) => {
    pushHistory();
    setSegments((prev) =>
      prev.map((s) =>
        s.id === segmentId
          ? { ...s, points: s.points.slice(startIdx, endIdx + 1) }
          : s
      )
    );
    setTrimPreview(null);
    showToast('Segment rogné avec succès.', 'success');
  };

  const handleSimplifySegment = (segmentId: string, toleranceMeters: number) => {
    const seg = segments.find((s) => s.id === segmentId);
    if (!seg) return;
    const simplified = simplifyTrackPoints(seg.points, toleranceMeters);
    pushHistory();
    setSegments((prev) =>
      prev.map((s) => (s.id === segmentId ? { ...s, points: simplified } : s))
    );
    showToast(
      `Trace simplifiée : ${seg.points.length} → ${simplified.length} points (tolérance ${toleranceMeters} m).`,
      'success'
    );
  };

  // Auto-trim overlap between two consecutive segments
  const handleApplyOverlapTrim = (junction: JunctionInfo) => {
    if (!junction.overlapSuggestion) return;
    const { trimEndA, trimStartB, removedPointsA, removedPointsB } =
      junction.overlapSuggestion;
    pushHistory();
    setSegments((prev) =>
      prev.map((s) => {
        if (s.id === junction.fromSegmentId) {
          return { ...s, points: s.points.slice(0, trimEndA + 1) };
        }
        if (s.id === junction.toSegmentId) {
          return { ...s, points: s.points.slice(trimStartB) };
        }
        return s;
      })
    );
    showToast(
      `Chevauchement raccordé (${removedPointsA + removedPointsB} points redondants retirés).`,
      'success'
    );
  };

  // Free Auto-Routing between two consecutive segments (BRouter / OSRM)
  const handleRouteJunction = async (junction: JunctionInfo, profile: RouteProfile) => {
    const key = `${junction.fromSegmentId}_${junction.toSegmentId}`;
    setRoutingJunctionKey(key);
    try {
      const { points, engine } = await fetchAutoRoute(
        junction.fromPoint,
        junction.toPoint,
        profile
      );
      pushHistory();
      const connectorSeg: TrackSegment = {
        id: uid('seg'),
        name: `Liaison routée (${profile === 'trail' ? 'Trail' : 'Route'})`,
        color: SEGMENT_COLORS[segments.length % SEGMENT_COLORS.length],
        visible: true,
        points,
      };
      setSegments((prev) => {
        const idx = prev.findIndex((s) => s.id === junction.fromSegmentId);
        if (idx === -1) return [...prev, connectorSeg];
        const next = [...prev];
        next.splice(idx + 1, 0, connectorSeg);
        return next;
      });
      setSelectedSegmentId(connectorSeg.id);
      showToast(
        `Jonction routée via ${engine} (${points.length} points ajoutés).`,
        'success'
      );
    } catch (err) {
      showToast(
        `Échec du routage automatique : ${
          err instanceof Error ? err.message : 'service indisponible'
        }`,
        'error'
      );
    } finally {
      setRoutingJunctionKey(null);
    }
  };

  const handleMergeAllSegments = () => {
    const visible = segments.filter((s) => s.visible && s.points.length > 0);
    if (visible.length < 2) return;
    pushHistory();
    const combinedPoints = visible.flatMap((s) =>
      s.points.map((p) => ({ ...p, id: uid('pt') }))
    );
    const mergedSeg: TrackSegment = {
      id: uid('seg'),
      name: courseName || 'Trace fusionnée',
      color: '#0f766e',
      visible: true,
      points: combinedPoints,
    };
    const hidden = segments.filter((s) => !s.visible);
    setSegments([mergedSeg, ...hidden]);
    setSelectedSegmentId(mergedSeg.id);
    setTrimPreview(null);
    showToast(
      `${visible.length} segments fusionnés en une seule trace (${combinedPoints.length} pts).`,
      'success'
    );
  };

  const handleStartManualSegment = () => {
    pushHistory();
    const newSeg: TrackSegment = {
      id: uid('seg'),
      name: `Tracé manuel ${segments.length + 1}`,
      color: SEGMENT_COLORS[segments.length % SEGMENT_COLORS.length],
      visible: true,
      points: [],
    };
    setSegments((prev) => [...prev, newSeg]);
    setSelectedSegmentId(newSeg.id);
    setEditorMode('draw_points');
    showToast('Cliquez sur la carte pour poser les points du nouveau tracé.', 'info');
  };

  // === Point-level editing ===
  const enrichPointElevationAsync = useCallback(
    async (segmentId: string, pointId: string, lat: number, lon: number) => {
      if (!autoFetchPointElevation) return;
      try {
        const ele = await fetchSingleElevation(lat, lon);
        if (ele !== undefined) {
          setSegments((prev) =>
            prev.map((s) =>
              s.id === segmentId
                ? {
                    ...s,
                    points: s.points.map((p) => (p.id === pointId ? { ...p, ele } : p)),
                  }
                : s
            )
          );
        }
      } catch {
        // Silently ignore transient network error
      }
    },
    [autoFetchPointElevation]
  );

  const handleMoveTrackPoint = (
    segmentId: string,
    pointIndex: number,
    lat: number,
    lon: number
  ) => {
    const seg = segments.find((s) => s.id === segmentId);
    const pt = seg?.points[pointIndex];
    if (!pt) return;
    pushHistory();
    setSegments((prev) =>
      prev.map((s) =>
        s.id === segmentId
          ? {
              ...s,
              points: s.points.map((p, i) =>
                i === pointIndex ? { ...p, lat, lon } : p
              ),
            }
          : s
      )
    );
    enrichPointElevationAsync(segmentId, pt.id, lat, lon);
  };

  const handleInsertTrackPoint = (
    segmentId: string,
    afterIndex: number,
    lat: number,
    lon: number
  ) => {
    const seg = segments.find((s) => s.id === segmentId);
    if (!seg) return;
    const prevPt = seg.points[afterIndex];
    const nextPt = seg.points[afterIndex + 1];
    const interpEle =
      prevPt?.ele !== undefined && nextPt?.ele !== undefined
        ? Math.round(((prevPt.ele + nextPt.ele) / 2) * 10) / 10
        : prevPt?.ele ?? nextPt?.ele;
    const newId = uid('pt');
    pushHistory();
    setSegments((prev) =>
      prev.map((s) => {
        if (s.id !== segmentId) return s;
        const pts = [...s.points];
        pts.splice(afterIndex + 1, 0, { id: newId, lat, lon, ele: interpEle });
        return { ...s, points: pts };
      })
    );
    enrichPointElevationAsync(segmentId, newId, lat, lon);
  };

  const handleDeleteTrackPoint = (segmentId: string, pointIndex: number) => {
    pushHistory();
    setSegments((prev) =>
      prev.map((s) =>
        s.id === segmentId && s.points.length > 2
          ? { ...s, points: s.points.filter((_, i) => i !== pointIndex) }
          : s
      )
    );
  };

  const handleSplitSegmentAt = (segmentId: string, pointIndex: number) => {
    const seg = segments.find((s) => s.id === segmentId);
    if (!seg || pointIndex <= 0 || pointIndex >= seg.points.length - 1) return;
    pushHistory();

    const firstPoints = seg.points.slice(0, pointIndex + 1);
    const secondPoints = seg.points.slice(pointIndex).map((p) => ({
      ...p,
      id: uid('pt'),
    }));

    const segA: TrackSegment = {
      ...seg,
      name: `${seg.name} (A)`,
      points: firstPoints,
    };
    const segB: TrackSegment = {
      id: uid('seg'),
      name: `${seg.name} (B)`,
      sourceFile: seg.sourceFile,
      color: SEGMENT_COLORS[(segments.length + 1) % SEGMENT_COLORS.length],
      visible: true,
      points: secondPoints,
    };

    setSegments((prev) => {
      const idx = prev.findIndex((s) => s.id === segmentId);
      if (idx === -1) return prev;
      const next = [...prev];
      next.splice(idx, 1, segA, segB);
      return next;
    });
    setSelectedSegmentId(segB.id);
    showToast('Segment scindé en deux parties indépendantes.', 'success');
  };

  const handleTrimSegmentBefore = (segmentId: string, pointIndex: number) => {
    pushHistory();
    setSegments((prev) =>
      prev.map((s) =>
        s.id === segmentId ? { ...s, points: s.points.slice(pointIndex) } : s
      )
    );
    showToast(`Début du segment coupé (${pointIndex} points supprimés).`, 'info');
  };

  const handleTrimSegmentAfter = (segmentId: string, pointIndex: number) => {
    pushHistory();
    setSegments((prev) =>
      prev.map((s) =>
        s.id === segmentId ? { ...s, points: s.points.slice(0, pointIndex + 1) } : s
      )
    );
    showToast('Fin du segment coupée.', 'info');
  };

  const handleAppendPoint = (lat: number, lon: number) => {
    const targetSeg =
      segments.find((s) => s.id === selectedSegmentId && s.visible) ||
      segments.filter((s) => s.visible).slice(-1)[0];

    const newPtId = uid('pt');
    pushHistory();

    if (!targetSeg) {
      const newSeg: TrackSegment = {
        id: uid('seg'),
        name: 'Tracé manuel 1',
        color: SEGMENT_COLORS[0],
        visible: true,
        points: [{ id: newPtId, lat, lon }],
      };
      setSegments([newSeg]);
      setSelectedSegmentId(newSeg.id);
      enrichPointElevationAsync(newSeg.id, newPtId, lat, lon);
      return;
    }

    setSegments((prev) =>
      prev.map((s) =>
        s.id === targetSeg.id
          ? { ...s, points: [...s.points, { id: newPtId, lat, lon }] }
          : s
      )
    );
    enrichPointElevationAsync(targetSeg.id, newPtId, lat, lon);
  };

  // === Bulk Elevation Enrichment (IGN / Open-Meteo) ===
  const handleEnrichAllElevations = async () => {
    const visibleSegs = segments.filter((s) => s.visible && s.points.length > 0);
    const totalPts = visibleSegs.reduce((acc, s) => acc + s.points.length, 0);
    if (totalPts === 0) return;

    setIsFetchingElevations(true);
    setElevationProgress({ done: 0, total: totalPts });

    try {
      const flatCoords: Array<{ lat: number; lon: number }> = [];
      for (const s of visibleSegs) {
        for (const p of s.points) flatCoords.push({ lat: p.lat, lon: p.lon });
      }

      const elevs = await fetchElevationsBatch(flatCoords, (done, total) => {
        setElevationProgress({ done, total });
      });

      let cursor = 0;
      const updatedMap = new Map<string, number[]>();
      for (const s of visibleSegs) {
        const segElevs: number[] = [];
        for (let i = 0; i < s.points.length; i++) {
          const z = elevs[cursor++];
          segElevs.push(z !== undefined ? z : s.points[i].ele ?? NaN);
        }
        updatedMap.set(s.id, segElevs);
      }

      pushHistory();
      setSegments((prev) =>
        prev.map((s) => {
          const zs = updatedMap.get(s.id);
          if (!zs) return s;
          return {
            ...s,
            points: s.points.map((p, idx) => ({
              ...p,
              ele: !Number.isNaN(zs[idx]) ? zs[idx] : p.ele,
            })),
          };
        })
      );

      showToast(
        `Altitudes mises à jour sur ${totalPts} points (IGN Géoplateforme / Open-Meteo).`,
        'success'
      );
    } catch (err) {
      showToast(
        `Erreur altimétrie : ${err instanceof Error ? err.message : 'réseau indisponible'}`,
        'error'
      );
    } finally {
      setIsFetchingElevations(false);
      setElevationProgress(null);
    }
  };

  // === Waypoints & Signalétique ===
  const handlePlaceWaypoint = async (rawLat: number, rawLon: number) => {
    let lat = rawLat;
    let lon = rawLon;
    let ele: number | undefined;
    let pkMeters: number | undefined;

    if (snapWaypointsToTrack && mergedPoints.length > 0) {
      const snapped = snapToMergedTrack(rawLat, rawLon, mergedPoints);
      if (snapped && snapped.distanceFromTrack <= 120) {
        lat = snapped.lat;
        lon = snapped.lon;
        ele = snapped.ele;
        pkMeters = snapped.pkMeters;
      }
    }

    const meta = WAYPOINT_META[activeWaypointCategory];
    const pkSuffix =
      pkMeters !== undefined ? ` (PK ${(pkMeters / 1000).toFixed(2)})` : '';
    const wpId = uid('wpt');

    const newWp: RaceWaypoint = {
      id: wpId,
      lat,
      lon,
      ele,
      category: activeWaypointCategory,
      name: `${meta.defaultName}${pkSuffix}`,
      desc: '',
      pkMeters,
    };

    pushHistory();
    setWaypoints((prev) => [...prev, newWp]);
    setSelectedWaypointId(wpId);

    if (ele === undefined && autoFetchPointElevation) {
      try {
        const fetchedEle = await fetchSingleElevation(lat, lon);
        if (fetchedEle !== undefined) {
          setWaypoints((prev) =>
            prev.map((w) => (w.id === wpId ? { ...w, ele: fetchedEle } : w))
          );
        }
      } catch {
        // ignore
      }
    }
  };

  const handleMoveWaypoint = async (id: string, rawLat: number, rawLon: number) => {
    let lat = rawLat;
    let lon = rawLon;
    let ele: number | undefined;

    if (snapWaypointsToTrack && mergedPoints.length > 0) {
      const snapped = snapToMergedTrack(rawLat, rawLon, mergedPoints);
      if (snapped && snapped.distanceFromTrack <= 80) {
        lat = snapped.lat;
        lon = snapped.lon;
        ele = snapped.ele;
      }
    }

    pushHistory();
    setWaypoints((prev) =>
      prev.map((w) =>
        w.id === id ? { ...w, lat, lon, ele: ele ?? w.ele } : w
      )
    );

    if (ele === undefined && autoFetchPointElevation) {
      try {
        const fetchedEle = await fetchSingleElevation(lat, lon);
        if (fetchedEle !== undefined) {
          setWaypoints((prev) =>
            prev.map((w) => (w.id === id ? { ...w, ele: fetchedEle } : w))
          );
        }
      } catch {
        // ignore
      }
    }
  };

  const handleUpdateWaypoint = (id: string, patch: Partial<RaceWaypoint>) => {
    setWaypoints((prev) => prev.map((w) => (w.id === id ? { ...w, ...patch } : w)));
  };

  const handleDeleteWaypoint = (id: string) => {
    pushHistory();
    setWaypoints((prev) => prev.filter((w) => w.id !== id));
    if (selectedWaypointId === id) setSelectedWaypointId(null);
  };

  const handleDuplicateWaypoint = (id: string) => {
    const wp = waypoints.find((w) => w.id === id);
    if (!wp) return;
    pushHistory();
    const copy: RaceWaypoint = {
      ...wp,
      id: uid('wpt'),
      name: `${wp.name} (copie)`,
      lat: wp.lat + 0.00015,
      lon: wp.lon + 0.00015,
    };
    setWaypoints((prev) => [...prev, copy]);
    setSelectedWaypointId(copy.id);
    showToast('Waypoint dupliqué.', 'info');
  };

  // Place a waypoint directly from right-click menu (any category)
  const handlePlaceWaypointQuick = async (
    category: WaypointCategory,
    rawLat: number,
    rawLon: number
  ) => {
    let lat = rawLat;
    let lon = rawLon;
    let ele: number | undefined;
    let pkMeters: number | undefined;

    if (snapWaypointsToTrack && mergedPoints.length > 0) {
      const snapped = snapToMergedTrack(rawLat, rawLon, mergedPoints);
      if (snapped && snapped.distanceFromTrack <= 120) {
        lat = snapped.lat;
        lon = snapped.lon;
        ele = snapped.ele;
        pkMeters = snapped.pkMeters;
      }
    }

    const meta = WAYPOINT_META[category];
    const pkSuffix =
      pkMeters !== undefined ? ` (PK ${(pkMeters / 1000).toFixed(2)})` : '';
    const wpId = uid('wpt');

    const newWp: RaceWaypoint = {
      id: wpId,
      lat,
      lon,
      ele,
      category,
      name: `${meta.defaultName}${pkSuffix}`,
      desc: '',
      pkMeters,
    };

    pushHistory();
    setWaypoints((prev) => [...prev, newWp]);
    setSelectedWaypointId(wpId);
    showToast(`${meta.label} ajouté${pkSuffix}.`, 'success');

    if (ele === undefined && autoFetchPointElevation) {
      try {
        const fetchedEle = await fetchSingleElevation(lat, lon);
        if (fetchedEle !== undefined) {
          setWaypoints((prev) =>
            prev.map((w) => (w.id === wpId ? { ...w, ele: fetchedEle } : w))
          );
        }
      } catch {
        // ignore
      }
    }
  };

  // Right-click on map: auto-route from end of selected segment to clicked point
  const handleRouteExtendTo = async (
    lat: number,
    lon: number,
    profile: RouteProfile
  ) => {
    const targetSeg =
      segments.find((s) => s.id === selectedSegmentId && s.visible && s.points.length > 0) ||
      segments.filter((s) => s.visible && s.points.length > 0).slice(-1)[0];
    if (!targetSeg) return;

    const from = targetSeg.points[targetSeg.points.length - 1];
    showToast(
      `Calcul du routage (${profile === 'trail' ? 'Trail' : 'Route'})…`,
      'info'
    );
    try {
      const { points, engine } = await fetchAutoRoute(from, { lat, lon }, profile);
      pushHistory();
      setSegments((prev) =>
        prev.map((s) =>
          s.id === targetSeg.id
            ? { ...s, points: [...s.points, ...points.slice(1)] }
            : s
        )
      );
      showToast(
        `Tracé prolongé via ${engine} (+${points.length - 1} points).`,
        'success'
      );
    } catch (err) {
      showToast(
        `Échec du routage : ${err instanceof Error ? err.message : 'service indisponible'}`,
        'error'
      );
    }
  };

  // === Loop / Detour Splicing (recalculates PKs with zero phantom liaison) ===
  const handleOpenLoopSplice = (baseId: string | null, loopId: string | null) => {
    const valid = segments.filter((s) => s.points.length >= 2);
    if (valid.length < 2) {
      showToast('Importez au moins 2 traces pour insérer une boucle.', 'info');
      return;
    }

    let resolvedBase = baseId;
    let resolvedLoop = loopId;

    if (!resolvedBase && resolvedLoop) {
      // Pick the longest other segment as the default base course
      const others = valid.filter((s) => s.id !== resolvedLoop);
      others.sort((a, b) => {
        const dA = computeCumulativeDistances(a.points).slice(-1)[0] ?? 0;
        const dB = computeCumulativeDistances(b.points).slice(-1)[0] ?? 0;
        return dB - dA;
      });
      resolvedBase = others[0]?.id ?? null;
    } else if (resolvedBase && !resolvedLoop) {
      resolvedLoop = valid.find((s) => s.id !== resolvedBase)?.id ?? null;
    }

    setTrimPreview(null);
    setLoopSpliceModal({
      open: true,
      baseId: resolvedBase,
      loopId: resolvedLoop,
    });
  };

  const handleApplyLoopSplice = (params: ApplyLoopSpliceParams) => {
    const nextSegments = applyLoopSpliceToSegments(segments, params);
    const { stats: newStats } = buildMergedTrack(nextSegments);
    pushHistory();
    setSegments(nextSegments);
    setTrimPreview(null);
    setLoopSplicePreview(null);
    setSelectedSegmentId(nextSegments[0]?.id ?? null);
    showToast(
      `Boucle insérée ! Kilométrage recalculé automatiquement : ${formatDistance(
        newStats.distanceMeters
      )} (+${newStats.elevationGain} m D+).`,
      'success'
    );
  };

  const handleAutoDetectSignage = (angleThreshold: number, minSpacing: number) => {
    const detected = detectTurnSignage(mergedPoints, angleThreshold, minSpacing);
    if (detected.length === 0) {
      showToast(
        'Aucun virage suffisamment marqué détecté avec ces réglages. Essayez un angle plus faible.',
        'info'
      );
      return;
    }
    pushHistory();
    setWaypoints((prev) => [...prev, ...detected]);
    showToast(
      `${detected.length} flèches de signalétique suggérées aux embranchements/virages.`,
      'success'
    );
  };

  const handleClearSignage = () => {
    pushHistory();
    setWaypoints((prev) =>
      prev.filter((w) => WAYPOINT_META[w.category].group !== 'signage')
    );
    showToast('Signalétique effacée.', 'info');
  };

  // === Export GPX, CSV & Project JSON ===
  const handleExportGpx = (options: ExportOptions) => {
    const xml = generateGpxXml(segments, waypointsWithPk, options);
    const safeName = (options.courseName || 'parcours')
      .toLowerCase()
      .replace(/[^a-z0-9àâéèêëîïôùûç_-]+/gi, '_')
      .replace(/^_+|_+$/g, '');
    downloadTextFile(xml, `${safeName || 'parcours'}.gpx`, 'application/gpx+xml');
    showToast(`Fichier ${safeName || 'parcours'}.gpx téléchargé !`, 'success');
  };

  const handleExportCsv = () => {
    const csv = generateRoadbookCsv(waypointsWithPk, courseName);
    const safeName = (courseName || 'roadbook')
      .toLowerCase()
      .replace(/[^a-z0-9àâéèêëîïôùûç_-]+/gi, '_')
      .replace(/^_+|_+$/g, '');
    downloadTextFile(csv, `${safeName || 'roadbook'}_balisage.csv`, 'text/csv;charset=utf-8');
    showToast('Roadbook / liste de balisage (.CSV) téléchargé !', 'success');
  };

  const handleSaveProjectJson = () => {
    const snapshot: ProjectStateSnapshot = {
      courseName,
      segments,
      waypoints: waypointsWithPk,
    };
    const safeName = (courseName || 'projet_course')
      .toLowerCase()
      .replace(/[^a-z0-9_-]+/gi, '_');
    downloadTextFile(
      JSON.stringify(snapshot, null, 2),
      `${safeName}.tracecourse.json`,
      'application/json'
    );
    showToast('Projet sauvegardé en local (.json).', 'success');
  };

  const handleLoadProjectJson = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = '';
    try {
      const parsed = JSON.parse(await file.text()) as ProjectStateSnapshot;
      if (!Array.isArray(parsed.segments)) throw new Error('Format de projet invalide');
      pushHistory();
      setCourseName(parsed.courseName || 'Parcours importé');
      setSegments(parsed.segments);
      setWaypoints(Array.isArray(parsed.waypoints) ? parsed.waypoints : []);
      setSelectedSegmentId(parsed.segments[0]?.id ?? null);
      setFitBoundsToken((t) => t + 1);
      showToast(`Projet "${parsed.courseName}" chargé.`, 'success');
    } catch {
      showToast('Impossible de charger ce fichier projet JSON.', 'error');
    }
  };

  // Global drag-and-drop GPX anywhere
  const handleWindowDragOver = (e: React.DragEvent) => {
    if (e.dataTransfer.types.includes('Files')) {
      e.preventDefault();
      if (!isWindowDragging) setIsWindowDragging(true);
    }
  };

  const handleWindowDrop = (e: React.DragEvent) => {
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      e.preventDefault();
      setIsWindowDragging(false);
      handleImportFiles(e.dataTransfer.files);
    }
  };

  const gapCount = junctions.filter(
    (j) => j.gapMeters >= 20 || j.overlapSuggestion || j.loopSpliceSuggestion
  ).length;

  return (
    <div
      className="h-screen w-screen flex flex-col overflow-hidden bg-slate-100"
      onDragOver={handleWindowDragOver}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target) setIsWindowDragging(false);
      }}
      onDrop={handleWindowDrop}
    >
      {/* Hidden inputs */}
      <input
        ref={projectInputRef}
        type="file"
        accept=".json"
        onChange={handleLoadProjectJson}
        className="hidden"
      />
      <input
        ref={gpxTopInputRef}
        type="file"
        accept=".gpx,application/gpx+xml,application/xml,text/xml"
        multiple
        onChange={(e) => {
          if (e.target.files) handleImportFiles(e.target.files);
          e.target.value = '';
        }}
        className="hidden"
      />

      {/* Global Drag Overlay */}
      {isWindowDragging && (
        <div
          className="fixed inset-0 z-[1200] bg-teal-900/60 backdrop-blur-xs flex items-center justify-center p-6"
          onDragLeave={() => setIsWindowDragging(false)}
        >
          <div className="bg-white rounded-3xl px-10 py-8 border-4 border-dashed border-teal-500 shadow-2xl text-center">
            <Upload className="w-10 h-10 text-teal-700 mx-auto mb-3" />
            <div className="text-lg font-bold text-slate-900">
              Déposez vos fichiers GPX ici
            </div>
            <div className="text-sm text-slate-500 mt-1">
              Les traces partielles seront ajoutées à votre parcours
            </div>
          </div>
        </div>
      )}

      {/* === TOP BAR === */}
      <header className="h-[52px] shrink-0 bg-white border-b border-slate-200 px-3 flex items-center justify-between gap-3 z-[500] shadow-2xs">
        {/* Left: Brand + Course Name */}
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={() => setSidebarOpen((o) => !o)}
            className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100"
            title={sidebarOpen ? 'Masquer le panneau' : 'Afficher le panneau'}
          >
            {sidebarOpen ? (
              <PanelLeftClose className="w-4 h-4" />
            ) : (
              <PanelLeftOpen className="w-4 h-4" />
            )}
          </button>

          <div className="flex items-center gap-2 shrink-0">
            <div className="w-7 h-7 rounded-lg bg-teal-700 text-white flex items-center justify-center shadow-xs">
              <Route className="w-4 h-4" />
            </div>
            <div className="hidden md:block leading-tight">
              <div className="text-xs font-extrabold tracking-tight text-slate-900">
                TraceCourse Studio
              </div>
              <div className="text-[10px] text-slate-500 font-medium">
                Fusion GPX & Balisage
              </div>
            </div>
          </div>

          <div className="h-5 w-px bg-slate-200 hidden sm:block" />

          <input
            type="text"
            value={courseName}
            onChange={(e) => setCourseName(e.target.value)}
            aria-label="Nom de la course"
            className="text-xs sm:text-sm font-semibold text-slate-800 bg-transparent hover:bg-slate-100 focus:bg-white focus:ring-2 focus:ring-teal-500/20 focus:border-teal-500 border border-transparent rounded-lg px-2 py-1 outline-none w-36 sm:w-56 truncate transition"
          />
        </div>

        {/* Center: Live Course Metrics */}
        <div className="hidden xl:flex items-center gap-3 px-3 py-1 rounded-full bg-slate-100 text-xs font-mono text-slate-700">
          <span className="font-bold text-slate-900">
            {formatDistance(stats.distanceMeters)}
          </span>
          <span className="text-emerald-700 font-semibold">+{stats.elevationGain}m</span>
          <span className="text-rose-600 font-semibold">-{stats.elevationLoss}m</span>
          <span className="text-slate-400">|</span>
          <span>{segments.filter((s) => s.visible).length} seg.</span>
          <span>{waypointsWithPk.length} wpt</span>
          {gapCount > 0 && (
            <span className="px-1.5 py-0.5 rounded-full bg-amber-200 text-amber-900 font-sans text-[10px] font-bold">
              {gapCount} jonction{gapCount > 1 ? 's' : ''}
            </span>
          )}
        </div>

        {/* Right: Actions */}
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => gpxTopInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold transition"
          >
            <Upload className="w-3.5 h-3.5 text-teal-700" />
            <span className="hidden sm:inline">Importer GPX</span>
          </button>

          <button
            type="button"
            onClick={handleLoadDemo}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-teal-200 bg-teal-50/70 hover:bg-teal-100 text-teal-900 text-xs font-semibold transition"
            title="Charger un parcours de démonstration avec chevauchement et écart à router"
          >
            <Play className="w-3 h-3 fill-current" />
            <span>Démo</span>
          </button>

          <div className="h-5 w-px bg-slate-200 mx-0.5" />

          <button
            type="button"
            disabled={past.length === 0}
            onClick={handleUndo}
            className="p-1.5 rounded-lg text-slate-600 hover:bg-slate-100 disabled:opacity-30"
            title="Annuler (Ctrl+Z)"
          >
            <Undo2 className="w-4 h-4" />
          </button>
          <button
            type="button"
            disabled={future.length === 0}
            onClick={handleRedo}
            className="p-1.5 rounded-lg text-slate-600 hover:bg-slate-100 disabled:opacity-30"
            title="Rétablir (Ctrl+Y)"
          >
            <Redo2 className="w-4 h-4" />
          </button>

          <div className="h-5 w-px bg-slate-200 mx-0.5 hidden sm:block" />

          <button
            type="button"
            onClick={handleSaveProjectJson}
            disabled={segments.length === 0 && waypoints.length === 0}
            className="hidden sm:inline-flex p-1.5 rounded-lg text-slate-600 hover:bg-slate-100 disabled:opacity-30"
            title="Sauvegarder le projet (.json)"
          >
            <Save className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => projectInputRef.current?.click()}
            className="hidden sm:inline-flex p-1.5 rounded-lg text-slate-600 hover:bg-slate-100"
            title="Ouvrir un projet sauvegardé (.json)"
          >
            <FolderOpen className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={() => setExportModalOpen(true)}
            disabled={segments.length === 0 && waypoints.length === 0}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-teal-700 hover:bg-teal-800 disabled:opacity-40 text-white text-xs font-bold shadow-xs transition"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Exporter GPX</span>
          </button>
        </div>
      </header>

      {/* === MAIN WORKSPACE === */}
      <div className="flex-1 flex min-h-0 relative">
        {/* Left Sidebar */}
        {sidebarOpen && (
          <aside className="w-[348px] shrink-0 bg-white border-r border-slate-200 flex flex-col min-h-0 z-[410] shadow-xs">
            {/* Sidebar Tabs */}
            <div className="grid grid-cols-3 border-b border-slate-200 bg-slate-50/80 shrink-0">
              <button
                type="button"
                onClick={() => setSidebarTab('segments')}
                className={`flex items-center justify-center gap-1.5 py-2.5 text-xs font-semibold border-b-2 transition ${
                  sidebarTab === 'segments'
                    ? 'border-teal-700 text-teal-800 bg-white'
                    : 'border-transparent text-slate-500 hover:text-slate-800'
                }`}
              >
                <Route className="w-3.5 h-3.5" />
                <span>Traces ({segments.length})</span>
              </button>
              <button
                type="button"
                onClick={() => setSidebarTab('waypoints')}
                className={`flex items-center justify-center gap-1.5 py-2.5 text-xs font-semibold border-b-2 transition ${
                  sidebarTab === 'waypoints'
                    ? 'border-teal-700 text-teal-800 bg-white'
                    : 'border-transparent text-slate-500 hover:text-slate-800'
                }`}
              >
                <MapPin className="w-3.5 h-3.5" />
                <span>Balisage ({waypoints.length})</span>
              </button>
              <button
                type="button"
                onClick={() => setSidebarTab('display')}
                className={`flex items-center justify-center gap-1.5 py-2.5 text-xs font-semibold border-b-2 transition ${
                  sidebarTab === 'display'
                    ? 'border-teal-700 text-teal-800 bg-white'
                    : 'border-transparent text-slate-500 hover:text-slate-800'
                }`}
              >
                <SlidersHorizontal className="w-3.5 h-3.5" />
                <span>Carte</span>
              </button>
            </div>

            {/* Active Tab Body */}
            <div className="flex-1 min-h-0 overflow-hidden">
              {sidebarTab === 'segments' && (
                <SegmentsPanel
                  segments={segments}
                  junctions={junctions}
                  selectedSegmentId={selectedSegmentId}
                  trimPreview={trimPreview}
                  routingJunctionKey={routingJunctionKey}
                  routeProfile={routeProfile}
                  isFetchingElevations={isFetchingElevations}
                  elevationProgress={elevationProgress}
                  onImportFiles={handleImportFiles}
                  onSelectSegment={(id) => setSelectedSegmentId(id)}
                  onZoomSegment={handleZoomSegment}
                  onToggleVisibility={handleToggleVisibility}
                  onRenameSegment={handleRenameSegment}
                  onChangeColor={handleChangeColor}
                  onMoveSegment={handleMoveSegment}
                  onReverseSegment={handleReverseSegment}
                  onDuplicateSegment={handleDuplicateSegment}
                  onDeleteSegment={handleDeleteSegment}
                  onEditSegmentPoints={(id) => {
                    setSelectedSegmentId(id);
                    setTrimPreview(null);
                    setEditorMode('edit_points');
                  }}
                  onSetTrimPreview={setTrimPreview}
                  onApplyTrim={handleApplyTrim}
                  onSimplifySegment={handleSimplifySegment}
                  onApplyOverlapTrim={handleApplyOverlapTrim}
                  onRouteJunction={handleRouteJunction}
                  onChangeRouteProfile={setRouteProfile}
                  onMergeAllSegments={handleMergeAllSegments}
                  onStartManualSegment={handleStartManualSegment}
                  onEnrichElevations={handleEnrichAllElevations}
                  onOpenLoopSplice={handleOpenLoopSplice}
                  onContextMenuSegment={(e, seg) => {
                    const midIdx = Math.floor(seg.points.length / 2);
                    const pt = seg.points[midIdx] ?? seg.points[0];
                    if (!pt) return;
                    const mergedMatch = mergedPoints.find(
                      (mp) =>
                        mp.segmentId === seg.id && mp.pointIndexInSegment === midIdx
                    );
                    setContextMenu({
                      kind: 'segment',
                      x: e.clientX,
                      y: e.clientY,
                      lat: pt.lat,
                      lon: pt.lon,
                      segmentId: seg.id,
                      pointIndex: midIdx,
                      pkMeters: mergedMatch?.cumDist,
                      ele: pt.ele,
                    });
                  }}
                />
              )}

              {sidebarTab === 'waypoints' && (
                <WaypointsPanel
                  waypoints={waypointsWithPk}
                  selectedWaypointId={selectedWaypointId}
                  editorMode={editorMode}
                  activeWaypointCategory={activeWaypointCategory}
                  snapWaypointsToTrack={snapWaypointsToTrack}
                  hasTrack={mergedPoints.length >= 2}
                  onActivatePlacement={(cat) => {
                    setActiveWaypointCategory(cat);
                    setEditorMode('place_waypoint');
                  }}
                  onCancelPlacement={() => setEditorMode('navigate')}
                  onToggleSnap={setSnapWaypointsToTrack}
                  onSelectWaypoint={(id) => setSelectedWaypointId(id)}
                  onFocusWaypoint={(wp) =>
                    setFocusTarget({
                      lat: wp.lat,
                      lon: wp.lon,
                      zoom: 16,
                      token: Date.now(),
                    })
                  }
                  onUpdateWaypoint={handleUpdateWaypoint}
                  onDeleteWaypoint={handleDeleteWaypoint}
                  onAutoDetectSignage={handleAutoDetectSignage}
                  onClearSignage={handleClearSignage}
                  onExportCsv={handleExportCsv}
                />
              )}

              {sidebarTab === 'display' && (
                <DisplayPanel
                  activeLayer={activeLayer}
                  unifiedColorView={unifiedColorView}
                  showKmMarkers={showKmMarkers}
                  kmInterval={kmInterval}
                  showDirectionArrows={showDirectionArrows}
                  showJunctions={showJunctions}
                  showSignage={showSignage}
                  showLogistics={showLogistics}
                  autoFetchPointElevation={autoFetchPointElevation}
                  onSelectLayer={setActiveLayer}
                  onToggleUnifiedColor={setUnifiedColorView}
                  onToggleKmMarkers={setShowKmMarkers}
                  onChangeKmInterval={setKmInterval}
                  onToggleDirectionArrows={setShowDirectionArrows}
                  onToggleJunctions={setShowJunctions}
                  onToggleSignage={setShowSignage}
                  onToggleLogistics={setShowLogistics}
                  onToggleAutoElevation={setAutoFetchPointElevation}
                />
              )}
            </div>
          </aside>
        )}

        {/* Map + Bottom Elevation Profile column */}
        <div className="flex-1 flex flex-col min-w-0 min-h-0 relative">
          <div className="flex-1 relative min-h-0">
            <RaceMap
              segments={segments}
              mergedPoints={mergedPoints}
              junctions={junctions}
              waypoints={waypointsWithPk}
              activeLayer={activeLayer}
              editorMode={editorMode}
              selectedSegmentId={selectedSegmentId}
              selectedWaypointId={selectedWaypointId}
              activeWaypointCategory={activeWaypointCategory}
              snapWaypointsToTrack={snapWaypointsToTrack}
              unifiedColorView={unifiedColorView}
              showKmMarkers={showKmMarkers}
              kmInterval={kmInterval}
              showDirectionArrows={showDirectionArrows}
              showJunctions={showJunctions}
              showSignage={showSignage}
              showLogistics={showLogistics}
              trimPreview={trimPreview}
              loopSplicePreview={loopSplicePreview}
              hoveredProfilePoint={hoveredProfilePoint}
              fitBoundsToken={fitBoundsToken}
              focusTarget={focusTarget}
              onSelectSegment={(id) => setSelectedSegmentId(id)}
              onSelectWaypoint={(id) => {
                setSelectedWaypointId(id);
                if (id) {
                  setSidebarOpen(true);
                  setSidebarTab('waypoints');
                }
              }}
              onMoveTrackPoint={handleMoveTrackPoint}
              onInsertTrackPoint={handleInsertTrackPoint}
              onDeleteTrackPoint={handleDeleteTrackPoint}
              onSplitSegmentAt={handleSplitSegmentAt}
              onTrimSegmentBefore={handleTrimSegmentBefore}
              onTrimSegmentAfter={handleTrimSegmentAfter}
              onAppendPoint={handleAppendPoint}
              onPlaceWaypoint={handlePlaceWaypoint}
              onMoveWaypoint={handleMoveWaypoint}
              onOpenContextMenu={setContextMenu}
              onOpenLoopSpliceFromJunction={(baseId, loopId) =>
                handleOpenLoopSplice(baseId, loopId)
              }
            />

            {/* Floating Left Map Toolbar */}
            <div className="absolute top-3 left-3 z-[460] flex flex-col gap-1.5">
              <div className="bg-white/95 backdrop-blur rounded-xl shadow-lg border border-slate-200 p-1 flex flex-col gap-0.5">
                {(
                  [
                    {
                      mode: 'navigate' as EditorMode,
                      icon: MousePointer2,
                      label: 'Navigation (Échap)',
                    },
                    {
                      mode: 'edit_points' as EditorMode,
                      icon: Pencil,
                      label: 'Éditer les points (déplacer / insérer / supprimer)',
                    },
                    {
                      mode: 'split_segment' as EditorMode,
                      icon: Scissors,
                      label: 'Couper une trace en deux',
                    },
                    {
                      mode: 'draw_points' as EditorMode,
                      icon: PlusCircle,
                      label: 'Prolonger / tracer des points',
                    },
                    {
                      mode: 'place_waypoint' as EditorMode,
                      icon: MapPin,
                      label: 'Placer signalétique / waypoint',
                    },
                  ] as const
                ).map(({ mode, icon: Icon, label }) => {
                  const active = editorMode === mode;
                  return (
                    <button
                      key={mode}
                      type="button"
                      onClick={() => {
                        setEditorMode(mode);
                        if (mode === 'place_waypoint') {
                          setSidebarOpen(true);
                          setSidebarTab('waypoints');
                        }
                      }}
                      className={`p-2 rounded-lg transition flex items-center justify-center ${
                        active
                          ? 'bg-teal-700 text-white shadow-xs'
                          : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                      }`}
                      title={label}
                    >
                      <Icon className="w-4 h-4" />
                    </button>
                  );
                })}
              </div>

              {/* Quick Map Controls */}
              <div className="bg-white/95 backdrop-blur rounded-xl shadow-lg border border-slate-200 p-1 flex flex-col gap-0.5 relative">
                <button
                  type="button"
                  onClick={() => setFitBoundsToken((t) => t + 1)}
                  className="p-2 rounded-lg text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                  title="Centrer sur tout le parcours"
                >
                  <Maximize2 className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setShowKmMarkers((v) => !v)}
                  className={`p-2 rounded-lg transition ${
                    showKmMarkers
                      ? 'bg-teal-50 text-teal-800'
                      : 'text-slate-500 hover:bg-slate-100'
                  }`}
                  title="Afficher / masquer les repères kilométriques"
                >
                  <Milestone className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setLayerQuickMenuOpen((v) => !v)}
                  className={`p-2 rounded-lg transition ${
                    layerQuickMenuOpen
                      ? 'bg-slate-800 text-white'
                      : 'text-slate-600 hover:bg-slate-100'
                  }`}
                  title="Changer le fond de carte"
                >
                  <Layers className="w-4 h-4" />
                </button>

                {layerQuickMenuOpen && (
                  <div className="absolute left-12 top-0 w-56 bg-white rounded-xl shadow-xl border border-slate-200 p-1.5 space-y-0.5 z-[500]">
                    <div className="px-2 py-1 text-[10px] font-bold uppercase text-slate-400">
                      Fond de carte gratuit
                    </div>
                    {(Object.keys(MAP_LAYERS) as MapLayerId[]).map((id) => (
                      <button
                        key={id}
                        type="button"
                        onClick={() => {
                          setActiveLayer(id);
                          setLayerQuickMenuOpen(false);
                        }}
                        className={`w-full text-left px-2.5 py-1.5 rounded-lg text-xs font-medium transition ${
                          activeLayer === id
                            ? 'bg-teal-700 text-white'
                            : 'text-slate-700 hover:bg-slate-100'
                        }`}
                      >
                        {MAP_LAYERS[id].name}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* Active layer pill (bottom-left of map) */}
            <div className="pointer-events-none absolute bottom-3 left-3 z-[440] bg-white/90 backdrop-blur border border-slate-200 rounded-full px-2.5 py-0.5 text-[11px] font-semibold text-slate-700 shadow-xs">
              {MAP_LAYERS[activeLayer].name}
            </div>
          </div>

          {/* Bottom Interactive Elevation Profile */}
          <ElevationProfile
            mergedPoints={mergedPoints}
            stats={stats}
            waypoints={waypointsWithPk}
            unifiedColorView={unifiedColorView}
            collapsed={profileCollapsed}
            onToggleCollapsed={() => setProfileCollapsed((c) => !c)}
            onHoverPoint={setHoveredProfilePoint}
            onClickPoint={(pt) => {
              if (editorMode === 'split_segment') {
                handleSplitSegmentAt(pt.segmentId, pt.pointIndexInSegment);
              } else {
                setFocusTarget({
                  lat: pt.lat,
                  lon: pt.lon,
                  zoom: 16,
                  token: Date.now(),
                });
              }
            }}
            onRequestElevations={handleEnrichAllElevations}
          />
        </div>
      </div>

      {/* Toast Stack */}
      <div className="fixed bottom-4 right-4 z-[1100] flex flex-col gap-2 pointer-events-none max-w-sm">
        {toasts.map((t) => (
          <div
            key={t.id}
            className={`px-3.5 py-2.5 rounded-xl shadow-lg text-xs font-medium border pointer-events-auto ${
              t.tone === 'success'
                ? 'bg-emerald-900 text-white border-emerald-700'
                : t.tone === 'error'
                ? 'bg-rose-900 text-white border-rose-700'
                : 'bg-slate-900 text-white border-slate-700'
            }`}
          >
            {t.text}
          </div>
        ))}
      </div>

      {/* Right-click Context Menu (Map / Segment / Vertex / Waypoint) */}
      <MapContextMenu
        menu={contextMenu}
        segments={segments}
        waypoints={waypointsWithPk}
        onClose={() => setContextMenu(null)}
        onEditSegmentPoints={(id) => {
          setSelectedSegmentId(id);
          setTrimPreview(null);
          setEditorMode('edit_points');
        }}
        onSplitSegmentAt={handleSplitSegmentAt}
        onTrimSegmentBefore={handleTrimSegmentBefore}
        onTrimSegmentAfter={handleTrimSegmentAfter}
        onDeleteTrackPoint={handleDeleteTrackPoint}
        onReverseSegment={handleReverseSegment}
        onDeleteSegment={handleDeleteSegment}
        onOpenLoopSplice={(segId) => handleOpenLoopSplice(null, segId)}
        onPlaceWaypointQuick={handlePlaceWaypointQuick}
        onAppendPoint={handleAppendPoint}
        onRouteExtendTo={handleRouteExtendTo}
        onFitBounds={() => setFitBoundsToken((t) => t + 1)}
        onEditWaypoint={(wpId) => {
          setSelectedWaypointId(wpId);
          setSidebarOpen(true);
          setSidebarTab('waypoints');
        }}
        onChangeWaypointCategory={(wpId, cat) => {
          pushHistory();
          handleUpdateWaypoint(wpId, { category: cat });
        }}
        onDuplicateWaypoint={handleDuplicateWaypoint}
        onDeleteWaypoint={handleDeleteWaypoint}
      />

      {/* Loop / Detour Splice Panel (floating so map stays visible) */}
      <LoopSpliceModal
        isOpen={loopSpliceModal.open}
        segments={segments}
        initialBaseId={loopSpliceModal.baseId}
        initialLoopId={loopSpliceModal.loopId}
        onClose={() =>
          setLoopSpliceModal({ open: false, baseId: null, loopId: null })
        }
        onPreviewChange={setLoopSplicePreview}
        onApply={handleApplyLoopSplice}
      />

      {/* Export Modal */}
      <ExportModal
        isOpen={exportModalOpen}
        courseName={courseName}
        segments={segments}
        waypoints={waypointsWithPk}
        stats={stats}
        onClose={() => setExportModalOpen(false)}
        onExportGpx={handleExportGpx}
        onExportCsv={handleExportCsv}
      />
    </div>
  );
}
