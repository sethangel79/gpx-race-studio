import React, { useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import {
  AlertTriangle,
  Car,
  Clock,
  ExternalLink,
  FileSpreadsheet,
  FileText,
  Layers,
  MapPinPlus,
  Phone,
  Printer,
  Search,
  ShieldCheck,
  Sparkles,
  Trash2,
  Trash,
} from 'lucide-react';
import {
  AppSettings,
  CourseLayer,
  MapLayerId,
  RaceWaypoint,
} from '../types/gpx';
import { buildMergedTrack, formatPk } from '../utils/geometry';
import {
  createWaypointIconHtml,
  MAP_LAYERS,
  WAYPOINT_META,
} from '../utils/waypointMeta';

interface MarshalsWorkspaceProps {
  courses: CourseLayer[];
  waypoints: RaceWaypoint[];
  settings: AppSettings;
  selectedMarshalId: string | null;
  isGeneratingAuto: boolean;

  onSelectMarshal: (id: string | null) => void;
  onUpdateWaypoint: (id: string, patch: Partial<RaceWaypoint>) => void;
  onDeleteWaypoint: (id: string) => void;
  onMoveWaypoint: (id: string, lat: number, lon: number) => void;
  onPlaceMarshalAt: (lat: number, lon: number) => void;
  onOptimizeAndRenumber: () => void;
  onAutoDetectMarshals: () => void;
  onUpdateSettings: (patch: Partial<AppSettings>) => void;
  onOpenMarshalPdfModal: (marshalIds?: string[], mode?: 'color' | 'bw') => void;
  onExportCsv: () => void;
}

export const MarshalsWorkspace: React.FC<MarshalsWorkspaceProps> = ({
  courses,
  waypoints,
  settings,
  selectedMarshalId,
  isGeneratingAuto,
  onSelectMarshal,
  onUpdateWaypoint,
  onDeleteWaypoint,
  onMoveWaypoint,
  onPlaceMarshalAt,
  onOptimizeAndRenumber,
  onAutoDetectMarshals,
  onUpdateSettings,
  onOpenMarshalPdfModal,
  onExportCsv,
}) => {
  const [search, setSearch] = useState('');
  const [placingOnMap, setPlacingOnMap] = useState(false);
  const [showPcSettings, setShowPcSettings] = useState(false);
  const [localLayer, setLocalLayer] = useState<MapLayerId>(settings.activeLayer);

  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const tileLayerRef = useRef<L.TileLayer | null>(null);
  const tracksLayerRef = useRef<L.LayerGroup | null>(null);
  const arrowsLayerRef = useRef<L.LayerGroup | null>(null);
  const marshalsLayerRef = useRef<L.LayerGroup | null>(null);
  const cardRefs = useRef<Map<string, HTMLDivElement>>(new Map());

  const callbacksRef = useRef({
    placingOnMap,
    onSelectMarshal,
    onMoveWaypoint,
    onPlaceMarshalAt,
  });

  useEffect(() => {
    callbacksRef.current = {
      placingOnMap,
      onSelectMarshal,
      onMoveWaypoint,
      onPlaceMarshalAt,
    };
  });

  const marshals = useMemo(() => {
    return waypoints
      .filter((w) => w.category === 'marshal')
      .sort((a, b) => (a.marshalNumber ?? 9999) - (b.marshalNumber ?? 9999));
  }, [waypoints]);

  const filteredMarshals = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return marshals;
    return marshals.filter((m) => {
      const numStr = m.marshalNumber !== undefined ? `s${m.marshalNumber} ${m.marshalNumber}` : '';
      const hay = `${numStr} ${m.name} ${m.desc} ${m.parking ?? ''} ${m.debalisage ?? ''} ${m.schedule ?? ''}`.toLowerCase();
      return hay.includes(q);
    });
  }, [marshals, search]);

  const selectedMarshal =
    marshals.find((m) => m.id === selectedMarshalId) ?? marshals[0] ?? null;

  const courseMap = useMemo(() => new Map(courses.map((c) => [c.id, c])), [courses]);

  // 1. Initialize dedicated right-hand Leaflet map
  useEffect(() => {
    if (!mapContainerRef.current || mapRef.current) return;

    const map = L.map(mapContainerRef.current, {
      center: [45.894, 6.156],
      zoom: 13,
      zoomControl: true,
      preferCanvas: true,
    });

    L.control.scale({ imperial: false, position: 'bottomright' }).addTo(map);
    tracksLayerRef.current = L.layerGroup().addTo(map);
    arrowsLayerRef.current = L.layerGroup().addTo(map);
    marshalsLayerRef.current = L.layerGroup().addTo(map);

    map.on('click', (e: L.LeafletMouseEvent) => {
      if (callbacksRef.current.placingOnMap) {
        callbacksRef.current.onPlaceMarshalAt(e.latlng.lat, e.latlng.lng);
        setPlacingOnMap(false);
      }
    });

    mapRef.current = map;

    const ro = new ResizeObserver(() => map.invalidateSize());
    ro.observe(mapContainerRef.current);

    // Fit initial bounds
    const coords: [number, number][] = [];
    for (const c of courses) {
      if (!c.visible) continue;
      for (const s of c.segments) {
        for (const p of s.points) coords.push([p.lat, p.lon]);
      }
    }
    if (coords.length > 0) {
      map.fitBounds(L.latLngBounds(coords), { padding: [36, 36], maxZoom: 15 });
    }

    return () => {
      ro.disconnect();
      map.remove();
      mapRef.current = null;
    };
  }, []);

  // 2. Base tile layer
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (tileLayerRef.current) tileLayerRef.current.remove();
    const cfg = MAP_LAYERS[localLayer];
    tileLayerRef.current = L.tileLayer(cfg.url, {
      attribution: cfg.attribution,
      maxZoom: cfg.maxZoom,
      maxNativeZoom: cfg.maxNativeZoom,
    }).addTo(map);
    tileLayerRef.current.bringToBack();
  }, [localLayer]);

  // 3. Render courses & arrows
  useEffect(() => {
    const tGroup = tracksLayerRef.current;
    const aGroup = arrowsLayerRef.current;
    if (!tGroup || !aGroup) return;
    tGroup.clearLayers();
    aGroup.clearLayers();

    for (const c of courses) {
      if (!c.visible) continue;
      for (const seg of c.segments) {
        if (!seg.visible || seg.points.length < 2) continue;
        const latlngs = seg.points.map((p) => [p.lat, p.lon] as [number, number]);
        L.polyline(latlngs, {
          color: '#ffffff',
          weight: 7,
          opacity: 0.85,
          interactive: false,
        }).addTo(tGroup);
        L.polyline(latlngs, {
          color: c.color,
          weight: 4,
          opacity: 0.92,
          interactive: false,
        }).addTo(tGroup);
      }
    }

    // Also render oriented signage arrows lightly for context
    for (const wp of waypoints) {
      if (WAYPOINT_META[wp.category].group !== 'signage') continue;
      const owner = wp.courseId ? courseMap.get(wp.courseId) : undefined;
      if (owner && !owner.visible) continue;
      L.marker([wp.lat, wp.lon], {
        interactive: false,
        zIndexOffset: 100,
        icon: L.divIcon({
          className: '',
          iconSize: [24, 24],
          iconAnchor: [12, 12],
          html: createWaypointIconHtml(wp.category, {
            colorOverride: owner?.color ?? wp.courseColor,
            incomingBearingDeg: wp.incomingBearingDeg,
            outgoingBearingDeg: wp.outgoingBearingDeg,
          }),
        }),
      }).addTo(aGroup);
    }
  }, [courses, waypoints, courseMap]);

  // 4. Render marshals (draggable + clickable)
  useEffect(() => {
    const mGroup = marshalsLayerRef.current;
    if (!mGroup) return;
    mGroup.clearLayers();

    for (const m of marshals) {
      const isSelected = m.id === selectedMarshal?.id;
      const coveredColors = (m.coveredCourseIds ?? [])
        .map((cid) => courseMap.get(cid)?.color)
        .filter((col): col is string => Boolean(col));

      if (isSelected) {
        L.circleMarker([m.lat, m.lon], {
          radius: 22,
          color: '#0f766e',
          weight: 2.5,
          fillColor: '#14b8a6',
          fillOpacity: 0.2,
          interactive: false,
        }).addTo(mGroup);
      }

      const marker = L.marker([m.lat, m.lon], {
        draggable: true,
        zIndexOffset: isSelected ? 900 : 400,
        icon: L.divIcon({
          className: '',
          iconSize: [32, 32],
          iconAnchor: [16, 16],
          html: createWaypointIconHtml('marshal', {
            selected: isSelected,
            marshalNumber: m.marshalNumber ?? 0,
            riskLevel: m.riskLevel,
            coveredColors,
          }),
        }),
      });

      marker.bindTooltip(
        `<div class="text-xs font-bold text-slate-900">${m.name}</div>
         <div class="text-[11px] text-slate-500">${formatPk(m.pkMeters)} • Glisser pour déplacer</div>`,
        { direction: 'top', offset: [0, -16] }
      );

      marker.on('click', () => {
        callbacksRef.current.onSelectMarshal(m.id);
        const card = cardRefs.current.get(m.id);
        card?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      });

      marker.on('dragend', () => {
        const pos = marker.getLatLng();
        callbacksRef.current.onMoveWaypoint(m.id, pos.lat, pos.lng);
      });

      marker.addTo(mGroup);
    }
  }, [marshals, selectedMarshal?.id, courseMap]);

  // 5. Fly map to selected marshal
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !selectedMarshal) return;
    map.flyTo([selectedMarshal.lat, selectedMarshal.lon], Math.max(map.getZoom(), 16), {
      duration: 0.4,
    });
  }, [selectedMarshal?.id]);

  const toggleCourseOnMarshal = (marshal: RaceWaypoint, courseId: string) => {
    const current = new Set(marshal.coveredCourseIds ?? []);
    if (current.has(courseId)) current.delete(courseId);
    else current.add(courseId);
    onUpdateWaypoint(marshal.id, { coveredCourseIds: Array.from(current) });
  };

  return (
    <div className="flex-1 flex min-h-0 overflow-hidden bg-slate-100">
      {/* === LEFT / MAIN PANE: EDITABLE MARSHALS LIST === */}
      <div className="w-full lg:w-[58%] xl:w-[60%] flex flex-col min-h-0 bg-white border-r border-slate-200">
        {/* Toolbar */}
        <div className="p-3.5 border-b border-slate-200 bg-slate-50/90 space-y-2.5 shrink-0">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h1 className="text-base font-extrabold text-slate-900 flex items-center gap-2">
                <ShieldCheck className="w-5 h-5 text-amber-600" />
                <span>Gestion des Postes Signaleurs ({marshals.length})</span>
              </h1>
              <p className="text-xs text-slate-500">
                Modifiez directement les numéros, consignes, stationnements, débalisage et exportez les fiches A4.
              </p>
            </div>

            <div className="flex items-center gap-1.5 flex-wrap">
              <button
                type="button"
                onClick={() => setShowPcSettings((v) => !v)}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-semibold transition ${
                  showPcSettings
                    ? 'border-teal-600 bg-teal-50 text-teal-900'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                <Phone className="w-3.5 h-3.5 text-teal-700" />
                <span>PC Course / Secours</span>
              </button>

              <button
                type="button"
                disabled={marshals.length === 0}
                onClick={() => onOpenMarshalPdfModal(undefined, 'color')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-teal-700 hover:bg-teal-800 disabled:opacity-40 text-white text-xs font-bold shadow-xs transition"
              >
                <FileText className="w-3.5 h-3.5" />
                <span>Fiches PDF A4 (Toutes)</span>
              </button>

              <button
                type="button"
                disabled={marshals.length === 0}
                onClick={() => onOpenMarshalPdfModal(undefined, 'bw')}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 disabled:opacity-40 text-slate-800 text-xs font-semibold transition"
                title="Exporter toutes les fiches optimisées pour impression Noir & Blanc"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>Fiches N&amp;B</span>
              </button>
            </div>
          </div>

          {/* Search + Quick Actions */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative flex-1 min-w-[180px]">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Filtrer par n°, nom, stationnement, débalisage…"
                className="w-full pl-8 pr-3 py-1.5 text-xs bg-white border border-slate-300 rounded-lg focus:border-teal-500 outline-none"
              />
            </div>

            <button
              type="button"
              onClick={() => setPlacingOnMap((v) => !v)}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold border transition ${
                placingOnMap
                  ? 'bg-blue-700 text-white border-blue-700'
                  : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
              }`}
            >
              <MapPinPlus className="w-3.5 h-3.5" />
              <span>{placingOnMap ? 'Cliquez sur la carte →' : '+ Placer sur carte'}</span>
            </button>

            <button
              type="button"
              disabled={isGeneratingAuto}
              onClick={onAutoDetectMarshals}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-blue-50 text-blue-900 border border-blue-200 hover:bg-blue-100 text-xs font-semibold transition"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>{isGeneratingAuto ? 'Analyse…' : 'Auto-détecter'}</span>
            </button>

            <button
              type="button"
              disabled={marshals.length === 0}
              onClick={onOptimizeAndRenumber}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-amber-50 text-amber-950 border border-amber-300 hover:bg-amber-100 disabled:opacity-40 text-xs font-semibold transition"
            >
              <span>Optimiser / S1…</span>
            </button>

            <button
              type="button"
              disabled={marshals.length === 0}
              onClick={onExportCsv}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white text-slate-700 border border-slate-300 hover:bg-slate-50 disabled:opacity-40 text-xs font-semibold transition"
            >
              <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-700" />
              <span>CSV</span>
            </button>
          </div>

          {/* Collapsible PC Course / Emergency Contacts (shared across all sheets) */}
          {showPcSettings && (
            <div className="p-3 rounded-xl bg-teal-50/70 border border-teal-200 space-y-2 text-xs">
              <div className="font-bold text-teal-950">
                Informations communes imprimées sur toutes les fiches signaleurs (sauvegardées automatiquement)
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
                <label className="block">
                  <span className="text-[10px] font-semibold text-slate-600">Organisateur</span>
                  <input
                    type="text"
                    value={settings.organizerName}
                    onChange={(e) => onUpdateSettings({ organizerName: e.target.value })}
                    className="w-full mt-0.5 px-2 py-1 rounded border border-slate-300 bg-white text-xs"
                  />
                </label>
                <label className="block">
                  <span className="text-[10px] font-semibold text-slate-600">Date de l'épreuve</span>
                  <input
                    type="text"
                    value={settings.eventDate}
                    onChange={(e) => onUpdateSettings({ eventDate: e.target.value })}
                    placeholder="Ex. Dimanche 14 juin 2026"
                    className="w-full mt-0.5 px-2 py-1 rounded border border-slate-300 bg-white text-xs"
                  />
                </label>
                <label className="block">
                  <span className="text-[10px] font-semibold text-slate-600">Tél. PC Course</span>
                  <input
                    type="text"
                    value={settings.pcCoursePhone}
                    onChange={(e) => onUpdateSettings({ pcCoursePhone: e.target.value })}
                    placeholder="Ex. 06 12 34 56 78"
                    className="w-full mt-0.5 px-2 py-1 rounded border border-slate-300 bg-white text-xs"
                  />
                </label>
                <label className="block">
                  <span className="text-[10px] font-semibold text-slate-600">Tél. Secours / Urgence</span>
                  <input
                    type="text"
                    value={settings.emergencyPhone}
                    onChange={(e) => onUpdateSettings({ emergencyPhone: e.target.value })}
                    className="w-full mt-0.5 px-2 py-1 rounded border border-slate-300 bg-white text-xs"
                  />
                </label>
              </div>
              <label className="block">
                <span className="text-[10px] font-semibold text-slate-600">
                  Consigne de débalisage par défaut (utilisée si le champ du poste est vide)
                </span>
                <input
                  type="text"
                  value={settings.defaultDebalisageNote}
                  onChange={(e) =>
                    onUpdateSettings({ defaultDebalisageNote: e.target.value })
                  }
                  className="w-full mt-0.5 px-2 py-1 rounded border border-slate-300 bg-white text-xs"
                />
              </label>
            </div>
          )}
        </div>

        {/* Scrollable Marshal Cards */}
        <div className="flex-1 overflow-y-auto p-3.5 space-y-3">
          {filteredMarshals.length === 0 ? (
            <div className="text-center py-12 px-4">
              <ShieldCheck className="w-10 h-10 text-slate-300 mx-auto mb-2" />
              <p className="text-sm font-bold text-slate-700">
                Aucun poste signaleur pour l'instant
              </p>
              <p className="text-xs text-slate-500 mt-1 max-w-md mx-auto">
                Cliquez sur <strong>Auto-détecter</strong> pour placer automatiquement un signaleur numéroté à chaque intersection à risque, ou cliquez sur <strong>+ Placer sur carte</strong>.
              </p>
            </div>
          ) : (
            filteredMarshals.map((m) => {
              const isSelected = m.id === selectedMarshal?.id;
              const gmapsUrl = `https://www.google.com/maps/search/?api=1&query=${m.lat.toFixed(
                6
              )},${m.lon.toFixed(6)}`;

              return (
                <div
                  key={m.id}
                  ref={(el) => {
                    if (el) cardRefs.current.set(m.id, el);
                    else cardRefs.current.delete(m.id);
                  }}
                  onClick={() => onSelectMarshal(m.id)}
                  className={`rounded-2xl border transition-all p-3.5 space-y-2.5 cursor-pointer ${
                    isSelected
                      ? 'border-teal-600 bg-teal-50/35 ring-2 ring-teal-500/15 shadow-sm'
                      : 'border-slate-200 bg-white hover:border-slate-300'
                  }`}
                >
                  {/* Row 1: Number + Name + Risk + Quick Export Buttons */}
                  <div className="flex flex-wrap items-center gap-2">
                    {/* Editable Marshal Number */}
                    <div
                      className={`inline-flex items-center rounded-xl border-2 bg-yellow-400 px-2 py-1 shrink-0 ${
                        m.riskLevel === 'high' ? 'border-red-600' : 'border-slate-900'
                      }`}
                      onClick={(e) => e.stopPropagation()}
                      title="Numéro du poste signaleur"
                    >
                      <span className="text-xs font-black text-slate-950 font-mono mr-0.5">
                        S
                      </span>
                      <input
                        type="number"
                        min={1}
                        value={m.marshalNumber ?? ''}
                        onChange={(e) =>
                          onUpdateWaypoint(m.id, {
                            marshalNumber: e.target.value
                              ? Math.max(1, Number(e.target.value))
                              : undefined,
                          })
                        }
                        className="w-10 bg-transparent text-xs font-black text-slate-950 font-mono outline-none text-center"
                      />
                    </div>

                    {/* Editable Name */}
                    <input
                      type="text"
                      value={m.name}
                      onClick={(e) => e.stopPropagation()}
                      onChange={(e) => onUpdateWaypoint(m.id, { name: e.target.value })}
                      className="flex-1 min-w-[160px] text-sm font-bold text-slate-900 bg-white/80 hover:bg-white focus:bg-white border border-slate-200 focus:border-teal-500 rounded-lg px-2.5 py-1 outline-none"
                    />

                    {/* Risk Toggle */}
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onUpdateWaypoint(m.id, {
                          riskLevel: m.riskLevel === 'high' ? 'medium' : 'high',
                        });
                      }}
                      className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-bold border transition ${
                        m.riskLevel === 'high'
                          ? 'bg-rose-50 text-rose-800 border-rose-300'
                          : 'bg-amber-50 text-amber-800 border-amber-300'
                      }`}
                      title="Basculer le niveau de risque"
                    >
                      <AlertTriangle className="w-3 h-3" />
                      <span>{m.riskLevel === 'high' ? 'Risque élevé' : 'Vigilance'}</span>
                    </button>

                    {/* Individual Sheet PDF / B&W / Delete */}
                    <div
                      className="flex items-center gap-1"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <button
                        type="button"
                        onClick={() => onOpenMarshalPdfModal([m.id], 'color')}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-[11px] font-semibold transition"
                        title="Exporter la fiche signaleur A4 (PDF Couleur)"
                      >
                        <FileText className="w-3 h-3" />
                        <span>Fiche PDF</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onOpenMarshalPdfModal([m.id], 'bw')}
                        className="p-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-slate-700"
                        title="Fiche A4 optimisée impression Noir & Blanc"
                      >
                        <Printer className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteWaypoint(m.id)}
                        className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50"
                        title="Supprimer ce poste"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  {/* Row 2: Covered Courses chips + PK + GPS link */}
                  <div
                    className="flex flex-wrap items-center justify-between gap-2 text-[11px]"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <div className="flex items-center gap-1 flex-wrap">
                      <span className="text-slate-500 font-semibold mr-0.5">Courses :</span>
                      {courses.map((c) => {
                        const covered = (m.coveredCourseIds ?? []).includes(c.id);
                        return (
                          <button
                            key={c.id}
                            type="button"
                            onClick={() => toggleCourseOnMarshal(m, c.id)}
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10.5px] font-bold border transition ${
                              covered
                                ? 'text-white border-transparent shadow-2xs'
                                : 'bg-white text-slate-500 border-slate-200 hover:border-slate-300'
                            }`}
                            style={
                              covered ? { backgroundColor: c.color } : undefined
                            }
                          >
                            {!covered && (
                              <span
                                className="w-2 h-2 rounded-full"
                                style={{ backgroundColor: c.color }}
                              />
                            )}
                            <span>{c.name}</span>
                          </button>
                        );
                      })}
                    </div>

                    <div className="flex items-center gap-2 font-mono text-[11px] text-slate-500">
                      <span className="font-semibold text-teal-800">
                        {formatPk(m.pkMeters)}
                      </span>
                      <span>
                        {m.lat.toFixed(5)}, {m.lon.toFixed(5)}
                      </span>
                      <a
                        href={gmapsUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-0.5 text-blue-700 hover:underline font-sans font-semibold"
                      >
                        <span>Maps</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    </div>
                  </div>

                  {/* Row 3: Editable Fields Grid (Consignes, Horaires, Stationnement, Débalisage) */}
                  <div
                    className="grid grid-cols-1 md:grid-cols-2 gap-2 text-xs pt-1"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <label className="block md:col-span-2">
                      <span className="text-[10.5px] font-bold text-slate-600">
                        Consignes au poste / Informations complémentaires
                      </span>
                      <textarea
                        rows={2}
                        value={m.desc}
                        onChange={(e) => onUpdateWaypoint(m.id, { desc: e.target.value })}
                        placeholder="Direction par course, sécurisation traversée route, matériel…"
                        className="w-full mt-0.5 px-2.5 py-1.5 rounded-lg border border-slate-200 focus:border-teal-500 bg-white text-xs outline-none resize-none"
                      />
                    </label>

                    <label className="block">
                      <span className="text-[10.5px] font-bold text-slate-600 flex items-center gap-1">
                        <Clock className="w-3 h-3 text-teal-700" />
                        <span>Horaires de présence / passage</span>
                      </span>
                      <input
                        type="text"
                        value={m.schedule ?? ''}
                        onChange={(e) =>
                          onUpdateWaypoint(m.id, { schedule: e.target.value })
                        }
                        placeholder="Ex. En place 08h15 • 1er 08h45 • Dernier 11h30"
                        className="w-full mt-0.5 px-2.5 py-1.5 rounded-lg border border-slate-200 focus:border-teal-500 bg-white text-xs outline-none"
                      />
                    </label>

                    <label className="block">
                      <span className="text-[10.5px] font-bold text-slate-600 flex items-center gap-1">
                        <Car className="w-3 h-3 text-blue-700" />
                        <span>Stationnement</span>
                      </span>
                      <input
                        type="text"
                        value={m.parking ?? ''}
                        onChange={(e) =>
                          onUpdateWaypoint(m.id, { parking: e.target.value })
                        }
                        placeholder="Ex. Parking salle des fêtes à 120 m, accès libre…"
                        className="w-full mt-0.5 px-2.5 py-1.5 rounded-lg border border-slate-200 focus:border-teal-500 bg-white text-xs outline-none"
                      />
                    </label>

                    <label className="block md:col-span-2">
                      <span className="text-[10.5px] font-bold text-slate-600 flex items-center gap-1">
                        <Trash className="w-3 h-3 text-emerald-700" />
                        <span>Consignes de débalisage</span>
                      </span>
                      <textarea
                        rows={2}
                        value={m.debalisage ?? ''}
                        onChange={(e) =>
                          onUpdateWaypoint(m.id, { debalisage: e.target.value })
                        }
                        placeholder={
                          settings.defaultDebalisageNote ||
                          'Matériel à retirer après le serre-file…'
                        }
                        className="w-full mt-0.5 px-2.5 py-1.5 rounded-lg border border-slate-200 focus:border-teal-500 bg-white text-xs outline-none resize-none"
                      />
                    </label>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* === RIGHT PANE: DEDICATED SYNCHRONIZED MAP === */}
      <div className="hidden lg:flex flex-1 flex-col relative min-w-0">
        <div
          ref={mapContainerRef}
          className={`w-full h-full ${placingOnMap ? 'cursor-crosshair' : ''}`}
        />

        {/* Top-left floating bar on Marshal Map */}
        <div className="absolute top-3 left-14 z-[450] flex items-center gap-2">
          {placingOnMap ? (
            <div className="bg-blue-700 text-white text-xs font-bold px-3.5 py-2 rounded-full shadow-lg flex items-center gap-2">
              <span>Cliquez sur la carte pour positionner le nouveau poste signaleur</span>
              <button
                type="button"
                onClick={() => setPlacingOnMap(false)}
                className="underline text-blue-100 hover:text-white"
              >
                Annuler
              </button>
            </div>
          ) : selectedMarshal ? (
            <div className="bg-white/95 backdrop-blur border border-slate-200 rounded-full px-3.5 py-1.5 shadow-md text-xs flex items-center gap-2">
              <span className="px-1.5 py-0.5 rounded-full bg-yellow-400 text-slate-950 font-mono font-black text-[11px] border border-slate-900">
                S{selectedMarshal.marshalNumber ?? '?'}
              </span>
              <span className="font-bold text-slate-900 truncate max-w-[260px]">
                {selectedMarshal.name}
              </span>
              <span className="text-[11px] text-slate-500">
                (glissez le marqueur pour affiner)
              </span>
            </div>
          ) : null}
        </div>

        {/* Bottom-left Base Layer Switcher */}
        <div className="absolute bottom-3 left-3 z-[450] flex items-center gap-1.5 bg-white/95 backdrop-blur border border-slate-200 rounded-xl px-2.5 py-1.5 shadow-md text-xs">
          <Layers className="w-3.5 h-3.5 text-teal-700" />
          <select
            value={localLayer}
            onChange={(e) => setLocalLayer(e.target.value as MapLayerId)}
            className="text-xs font-semibold text-slate-800 bg-transparent outline-none cursor-pointer"
          >
            {(Object.keys(MAP_LAYERS) as MapLayerId[]).map((id) => (
              <option key={id} value={id}>
                {MAP_LAYERS[id].name}
              </option>
            ))}
          </select>
        </div>
      </div>
    </div>
  );
};
