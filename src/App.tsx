import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Download,
  HardDrive,
  Layers,
  Map as MapIcon,
  MapPin,
  Maximize2,
  Milestone,
  MousePointer2,
  PanelLeftClose,
  PanelLeftOpen,
  Pencil,
  Play,
  PlusCircle,
  Printer,
  Redo2,
  Route,
  Scissors,
  Settings,
  ShieldCheck,
  SlidersHorizontal,
  Undo2,
  Upload,
} from 'lucide-react';
import {
  AppSettings,
  CourseLayer,
  EditorMode,
  ExportOptions,
  JunctionInfo,
  LoopSplicePreview,
  MapContextMenuState,
  MapLayerId,
  MarshalOptimizationStats,
  MergedPoint,
  ProjectStateSnapshot,
  RaceWaypoint,
  RouteProfile,
  SavedProjectRecord,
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
  formatDistance,
  simplifyTrackPoints,
  snapToMergedTrack,
  uid,
} from './utils/geometry';
import {
  analyzeCourseOverlaps,
  computeTrackBearingsNear,
  generateIntersectionsAndMarshals,
  optimizeAndRenumberMarshals,
} from './utils/intersectionsAndMarshals';
import {
  downloadTextFile,
  generateGpxXml,
  generateRoadbookCsv,
  parseGpxXml,
} from './utils/gpxIO';
import {
  fetchAutoRoute,
  fetchElevationsBatch,
  fetchOsmIntersections,
  fetchSingleElevation,
} from './utils/freeApis';
import { createDemoProject } from './utils/demoData';
import {
  DEFAULT_APP_SETTINGS,
  deleteSavedProject,
  listSavedProjects,
  loadAutoWorkspace,
  loadSettings,
  saveAutoWorkspace,
  saveNamedProject,
  saveSettings,
} from './utils/storage';
import {
  COURSE_COLORS,
  MAP_LAYERS,
  SEGMENT_COLORS,
  WAYPOINT_META,
} from './utils/waypointMeta';
import { RaceMap } from './components/RaceMap';
import { CoursesPanel } from './components/CoursesPanel';
import { SegmentsPanel } from './components/SegmentsPanel';
import {
  AutoGenTriggerParams,
  WaypointsPanel,
} from './components/WaypointsPanel';
import { DisplayPanel } from './components/DisplayPanel';
import { ElevationProfile } from './components/ElevationProfile';
import { ExportModal } from './components/ExportModal';
import { LoopSpliceModal } from './components/LoopSpliceModal';
import { MapContextMenu } from './components/MapContextMenu';
import { MarshalsWorkspace } from './components/MarshalsWorkspace';
import { PdfPrintModal } from './components/PdfPrintModal';
import { ProjectsSettingsModal } from './components/ProjectsSettingsModal';

type SidebarTab = 'courses' | 'segments' | 'waypoints' | 'display';
type MainView = 'map' | 'marshals';

interface ToastMsg {
  id: string;
  text: string;
  tone: 'info' | 'success' | 'error';
}

const MAX_HISTORY = 40;

function createInitialCourse(): CourseLayer {
  return {
    id: uid('course'),
    name: 'Parcours principal',
    color: COURSE_COLORS[2],
    visible: true,
    segments: [],
  };
}

export default function App() {
  const initialCourse = useMemo(() => createInitialCourse(), []);

  // Core multi-course project state
  const [courseName, setCourseName] = useState('Nouvel événement course');
  const [courses, setCourses] = useState<CourseLayer[]>([initialCourse]);
  const [activeCourseId, setActiveCourseId] = useState<string>(initialCourse.id);
  const [waypoints, setWaypoints] = useState<RaceWaypoint[]>([]);

  // Active course derived helpers
  const activeCourse = useMemo(
    () => courses.find((c) => c.id === activeCourseId) ?? courses[0],
    [courses, activeCourseId]
  );
  const segments = activeCourse?.segments ?? [];

  const setSegments = useCallback(
    (updater: TrackSegment[] | ((prev: TrackSegment[]) => TrackSegment[])) => {
      setCourses((prevCourses) =>
        prevCourses.map((c) => {
          if (c.id !== (activeCourse?.id ?? activeCourseId)) return c;
          const nextSegs =
            typeof updater === 'function' ? updater(c.segments) : updater;
          return { ...c, segments: nextSegs };
        })
      );
    },
    [activeCourse?.id, activeCourseId]
  );

  // Undo / Redo stacks
  const [past, setPast] = useState<ProjectStateSnapshot[]>([]);
  const [future, setFuture] = useState<ProjectStateSnapshot[]>([]);

  // UI & Map states (initialized from persisted settings!)
  const [settings, setSettings] = useState<AppSettings>(() => loadSettings());
  const [mainView, setMainView] = useState<MainView>('map');
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [sidebarTab, setSidebarTab] = useState<SidebarTab>('courses');
  const [editorMode, setEditorMode] = useState<EditorMode>('navigate');
  const [selectedSegmentId, setSelectedSegmentId] = useState<string | null>(null);
  const [selectedWaypointId, setSelectedWaypointId] = useState<string | null>(null);
  const [activeWaypointCategory, setActiveWaypointCategory] =
    useState<WaypointCategory>('sign_right');
  const [profileCollapsed, setProfileCollapsed] = useState(false);

  // Derived persistent preferences helpers
  const activeLayer = settings.activeLayer;
  const routeProfile = settings.routeProfile;
  const unifiedColorView = settings.unifiedColorView;
  const highlightOverlaps = settings.highlightOverlaps;
  const showKmMarkers = settings.showKmMarkers;
  const kmInterval = settings.kmInterval;
  const showDirectionArrows = settings.showDirectionArrows;
  const showJunctions = settings.showJunctions;
  const showSignage = settings.showSignage;
  const showLogistics = settings.showLogistics;
  const autoFetchPointElevation = settings.autoFetchPointElevation;
  const snapWaypointsToTrack = settings.snapWaypointsToTrack;

  const updateSettings = useCallback((patch: Partial<AppSettings>) => {
    setSettings((prev) => ({ ...prev, ...patch }));
  }, []);

  const setActiveLayer = (v: MapLayerId) => updateSettings({ activeLayer: v });
  const setRouteProfile = (v: RouteProfile) => updateSettings({ routeProfile: v });
  const setUnifiedColorView = (v: boolean) => updateSettings({ unifiedColorView: v });
  const setHighlightOverlaps = (v: boolean) => updateSettings({ highlightOverlaps: v });
  const setShowKmMarkers = (v: boolean | ((p: boolean) => boolean)) =>
    setSettings((prev) => ({
      ...prev,
      showKmMarkers: typeof v === 'function' ? v(prev.showKmMarkers) : v,
    }));
  const setKmInterval = (v: number) => updateSettings({ kmInterval: v });
  const setShowDirectionArrows = (v: boolean) =>
    updateSettings({ showDirectionArrows: v });
  const setShowJunctions = (v: boolean) => updateSettings({ showJunctions: v });
  const setShowSignage = (v: boolean) => updateSettings({ showSignage: v });
  const setShowLogistics = (v: boolean) => updateSettings({ showLogistics: v });
  const setAutoFetchPointElevation = (v: boolean) =>
    updateSettings({ autoFetchPointElevation: v });
  const setSnapWaypointsToTrack = (v: boolean) =>
    updateSettings({ snapWaypointsToTrack: v });

  // Local projects & auto-save state
  const [savedProjects, setSavedProjects] = useState<SavedProjectRecord[]>([]);
  const [lastAutoSaveAt, setLastAutoSaveAt] = useState<string | null>(null);
  const [workspaceHydrated, setWorkspaceHydrated] = useState(false);

  // Modals (PDF / Print & Projects / Settings)
  const [pdfModal, setPdfModal] = useState<{
    open: boolean;
    tab: 'map' | 'marshals';
    marshalIds?: string[];
    marshalColorMode: 'color' | 'bw';
  }>({ open: false, tab: 'map', marshalColorMode: 'color' });
  const [projectsModal, setProjectsModal] = useState<{
    open: boolean;
    tab: 'projects' | 'settings';
  }>({ open: false, tab: 'projects' });

  // Interactive transient state
  const [trimPreview, setTrimPreview] = useState<TrimPreview | null>(null);
  const [loopSplicePreview, setLoopSplicePreview] =
    useState<LoopSplicePreview | null>(null);
  const [loopSpliceModal, setLoopSpliceModal] = useState<{
    open: boolean;
    baseId: string | null;
    loopId: string | null;
  }>({ open: false, baseId: null, loopId: null });
  const [contextMenu, setContextMenu] = useState<MapContextMenuState | null>(null);
  const [hoveredProfilePoint, setHoveredProfilePoint] =
    useState<MergedPoint | null>(null);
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
  const [isGeneratingAuto, setIsGeneratingAuto] = useState(false);
  const [autoPanelOpen, setAutoPanelOpen] = useState(false);
  const [lastOptStats, setLastOptStats] =
    useState<MarshalOptimizationStats | null>(null);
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
    }, 4500);
  }, []);

  // Persist AppSettings immediately on change
  useEffect(() => {
    saveSettings(settings);
  }, [settings]);

  // Restore auto-saved workspace & list of saved browser projects on boot
  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        const [restored, projects] = await Promise.all([
          loadAutoWorkspace(),
          listSavedProjects(),
        ]);
        if (!mounted) return;
        setSavedProjects(projects);
        if (restored && Array.isArray(restored.courses) && restored.courses.length > 0) {
          const hasData =
            restored.courses.some((c) => c.segments.length > 0) ||
            (restored.waypoints?.length ?? 0) > 0;
          if (hasData) {
            setCourseName(restored.courseName || 'Nouvel événement course');
            setCourses(restored.courses);
            setActiveCourseId(restored.activeCourseId || restored.courses[0].id);
            setWaypoints(Array.isArray(restored.waypoints) ? restored.waypoints : []);
            setFitBoundsToken((t) => t + 1);
            setLastAutoSaveAt(
              new Date().toLocaleTimeString('fr-FR', {
                hour: '2-digit',
                minute: '2-digit',
              })
            );
          }
        }
      } finally {
        if (mounted) setWorkspaceHydrated(true);
      }
    })();
    return () => {
      mounted = false;
    };
  }, []);

  // Auto-save full workspace to IndexedDB (debounced 650ms)
  useEffect(() => {
    if (!workspaceHydrated) return;
    const timer = setTimeout(() => {
      const snap: ProjectStateSnapshot = {
        courseName,
        courses,
        activeCourseId,
        waypoints,
        settings,
      };
      saveAutoWorkspace(snap).then(() => {
        setLastAutoSaveAt(
          new Date().toLocaleTimeString('fr-FR', {
            hour: '2-digit',
            minute: '2-digit',
            second: '2-digit',
          })
        );
      });
    }, 650);
    return () => clearTimeout(timer);
  }, [workspaceHydrated, courseName, courses, activeCourseId, waypoints, settings]);

  // Push current state snapshot to history before mutating
  const pushHistory = useCallback(() => {
    setPast((prev) => [
      ...prev.slice(-(MAX_HISTORY - 1)),
      { courseName, courses, activeCourseId, waypoints },
    ]);
    setFuture([]);
  }, [courseName, courses, activeCourseId, waypoints]);

  const handleUndo = useCallback(() => {
    setPast((prev) => {
      if (prev.length === 0) return prev;
      const previous = prev[prev.length - 1];
      setFuture((f) => [
        { courseName, courses, activeCourseId, waypoints },
        ...f.slice(0, MAX_HISTORY - 1),
      ]);
      setCourseName(previous.courseName);
      setCourses(previous.courses);
      setActiveCourseId(previous.activeCourseId);
      setWaypoints(previous.waypoints);
      setTrimPreview(null);
      return prev.slice(0, -1);
    });
  }, [courseName, courses, activeCourseId, waypoints]);

  const handleRedo = useCallback(() => {
    setFuture((prev) => {
      if (prev.length === 0) return prev;
      const next = prev[0];
      setPast((p) => [
        ...p.slice(-(MAX_HISTORY - 1)),
        { courseName, courses, activeCourseId, waypoints },
      ]);
      setCourseName(next.courseName);
      setCourses(next.courses);
      setActiveCourseId(next.activeCourseId);
      setWaypoints(next.waypoints);
      setTrimPreview(null);
      return prev.slice(1);
    });
  }, [courseName, courses, activeCourseId, waypoints]);

  // Keyboard shortcuts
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

  // Build merged track for active course + overlap analysis across all visible courses
  const { mergedPoints, junctions, stats } = useMemo(
    () => buildMergedTrack(segments),
    [segments]
  );

  const overlapAnalysis = useMemo(
    () => analyzeCourseOverlaps(courses, 28),
    [courses]
  );

  // Compute live PK for waypoints relative to their owning course (or active course)
  const courseMergedMap = useMemo(() => {
    const m = new Map<string, MergedPoint[]>();
    for (const c of courses) {
      m.set(c.id, buildMergedTrack(c.segments).mergedPoints);
    }
    return m;
  }, [courses]);

  const waypointsWithPk = useMemo(() => {
    return waypoints.map((wp) => {
      const refPts =
        (wp.courseId ? courseMergedMap.get(wp.courseId) : undefined) ?? mergedPoints;
      if (!refPts || refPts.length === 0) return wp;

      const pkMeters = computeWaypointPk(wp, refPts) ?? wp.pkMeters;

      // Dynamically orient all directional signage arrows along the true course direction!
      const isDirectionalSign =
        wp.category === 'sign_left' ||
        wp.category === 'sign_right' ||
        wp.category === 'sign_straight' ||
        wp.category === 'sign_uturn';

      if (!isDirectionalSign) {
        return { ...wp, pkMeters };
      }

      const trackB = computeTrackBearingsNear(wp.lat, wp.lon, refPts, 180);
      if (!trackB) {
        return { ...wp, pkMeters };
      }

      let incomingBearingDeg = trackB.incomingDeg;
      let outgoingBearingDeg = trackB.outgoingDeg;

      if (wp.category === 'sign_straight') {
        incomingBearingDeg = trackB.incomingDeg;
        outgoingBearingDeg = trackB.outgoingDeg;
      } else if (wp.category === 'sign_uturn') {
        incomingBearingDeg = trackB.incomingDeg;
        outgoingBearingDeg = (trackB.incomingDeg + 180) % 360;
      } else if (wp.category === 'sign_left') {
        // Use true track turn if the course turns left here, else 90° left relative to course heading
        if (trackB.turnDeg <= -18) {
          incomingBearingDeg = trackB.incomingDeg;
          outgoingBearingDeg = trackB.outgoingDeg;
        } else {
          incomingBearingDeg = trackB.incomingDeg;
          outgoingBearingDeg = (trackB.incomingDeg - 90 + 360) % 360;
        }
      } else if (wp.category === 'sign_right') {
        if (trackB.turnDeg >= 18) {
          incomingBearingDeg = trackB.incomingDeg;
          outgoingBearingDeg = trackB.outgoingDeg;
        } else {
          incomingBearingDeg = trackB.incomingDeg;
          outgoingBearingDeg = (trackB.incomingDeg + 90) % 360;
        }
      }

      return {
        ...wp,
        pkMeters,
        incomingBearingDeg,
        outgoingBearingDeg,
      };
    });
  }, [waypoints, courseMergedMap, mergedPoints]);

  // === Course Layer Management (v01) ===
  const handleSelectCourse = (id: string) => {
    setActiveCourseId(id);
    const target = courses.find((c) => c.id === id);
    setSelectedSegmentId(target?.segments[0]?.id ?? null);
    setTrimPreview(null);
  };

  const handleAddCourse = (presetName?: string) => {
    pushHistory();
    const newCourse: CourseLayer = {
      id: uid('course'),
      name: presetName ?? `Parcours ${courses.length + 1}`,
      color: COURSE_COLORS[courses.length % COURSE_COLORS.length],
      visible: true,
      segments: [],
    };
    setCourses((prev) => [...prev, newCourse]);
    setActiveCourseId(newCourse.id);
    setSelectedSegmentId(null);
    showToast(`Calque "${newCourse.name}" créé.`, 'success');
  };

  const handleRenameCourse = (id: string, name: string) => {
    pushHistory();
    setCourses((prev) => prev.map((c) => (c.id === id ? { ...c, name } : c)));
  };

  const handleChangeCourseColor = (id: string, color: string) => {
    pushHistory();
    setCourses((prev) => prev.map((c) => (c.id === id ? { ...c, color } : c)));
    // Sync color of all arrows belonging to this course!
    setWaypoints((prev) =>
      prev.map((w) => (w.courseId === id ? { ...w, courseColor: color } : w))
    );
  };

  const handleToggleCourseVisibility = (id: string) => {
    setCourses((prev) =>
      prev.map((c) => (c.id === id ? { ...c, visible: !c.visible } : c))
    );
  };

  const handleDuplicateCourse = (id: string) => {
    const src = courses.find((c) => c.id === id);
    if (!src) return;
    pushHistory();
    const copy: CourseLayer = {
      id: uid('course'),
      name: `${src.name} (copie)`,
      color: COURSE_COLORS[courses.length % COURSE_COLORS.length],
      visible: true,
      segments: src.segments.map((s) => ({
        ...s,
        id: uid('seg'),
        points: s.points.map((p) => ({ ...p, id: uid('pt') })),
      })),
    };
    setCourses((prev) => [...prev, copy]);
    setActiveCourseId(copy.id);
    showToast(`Calque "${copy.name}" dupliqué.`, 'info');
  };

  const handleDeleteCourse = (id: string) => {
    if (courses.length <= 1) return;
    pushHistory();
    const remaining = courses.filter((c) => c.id !== id);
    setCourses(remaining);
    if (activeCourseId === id) {
      setActiveCourseId(remaining[0].id);
      setSelectedSegmentId(remaining[0].segments[0]?.id ?? null);
    }
    // Clean up course-exclusive arrows
    setWaypoints((prev) => prev.filter((w) => w.courseId !== id));
  };

  const handleZoomCourse = (id: string) => {
    const c = courses.find((x) => x.id === id);
    const pts = c?.segments.flatMap((s) => (s.visible ? s.points : [])) ?? [];
    if (pts.length === 0) return;
    const mid = pts[Math.floor(pts.length / 2)];
    setFocusTarget({ lat: mid.lat, lon: mid.lon, zoom: 14, token: Date.now() });
  };

  // === Import GPX into active course OR as new course layer ===
  const handleImportFilesIntoCourse = useCallback(
    async (targetCourseId: string, files: FileList | File[]) => {
      const fileArr = Array.from(files).filter((f) =>
        f.name.toLowerCase().endsWith('.gpx')
      );
      if (fileArr.length === 0) {
        showToast('Veuillez sélectionner des fichiers au format .gpx', 'error');
        return;
      }

      const target = courses.find((c) => c.id === targetCourseId);
      const newSegments: TrackSegment[] = [];
      const newWaypoints: RaceWaypoint[] = [];
      let colorOffset = target?.segments.length ?? 0;

      for (const file of fileArr) {
        try {
          const text = await file.text();
          const parsed = parseGpxXml(text, file.name, colorOffset);
          newSegments.push(...parsed.segments);
          newWaypoints.push(
            ...parsed.waypoints.map((w) => ({
              ...w,
              courseId:
                WAYPOINT_META[w.category].group === 'signage'
                  ? targetCourseId
                  : w.courseId,
              courseColor:
                WAYPOINT_META[w.category].group === 'signage'
                  ? target?.color
                  : w.courseColor,
            }))
          );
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
        setCourses((prev) =>
          prev.map((c) =>
            c.id === targetCourseId
              ? { ...c, visible: true, segments: [...c.segments, ...newSegments] }
              : c
          )
        );
        setWaypoints((prev) => [...prev, ...newWaypoints]);
        setActiveCourseId(targetCourseId);
        if (newSegments.length > 0) {
          setSelectedSegmentId(newSegments[0].id);
        }
        setFitBoundsToken((t) => t + 1);
        showToast(
          `Importé dans "${target?.name ?? 'Parcours'}" : ${newSegments.length} trace(s) et ${newWaypoints.length} waypoint(s).`,
          'success'
        );
      }
    },
    [courses, pushHistory, showToast]
  );

  const handleImportFiles = useCallback(
    (files: FileList | File[]) => {
      if (!activeCourse) return;
      handleImportFilesIntoCourse(activeCourse.id, files);
    },
    [activeCourse, handleImportFilesIntoCourse]
  );

  const handleImportGpxAsNewCourse = useCallback(
    async (files: FileList | File[]) => {
      const fileArr = Array.from(files).filter((f) =>
        f.name.toLowerCase().endsWith('.gpx')
      );
      if (fileArr.length === 0) {
        showToast('Veuillez sélectionner des fichiers .gpx', 'error');
        return;
      }

      const createdCourses: CourseLayer[] = [];
      const createdWpts: RaceWaypoint[] = [];
      let idx = courses.length;

      for (const file of fileArr) {
        try {
          const text = await file.text();
          const parsed = parseGpxXml(text, file.name, 0);
          const color = COURSE_COLORS[idx % COURSE_COLORS.length];
          const cId = uid('course');
          const cleanName = file.name.replace(/\.gpx$/i, '');
          createdCourses.push({
            id: cId,
            name: cleanName,
            color,
            visible: true,
            segments: parsed.segments.map((s) => ({ ...s, color })),
          });
          createdWpts.push(
            ...parsed.waypoints.map((w) => ({
              ...w,
              courseId:
                WAYPOINT_META[w.category].group === 'signage' ? cId : undefined,
              courseColor:
                WAYPOINT_META[w.category].group === 'signage' ? color : undefined,
            }))
          );
          idx++;
        } catch (err) {
          showToast(
            err instanceof Error ? err.message : `Erreur lecture ${file.name}`,
            'error'
          );
        }
      }

      if (createdCourses.length > 0) {
        pushHistory();
        // If current sole course is completely empty, replace it cleanly
        const replaceEmptyDefault =
          courses.length === 1 && courses[0].segments.length === 0;
        setCourses((prev) =>
          replaceEmptyDefault ? createdCourses : [...prev, ...createdCourses]
        );
        setWaypoints((prev) => [...prev, ...createdWpts]);
        setActiveCourseId(createdCourses[createdCourses.length - 1].id);
        setSelectedSegmentId(
          createdCourses[createdCourses.length - 1].segments[0]?.id ?? null
        );
        setFitBoundsToken((t) => t + 1);
        showToast(
          `${createdCourses.length} nouveau(x) calque(s) de parcours importé(s).`,
          'success'
        );
      }
    },
    [courses, pushHistory, showToast]
  );

  // Load Demo Project (v01 3-course Annecy demo!)
  const handleLoadDemo = () => {
    pushHistory();
    const demo = createDemoProject();
    setCourseName(demo.courseName);
    setCourses(demo.courses);
    setActiveCourseId(demo.activeCourseId);
    setWaypoints(demo.waypoints);
    const active = demo.courses.find((c) => c.id === demo.activeCourseId);
    setSelectedSegmentId(active?.segments[0]?.id ?? null);
    setSelectedWaypointId(null);
    setTrimPreview(null);
    setLastOptStats(null);
    setHighlightOverlaps(true);
    setEditorMode('navigate');
    setSidebarTab('courses');
    setFitBoundsToken((t) => t + 1);
    showToast(
      'Démo multi-courses (5 km / 10 km / 25 km) chargée ! Cliquez sur « Flèches par couleur & signaleurs optimisés » pour tester v01.',
      'success'
    );
  };

  // === Segment operations (active course) ===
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
      name: activeCourse?.name || 'Trace fusionnée',
      color: activeCourse?.color || '#0f766e',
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
        // ignore
      }
    },
    [autoFetchPointElevation, setSegments]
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
        color: activeCourse?.color ?? SEGMENT_COLORS[0],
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

  // === Bulk Elevation Enrichment ===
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

  // === Waypoints, Colored Signage & Numbered Marshals ===
  const nextMarshalNumber = useMemo(() => {
    const nums = waypoints
      .filter((w) => w.category === 'marshal' && w.marshalNumber !== undefined)
      .map((w) => w.marshalNumber!);
    return nums.length > 0 ? Math.max(...nums) + 1 : 1;
  }, [waypoints]);

  const placeWaypointInternal = async (
    category: WaypointCategory,
    rawLat: number,
    rawLon: number,
    announceToast = false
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
    const isSignage = meta.group === 'signage';
    const isMarshal = category === 'marshal';
    const pkSuffix =
      pkMeters !== undefined ? ` (PK ${(pkMeters / 1000).toFixed(2)})` : '';
    const wpId = uid('wpt');

    const newWp: RaceWaypoint = {
      id: wpId,
      lat,
      lon,
      ele,
      category,
      name: isMarshal
        ? `Poste S${nextMarshalNumber}${activeCourse ? ` — ${activeCourse.name}` : ''}${pkSuffix}`
        : isSignage && activeCourse && courses.length >= 2
        ? `${activeCourse.name} — ${meta.shortLabel}${pkSuffix}`
        : `${meta.defaultName}${pkSuffix}`,
      desc: '',
      pkMeters,
      courseId: isSignage ? activeCourse?.id : undefined,
      courseColor: isSignage ? activeCourse?.color : undefined,
      marshalNumber: isMarshal ? nextMarshalNumber : undefined,
      riskLevel: isMarshal ? 'medium' : undefined,
      coveredCourseIds: isMarshal && activeCourse ? [activeCourse.id] : undefined,
    };

    pushHistory();
    setWaypoints((prev) => [...prev, newWp]);
    setSelectedWaypointId(wpId);
    if (announceToast) {
      showToast(`${newWp.name} ajouté.`, 'success');
    }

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

  const handlePlaceWaypoint = (lat: number, lon: number) =>
    placeWaypointInternal(activeWaypointCategory, lat, lon, false);

  const handlePlaceWaypointQuick = (
    category: WaypointCategory,
    lat: number,
    lon: number
  ) => placeWaypointInternal(category, lat, lon, true);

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
    const isMarshal = wp.category === 'marshal';
    const copy: RaceWaypoint = {
      ...wp,
      id: uid('wpt'),
      marshalNumber: isMarshal ? nextMarshalNumber : wp.marshalNumber,
      name: isMarshal ? `Poste S${nextMarshalNumber}` : `${wp.name} (copie)`,
      lat: wp.lat + 0.00015,
      lon: wp.lon + 0.00015,
    };
    setWaypoints((prev) => [...prev, copy]);
    setSelectedWaypointId(copy.id);
    showToast('Waypoint dupliqué.', 'info');
  };

  // === v01 Auto-Intersections Arrows + Risk-Based Numbered Marshal Optimization ===
  const handleGenerateAutoSignageAndMarshals = async (
    params: AutoGenTriggerParams
  ) => {
    const visiblePoints = courses
      .filter((c) =>
        params.scope === 'active_only' ? c.id === activeCourseId : c.visible
      )
      .flatMap((c) => c.segments.flatMap((s) => (s.visible ? s.points : [])));

    if (visiblePoints.length < 3) {
      showToast('Importez au moins une trace avant de lancer la détection.', 'info');
      return;
    }

    setIsGeneratingAuto(true);
    try {
      let osmNodes: Awaited<ReturnType<typeof fetchOsmIntersections>> = [];
      if (params.useOsmIntersections) {
        showToast('Interrogation des intersections OpenStreetMap…', 'info');
        try {
          osmNodes = await fetchOsmIntersections(visiblePoints);
        } catch {
          osmNodes = [];
        }
      }

      const { arrows, marshals, stats: optStats } =
        generateIntersectionsAndMarshals(courses, osmNodes, overlapAnalysis, {
          generateArrows: params.generateArrows,
          generateMarshals: params.generateMarshals,
          optimizeMarshals: params.optimizeMarshals,
          includeStraightAtIntersections: params.includeStraightAtIntersections,
          turnAngleThreshold: params.turnAngleThreshold,
          minArrowSpacingMeters: params.minArrowSpacingMeters,
          marshalClusterRadiusMeters: params.marshalClusterRadiusMeters,
          scope: params.scope,
          activeCourseId,
        });

      pushHistory();
      setWaypoints((prev) => {
        // Keep all manual waypoints; replace only previous autoGenerated ones matching requested types
        const kept = prev.filter((w) => {
          if (!w.autoGenerated) return true;
          const isSign = WAYPOINT_META[w.category].group === 'signage';
          if (params.generateArrows && isSign) return false;
          if (params.generateMarshals && w.category === 'marshal') return false;
          return true;
        });
        return [...kept, ...arrows, ...marshals];
      });

      setLastOptStats(optStats);
      setSidebarTab('waypoints');
      setAutoPanelOpen(true);

      const savedPart =
        optStats.savedMarshals > 0
          ? ` (${optStats.savedMarshals} signaleur(s) économisé(s) par mutualisation !)`
          : '';
      showToast(
        `Généré : ${optStats.arrowsGenerated} flèche(s) colorée(s) et ${optStats.optimizedPostsCount} poste(s) signaleur S1–S${optStats.optimizedPostsCount}${savedPart}`,
        'success'
      );
    } finally {
      setIsGeneratingAuto(false);
    }
  };

  const handleOptimizeExistingMarshals = (radiusMeters: number) => {
    const { waypoints: updated, saved } = optimizeAndRenumberMarshals(
      waypoints,
      courses,
      activeCourseId,
      radiusMeters
    );
    pushHistory();
    setWaypoints(updated);
    const totalMarshals = updated.filter((w) => w.category === 'marshal').length;
    showToast(
      saved > 0
        ? `Signaleurs optimisés : ${saved} poste(s) mutualisé(s), renumérotés S1–S${totalMarshals}.`
        : `Postes signaleurs renumérotés S1–S${totalMarshals} dans l'ordre du parcours.`,
      'success'
    );
  };

  const handleClearAutoGenerated = () => {
    pushHistory();
    setWaypoints((prev) => prev.filter((w) => !w.autoGenerated));
    setLastOptStats(null);
    showToast('Flèches et signaleurs générés automatiquement effacés.', 'info');
  };

  // Right-click on map: auto-route extend
  const handleRouteExtendTo = async (
    lat: number,
    lon: number,
    profile: RouteProfile
  ) => {
    const targetSeg =
      segments.find(
        (s) => s.id === selectedSegmentId && s.visible && s.points.length > 0
      ) || segments.filter((s) => s.visible && s.points.length > 0).slice(-1)[0];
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

  // === Loop / Detour Splicing ===
  const handleOpenLoopSplice = (baseId: string | null, loopId: string | null) => {
    const valid = segments.filter((s) => s.points.length >= 2);
    if (valid.length < 2) {
      showToast('Importez au moins 2 traces dans ce calque pour insérer une boucle.', 'info');
      return;
    }

    let resolvedBase = baseId;
    let resolvedLoop = loopId;

    if (!resolvedBase && resolvedLoop) {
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

  // === Export GPX, CSV & Project JSON ===
  const handleExportGpx = (options: ExportOptions) => {
    const xml = generateGpxXml(segments, waypointsWithPk, options, courses);
    const safeName = (options.courseName || 'parcours')
      .toLowerCase()
      .replace(/[^a-z0-9àâéèêëîïôùûç_-]+/gi, '_')
      .replace(/^_+|_+$/g, '');
    downloadTextFile(xml, `${safeName || 'parcours'}.gpx`, 'application/gpx+xml');
    showToast(`Fichier ${safeName || 'parcours'}.gpx téléchargé !`, 'success');
  };

  const handleExportCsv = () => {
    const csv = generateRoadbookCsv(waypointsWithPk, courseName, courses);
    const safeName = (courseName || 'roadbook')
      .toLowerCase()
      .replace(/[^a-z0-9àâéèêëîïôùûç_-]+/gi, '_')
      .replace(/^_+|_+$/g, '');
    downloadTextFile(
      csv,
      `${safeName || 'roadbook'}_balisage_signaleurs.csv`,
      'text/csv;charset=utf-8'
    );
    showToast('Roadbook / Plan signaleurs (.CSV) téléchargé !', 'success');
  };

  const handleSaveProjectJson = () => {
    const snapshot: ProjectStateSnapshot = {
      courseName,
      courses,
      activeCourseId,
      waypoints: waypointsWithPk,
      settings,
    };
    const safeName = (courseName || 'projet_course')
      .toLowerCase()
      .replace(/[^a-z0-9_-]+/gi, '_');
    downloadTextFile(
      JSON.stringify(snapshot, null, 2),
      `${safeName}.tracecourse.json`,
      'application/json'
    );
    showToast('Projet multi-calques + paramètres sauvegardé (.json).', 'success');
  };

  const handleSaveProjectToBrowser = async () => {
    const snapshot: ProjectStateSnapshot = {
      courseName,
      courses,
      activeCourseId,
      waypoints: waypointsWithPk,
      settings,
    };
    const existing = savedProjects.find(
      (p) => p.name.toLowerCase() === (courseName.trim() || 'projet sans nom').toLowerCase()
    );
    await saveNamedProject(snapshot, existing?.id);
    const updatedList = await listSavedProjects();
    setSavedProjects(updatedList);
    showToast(`Projet "${courseName}" enregistré dans le navigateur.`, 'success');
  };

  const handleLoadProjectFromBrowser = (record: SavedProjectRecord) => {
    pushHistory();
    const snap = record.snapshot;
    setCourseName(snap.courseName || record.name);
    setCourses(snap.courses);
    setActiveCourseId(snap.activeCourseId || snap.courses[0]?.id || activeCourseId);
    setWaypoints(Array.isArray(snap.waypoints) ? snap.waypoints : []);
    if (snap.settings) {
      updateSettings(snap.settings);
    }
    setFitBoundsToken((t) => t + 1);
    showToast(`Projet "${record.name}" ouvert.`, 'success');
  };

  const handleDeleteProjectFromBrowser = async (id: string) => {
    await deleteSavedProject(id);
    setSavedProjects(await listSavedProjects());
    showToast('Projet local supprimé.', 'info');
  };

  const handleLoadProjectJson = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = '';
    try {
      const parsed = JSON.parse(await file.text()) as ProjectStateSnapshot;
      pushHistory();
      setCourseName(parsed.courseName || 'Parcours importé');

      if (Array.isArray(parsed.courses) && parsed.courses.length > 0) {
        setCourses(parsed.courses);
        setActiveCourseId(parsed.activeCourseId || parsed.courses[0].id);
        setSelectedSegmentId(parsed.courses[0].segments[0]?.id ?? null);
      } else if (Array.isArray(parsed.segments)) {
        // Backward compatibility with v00 project JSON
        const migrated: CourseLayer = {
          id: uid('course'),
          name: parsed.courseName || 'Parcours principal',
          color: COURSE_COLORS[2],
          visible: true,
          segments: parsed.segments,
        };
        setCourses([migrated]);
        setActiveCourseId(migrated.id);
        setSelectedSegmentId(parsed.segments[0]?.id ?? null);
      } else {
        throw new Error('Format de projet invalide');
      }

      if (parsed.settings) {
        updateSettings(parsed.settings);
      }
      setWaypoints(Array.isArray(parsed.waypoints) ? parsed.waypoints : []);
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
  const anyTrackExists = courses.some((c) =>
    c.segments.some((s) => s.points.length >= 2)
  );
  const marshalCount = waypoints.filter((w) => w.category === 'marshal').length;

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
              Les traces seront ajoutées au calque actif ({activeCourse?.name})
            </div>
          </div>
        </div>
      )}

      {/* === TOP BAR === */}
      <header className="h-[52px] shrink-0 bg-white border-b border-slate-200 px-3 flex items-center justify-between gap-2 z-[500] shadow-2xs">
        {/* Left: Brand + Event Name */}
        <div className="flex items-center gap-2 min-w-0">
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
              <div className="text-xs font-extrabold tracking-tight text-slate-900 flex items-center gap-1">
                <span>TraceCourse Studio</span>
                <span className="text-[9px] px-1 py-0.2 rounded bg-teal-100 text-teal-800 font-mono">
                  v02
                </span>
              </div>
              <div className="text-[10px] text-slate-500 font-medium">
                Multi-parcours, Signaleurs &amp; PDF
              </div>
            </div>
          </div>

          <div className="h-5 w-px bg-slate-200 hidden sm:block" />

          <input
            type="text"
            value={courseName}
            onChange={(e) => setCourseName(e.target.value)}
            aria-label="Nom de l'événement"
            className="text-xs sm:text-sm font-semibold text-slate-800 bg-transparent hover:bg-slate-100 focus:bg-white focus:ring-2 focus:ring-teal-500/20 focus:border-teal-500 border border-transparent rounded-lg px-2 py-1 outline-none w-28 sm:w-44 truncate transition"
          />

          {/* Main View Switcher: Carte & Parcours <-> Gestion Signaleurs */}
          <div className="inline-flex rounded-lg bg-slate-100 p-0.5 border border-slate-200 shrink-0">
            <button
              type="button"
              onClick={() => setMainView('map')}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-bold transition ${
                mainView === 'map'
                  ? 'bg-white text-teal-800 shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <MapIcon className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Carte</span>
            </button>
            <button
              type="button"
              onClick={() => setMainView('marshals')}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-bold transition ${
                mainView === 'marshals'
                  ? 'bg-white text-amber-800 shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>Signaleurs</span>
              {marshalCount > 0 && (
                <span className="px-1.5 rounded-full bg-yellow-400 text-slate-950 font-mono text-[10px] font-black">
                  {marshalCount}
                </span>
              )}
            </button>
          </div>
        </div>

        {/* Center: Active Course Pill + Live Metrics */}
        <div className="hidden xl:flex items-center gap-2.5 px-3 py-1 rounded-full bg-slate-100 text-xs font-mono text-slate-700">
          {activeCourse && (
            <button
              type="button"
              onClick={() => setSidebarTab('courses')}
              className="inline-flex items-center gap-1.5 font-sans font-bold text-slate-900 hover:text-teal-800"
              title="Calque de parcours actif"
            >
              <span
                className="w-2.5 h-2.5 rounded-full"
                style={{ backgroundColor: activeCourse.color }}
              />
              <span>{activeCourse.name}</span>
            </button>
          )}
          <span className="text-slate-300">|</span>
          <span className="font-bold text-slate-900">
            {formatDistance(stats.distanceMeters)}
          </span>
          <span className="text-emerald-700 font-semibold">+{stats.elevationGain}m</span>
          <span className="text-rose-600 font-semibold">-{stats.elevationLoss}m</span>
          <span className="text-slate-300">|</span>
          <span>{courses.filter((c) => c.visible).length} calque(s)</span>
          {marshalCount > 0 && (
            <span className="px-1.5 py-0.5 rounded-full bg-yellow-300 text-slate-950 font-sans text-[10px] font-extrabold">
              {marshalCount} sign.
            </span>
          )}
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
            title="Charger la démo multi-courses (5 km / 10 km / 25 km)"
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
            onClick={() => setProjectsModal({ open: true, tab: 'projects' })}
            className="hidden sm:inline-flex items-center gap-1 px-2 py-1.5 rounded-lg text-slate-600 hover:bg-slate-100 text-xs font-semibold transition"
            title="Projets enregistrés & sauvegarde d'état"
          >
            <HardDrive className="w-3.5 h-3.5 text-teal-700" />
            <span className="hidden lg:inline">Projets</span>
          </button>

          <button
            type="button"
            onClick={() => setProjectsModal({ open: true, tab: 'settings' })}
            className="hidden sm:inline-flex p-1.5 rounded-lg text-slate-600 hover:bg-slate-100"
            title="Paramètres & Contacts PC Course"
          >
            <Settings className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={() =>
              setPdfModal({
                open: true,
                tab: mainView === 'marshals' ? 'marshals' : 'map',
                marshalColorMode: 'color',
              })
            }
            disabled={!anyTrackExists && waypoints.length === 0}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 disabled:opacity-40 text-slate-800 text-xs font-bold transition"
            title="Imprimer ou exporter en PDF (Cartes A0–A4 multi-pages & Fiches Signaleurs A4)"
          >
            <Printer className="w-3.5 h-3.5 text-teal-700" />
            <span className="hidden md:inline">Imprimer / PDF</span>
          </button>

          <button
            type="button"
            onClick={() => setExportModalOpen(true)}
            disabled={!anyTrackExists && waypoints.length === 0}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-teal-700 hover:bg-teal-800 disabled:opacity-40 text-white text-xs font-bold shadow-xs transition"
          >
            <Download className="w-3.5 h-3.5" />
            <span>GPX</span>
          </button>
        </div>
      </header>

      {/* === MAIN WORKSPACE === */}
      {mainView === 'marshals' ? (
        <MarshalsWorkspace
          courses={courses}
          waypoints={waypointsWithPk}
          settings={settings}
          selectedMarshalId={selectedWaypointId}
          isGeneratingAuto={isGeneratingAuto}
          onSelectMarshal={(id) => setSelectedWaypointId(id)}
          onUpdateWaypoint={handleUpdateWaypoint}
          onDeleteWaypoint={handleDeleteWaypoint}
          onMoveWaypoint={handleMoveWaypoint}
          onPlaceMarshalAt={(lat, lon) =>
            placeWaypointInternal('marshal', lat, lon, true)
          }
          onOptimizeAndRenumber={() => handleOptimizeExistingMarshals(40)}
          onAutoDetectMarshals={() =>
            handleGenerateAutoSignageAndMarshals({
              generateArrows: false,
              generateMarshals: true,
              optimizeMarshals: true,
              includeStraightAtIntersections: true,
              useOsmIntersections: true,
              turnAngleThreshold: 40,
              minArrowSpacingMeters: 70,
              marshalClusterRadiusMeters: 40,
              scope: 'all_visible',
            })
          }
          onUpdateSettings={updateSettings}
          onOpenMarshalPdfModal={(ids, mode) =>
            setPdfModal({
              open: true,
              tab: 'marshals',
              marshalIds: ids,
              marshalColorMode: mode ?? 'color',
            })
          }
          onExportCsv={handleExportCsv}
        />
      ) : (
      <div className="flex-1 flex min-h-0 relative">
        {/* Left Sidebar */}
        {sidebarOpen && (
          <aside className="w-[360px] shrink-0 bg-white border-r border-slate-200 flex flex-col min-h-0 z-[410] shadow-xs">
            {/* 4 Sidebar Tabs: Calques | Traces | Balisage | Carte */}
            <div className="grid grid-cols-4 border-b border-slate-200 bg-slate-50/80 shrink-0">
              <button
                type="button"
                onClick={() => setSidebarTab('courses')}
                className={`flex items-center justify-center gap-1 py-2.5 text-[11px] font-semibold border-b-2 transition ${
                  sidebarTab === 'courses'
                    ? 'border-teal-700 text-teal-800 bg-white'
                    : 'border-transparent text-slate-500 hover:text-slate-800'
                }`}
              >
                <Layers className="w-3.5 h-3.5" />
                <span>Calques ({courses.length})</span>
              </button>
              <button
                type="button"
                onClick={() => setSidebarTab('segments')}
                className={`flex items-center justify-center gap-1 py-2.5 text-[11px] font-semibold border-b-2 transition ${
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
                className={`flex items-center justify-center gap-1 py-2.5 text-[11px] font-semibold border-b-2 transition ${
                  sidebarTab === 'waypoints'
                    ? 'border-teal-700 text-teal-800 bg-white'
                    : 'border-transparent text-slate-500 hover:text-slate-800'
                }`}
              >
                <MapPin className="w-3.5 h-3.5" />
                <span>Balis. ({waypoints.length})</span>
              </button>
              <button
                type="button"
                onClick={() => setSidebarTab('display')}
                className={`flex items-center justify-center gap-1 py-2.5 text-[11px] font-semibold border-b-2 transition ${
                  sidebarTab === 'display'
                    ? 'border-teal-700 text-teal-800 bg-white'
                    : 'border-transparent text-slate-500 hover:text-slate-800'
                }`}
              >
                <SlidersHorizontal className="w-3.5 h-3.5" />
                <span>Carte</span>
              </button>
            </div>

            {/* Active course context strip when on Traces tab with multiple courses */}
            {sidebarTab === 'segments' && courses.length >= 2 && activeCourse && (
              <div className="px-3 py-1.5 bg-slate-100 border-b border-slate-200 flex items-center justify-between text-[11px] shrink-0">
                <span className="font-semibold text-slate-600">Calque édité :</span>
                <select
                  value={activeCourse.id}
                  onChange={(e) => handleSelectCourse(e.target.value)}
                  className="font-bold text-slate-900 bg-white border border-slate-300 rounded-md px-2 py-0.5 text-[11px] outline-none"
                >
                  {courses.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {/* Active Tab Body */}
            <div className="flex-1 min-h-0 overflow-hidden">
              {sidebarTab === 'courses' && (
                <CoursesPanel
                  courses={courses}
                  activeCourseId={activeCourse?.id ?? activeCourseId}
                  waypoints={waypointsWithPk}
                  overlapAnalysis={overlapAnalysis}
                  highlightOverlaps={highlightOverlaps}
                  isGenerating={isGeneratingAuto}
                  onSelectCourse={handleSelectCourse}
                  onAddCourse={handleAddCourse}
                  onImportGpxAsNewCourse={handleImportGpxAsNewCourse}
                  onImportGpxIntoCourse={handleImportFilesIntoCourse}
                  onRenameCourse={handleRenameCourse}
                  onChangeCourseColor={handleChangeCourseColor}
                  onToggleCourseVisibility={handleToggleCourseVisibility}
                  onDuplicateCourse={handleDuplicateCourse}
                  onDeleteCourse={handleDeleteCourse}
                  onZoomCourse={handleZoomCourse}
                  onToggleHighlightOverlaps={setHighlightOverlaps}
                  onFocusBifurcation={(bif) =>
                    setFocusTarget({
                      lat: bif.lat,
                      lon: bif.lon,
                      zoom: 16,
                      token: Date.now(),
                    })
                  }
                  onTriggerAutoSignageAndMarshals={() =>
                    handleGenerateAutoSignageAndMarshals({
                      generateArrows: true,
                      generateMarshals: true,
                      optimizeMarshals: true,
                      includeStraightAtIntersections: true,
                      useOsmIntersections: true,
                      turnAngleThreshold: 40,
                      minArrowSpacingMeters: 70,
                      marshalClusterRadiusMeters: 40,
                      scope: 'all_visible',
                    })
                  }
                />
              )}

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
                  courses={courses}
                  activeCourseId={activeCourse?.id ?? activeCourseId}
                  waypoints={waypointsWithPk}
                  selectedWaypointId={selectedWaypointId}
                  editorMode={editorMode}
                  activeWaypointCategory={activeWaypointCategory}
                  snapWaypointsToTrack={snapWaypointsToTrack}
                  hasTrack={anyTrackExists}
                  isGeneratingAuto={isGeneratingAuto}
                  lastOptStats={lastOptStats}
                  autoPanelOpen={autoPanelOpen}
                  onToggleAutoPanel={setAutoPanelOpen}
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
                  onGenerateAuto={handleGenerateAutoSignageAndMarshals}
                  onOptimizeExistingMarshals={handleOptimizeExistingMarshals}
                  onClearAutoGenerated={handleClearAutoGenerated}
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
              courses={courses}
              activeCourseId={activeCourse?.id ?? activeCourseId}
              segments={segments}
              mergedPoints={mergedPoints}
              junctions={junctions}
              waypoints={waypointsWithPk}
              overlapAnalysis={overlapAnalysis}
              highlightOverlaps={highlightOverlaps}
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
              onSelectCourse={handleSelectCourse}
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
                  title="Centrer sur tous les parcours visibles"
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

            {/* Bottom-left Course Legend Pill (when multi-course) + Map Layer Pill */}
            <div className="pointer-events-none absolute bottom-3 left-3 z-[440] flex flex-wrap items-center gap-1.5">
              <div className="bg-white/90 backdrop-blur border border-slate-200 rounded-full px-2.5 py-0.5 text-[11px] font-semibold text-slate-700 shadow-xs">
                {MAP_LAYERS[activeLayer].name}
              </div>
              {courses.length >= 2 && (
                <div className="pointer-events-auto flex items-center gap-1.5 bg-white/95 backdrop-blur border border-slate-200 rounded-full px-2.5 py-0.5 shadow-xs">
                  {courses
                    .filter((c) => c.visible)
                    .map((c) => (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => handleSelectCourse(c.id)}
                        className={`inline-flex items-center gap-1 text-[10.5px] font-bold px-1.5 py-0.2 rounded-full transition ${
                          c.id === activeCourse?.id
                            ? 'bg-slate-900 text-white'
                            : 'text-slate-700 hover:bg-slate-100'
                        }`}
                      >
                        <span
                          className="w-2 h-2 rounded-full"
                          style={{ backgroundColor: c.color }}
                        />
                        <span>{c.name}</span>
                      </button>
                    ))}
                </div>
              )}
            </div>
          </div>

          {/* Bottom Interactive Elevation Profile (active course) */}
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
      )}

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

      {/* Right-click Context Menu */}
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

      {/* Loop / Detour Splice Panel */}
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

      {/* Print & PDF Export Modal (Maps A4-A0 Mosaic + Marshal Sheets A4) */}
      <PdfPrintModal
        isOpen={pdfModal.open}
        initialTab={pdfModal.tab}
        initialMarshalIds={pdfModal.marshalIds}
        initialMarshalColorMode={pdfModal.marshalColorMode}
        eventName={courseName}
        courses={courses}
        waypoints={waypointsWithPk}
        settings={settings}
        onClose={() => setPdfModal((p) => ({ ...p, open: false }))}
        onNotify={showToast}
      />

      {/* Local Projects & Settings Modal */}
      <ProjectsSettingsModal
        isOpen={projectsModal.open}
        initialTab={projectsModal.tab}
        currentCourseName={courseName}
        lastAutoSaveAt={lastAutoSaveAt}
        savedProjects={savedProjects}
        settings={settings}
        onClose={() => setProjectsModal((p) => ({ ...p, open: false }))}
        onSaveProjectToBrowser={handleSaveProjectToBrowser}
        onLoadProjectFromBrowser={handleLoadProjectFromBrowser}
        onDeleteProjectFromBrowser={handleDeleteProjectFromBrowser}
        onExportJsonFile={handleSaveProjectJson}
        onImportJsonFileClick={() => projectInputRef.current?.click()}
        onUpdateSettings={updateSettings}
        onResetSettings={() => {
          setSettings({ ...DEFAULT_APP_SETTINGS });
          showToast('Paramètres réinitialisés par défaut.', 'info');
        }}
      />

      {/* Export Modal */}
      <ExportModal
        isOpen={exportModalOpen}
        courseName={courseName}
        courses={courses}
        activeCourseName={activeCourse?.name ?? 'Parcours'}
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
