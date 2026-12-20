import React, { useEffect, useMemo, useState } from 'react';
import {
  Download,
  FileText,
  Grid,
  Loader2,
  Map as MapIcon,
  Printer,
  ShieldCheck,
  X,
} from 'lucide-react';
import {
  AppSettings,
  CourseLayer,
  MapLayerId,
  MapPdfExportOptions,
  MarshalSheetExportOptions,
  PaperFormat,
  PaperOrientation,
  RaceWaypoint,
} from '../types/gpx';
import { exportMapToPdf, PAPER_MM } from '../utils/mapPdfExporter';
import { exportMarshalSheetsToPdf } from '../utils/marshalSheetPdf';
import { MAP_LAYERS } from '../utils/waypointMeta';

interface PdfPrintModalProps {
  isOpen: boolean;
  initialTab?: 'map' | 'marshals';
  initialMarshalIds?: string[];
  initialMarshalColorMode?: 'color' | 'bw';
  eventName: string;
  courses: CourseLayer[];
  waypoints: RaceWaypoint[];
  settings: AppSettings;
  onClose: () => void;
  onNotify: (msg: string, tone?: 'info' | 'success' | 'error') => void;
}

const FORMATS: Array<{ id: PaperFormat; label: string; desc: string }> = [
  { id: 'a4', label: 'A4', desc: '210×297 mm' },
  { id: 'a3', label: 'A3', desc: '297×420 mm' },
  { id: 'a2', label: 'A2', desc: '420×594 mm' },
  { id: 'a1', label: 'A1', desc: '594×841 mm' },
  { id: 'a0', label: 'A0', desc: '841×1189 mm' },
];

export const PdfPrintModal: React.FC<PdfPrintModalProps> = ({
  isOpen,
  initialTab = 'map',
  initialMarshalIds,
  initialMarshalColorMode = 'color',
  eventName,
  courses,
  waypoints,
  settings,
  onClose,
  onNotify,
}) => {
  const [tab, setTab] = useState<'map' | 'marshals'>(initialTab);

  // Map PDF Options
  const [title, setTitle] = useState(eventName);
  const [subtitle, setSubtitle] = useState(settings.eventDate || '');
  const [format, setFormat] = useState<PaperFormat>('a4');
  const [orientation, setOrientation] = useState<PaperOrientation>('landscape');
  const [gridCols, setGridCols] = useState(1);
  const [gridRows, setGridRows] = useState(1);
  const [overlapMm, setOverlapMm] = useState(10);
  const [showCropMarks, setShowCropMarks] = useState(true);
  const [showMiniMap, setShowMiniMap] = useState(true);
  const [includeBaseMap, setIncludeBaseMap] = useState(true);
  const [baseMapLayer, setBaseMapLayer] = useState<MapLayerId>(settings.activeLayer);
  const [selectedCourseIds, setSelectedCourseIds] = useState<string[]>([]);
  const [includeSignageArrows, setIncludeSignageArrows] = useState(true);
  const [includeMarshals, setIncludeMarshals] = useState(true);
  const [includeOtherWaypoints, setIncludeOtherWaypoints] = useState(true);
  const [includeKmMarkers, setIncludeKmMarkers] = useState(true);
  const [mapMonochrome, setMapMonochrome] = useState(false);

  // Marshal Sheet PDF Options
  const marshals = useMemo(
    () =>
      waypoints
        .filter((w) => w.category === 'marshal')
        .sort((a, b) => (a.marshalNumber ?? 9999) - (b.marshalNumber ?? 9999)),
    [waypoints]
  );
  const [selectedMarshalIds, setSelectedMarshalIds] = useState<string[]>([]);
  const [marshalColorMode, setMarshalColorMode] = useState<'color' | 'bw'>('color');
  const [marshalZoom, setMarshalZoom] = useState(16);
  const [marshalBaseMap, setMarshalBaseMap] = useState<MapLayerId>(settings.activeLayer);
  const [marshalIncludeMap, setMarshalIncludeMap] = useState(true);

  const [isExporting, setIsExporting] = useState(false);
  const [progress, setProgress] = useState<{ label: string; pct: number } | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setTab(initialTab);
    setTitle(eventName);
    setSubtitle(settings.eventDate || '');
    setBaseMapLayer(settings.activeLayer);
    setMarshalBaseMap(settings.activeLayer);
    setSelectedCourseIds(
      courses.filter((c) => c.visible).map((c) => c.id)
    );
    setSelectedMarshalIds(
      initialMarshalIds && initialMarshalIds.length > 0
        ? initialMarshalIds
        : marshals.map((m) => m.id)
    );
    setMarshalColorMode(initialMarshalColorMode);
  }, [
    isOpen,
    initialTab,
    initialMarshalIds,
    initialMarshalColorMode,
    eventName,
    settings.activeLayer,
    settings.eventDate,
    courses,
    marshals,
  ]);

  if (!isOpen) return null;

  const toggleCourse = (id: string) => {
    setSelectedCourseIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const toggleMarshal = (id: string) => {
    setSelectedMarshalIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const handleRunMapExport = async (action: 'download' | 'print') => {
    if (selectedCourseIds.length === 0 && !includeMarshals && !includeOtherWaypoints) {
      onNotify('Sélectionnez au moins un parcours ou un élément à exporter.', 'error');
      return;
    }
    setIsExporting(true);
    setProgress({ label: 'Préparation de la carte…', pct: 5 });
    try {
      const opts: MapPdfExportOptions = {
        format,
        orientation,
        gridCols,
        gridRows,
        overlapMm,
        showCropMarks,
        showMiniMap,
        includeBaseMap,
        baseMapLayer,
        selectedCourseIds,
        includeSignageArrows,
        includeMarshals,
        includeOtherWaypoints,
        includeKmMarkers,
        monochrome: mapMonochrome,
        title: title.trim() || eventName,
        subtitle: subtitle.trim(),
      };
      await exportMapToPdf(courses, waypoints, opts, action, (label, pct) =>
        setProgress({ label, pct })
      );
      onNotify(
        action === 'print'
          ? 'PDF prêt pour impression ouvert dans un nouvel onglet.'
          : `PDF Carte (${format.toUpperCase()}${
              gridCols * gridRows > 1 ? ` — ${gridCols}×${gridRows} pages` : ''
            }) téléchargé !`,
        'success'
      );
      onClose();
    } catch (err) {
      onNotify(
        `Erreur export PDF : ${err instanceof Error ? err.message : 'échec rendu'}`,
        'error'
      );
    } finally {
      setIsExporting(false);
      setProgress(null);
    }
  };

  const handleRunMarshalExport = async (action: 'download' | 'print') => {
    if (selectedMarshalIds.length === 0) {
      onNotify('Sélectionnez au moins un poste signaleur.', 'error');
      return;
    }
    setIsExporting(true);
    setProgress({ label: 'Génération des fiches signaleurs…', pct: 5 });
    try {
      const opts: MarshalSheetExportOptions = {
        marshalIds: selectedMarshalIds,
        colorMode: marshalColorMode,
        baseMapLayer: marshalBaseMap,
        zoomLevel: marshalZoom,
        includeBaseMap: marshalIncludeMap,
      };
      await exportMarshalSheetsToPdf(
        eventName,
        courses,
        waypoints,
        settings,
        opts,
        action,
        (label, pct) => setProgress({ label, pct })
      );
      onNotify(
        action === 'print'
          ? 'Fiches signaleurs prêtes pour impression ouvertes dans un nouvel onglet.'
          : `${selectedMarshalIds.length} fiche(s) signaleur A4 téléchargée(s) !`,
        'success'
      );
      onClose();
    } catch (err) {
      onNotify(
        `Erreur génération fiches : ${err instanceof Error ? err.message : 'échec'}`,
        'error'
      );
    } finally {
      setIsExporting(false);
      setProgress(null);
    }
  };

  // Compute assembled poster dimensions for user clarity
  const [rawW, rawH] = PAPER_MM[format];
  const pW = orientation === 'landscape' ? rawH : rawW;
  const pH = orientation === 'landscape' ? rawW : rawH;
  const totalPages = gridCols * gridRows;
  const assembledWcm = Math.round(((pW * gridCols) - (gridCols - 1) * overlapMm) / 10);
  const assembledHcm = Math.round(((pH * gridRows) - (gridRows - 1) * overlapMm) / 10);

  return (
    <div className="fixed inset-0 z-[1050] bg-slate-900/55 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden">
        {/* Header with Mode Tabs */}
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-200 bg-slate-50 shrink-0">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setTab('map')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition ${
                tab === 'map'
                  ? 'bg-teal-700 text-white shadow-xs'
                  : 'text-slate-600 hover:bg-slate-200/70'
              }`}
            >
              <MapIcon className="w-3.5 h-3.5" />
              <span>Carte &amp; Mosaïque (A4–A0)</span>
            </button>
            <button
              type="button"
              onClick={() => setTab('marshals')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition ${
                tab === 'marshals'
                  ? 'bg-teal-700 text-white shadow-xs'
                  : 'text-slate-600 hover:bg-slate-200/70'
              }`}
            >
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>Fiches Signaleurs A4 ({marshals.length})</span>
            </button>
          </div>
          <button
            type="button"
            disabled={isExporting}
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200/70"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4 text-xs">
          {tab === 'map' ? (
            <>
              {/* Title & Subtitle */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="block">
                  <span className="font-semibold text-slate-700">Titre de la carte</span>
                  <input
                    type="text"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    className="w-full mt-1 px-3 py-1.5 rounded-lg border border-slate-300 outline-none focus:border-teal-500"
                  />
                </label>
                <label className="block">
                  <span className="font-semibold text-slate-700">Sous-titre / Date</span>
                  <input
                    type="text"
                    value={subtitle}
                    onChange={(e) => setSubtitle(e.target.value)}
                    placeholder="Ex. Plan général balisage — 14 juin 2026"
                    className="w-full mt-1 px-3 py-1.5 rounded-lg border border-slate-300 outline-none focus:border-teal-500"
                  />
                </label>
              </div>

              {/* Paper Format A4..A0 + Orientation */}
              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-slate-900">
                    Format d'impression &amp; découpe multi-pages
                  </span>
                  <div className="inline-flex rounded-lg bg-slate-200 p-0.5 text-[11px]">
                    <button
                      type="button"
                      onClick={() => setOrientation('landscape')}
                      className={`px-2.5 py-0.5 rounded-md font-semibold transition ${
                        orientation === 'landscape'
                          ? 'bg-white text-slate-900 shadow-2xs'
                          : 'text-slate-600'
                      }`}
                    >
                      Paysage
                    </button>
                    <button
                      type="button"
                      onClick={() => setOrientation('portrait')}
                      className={`px-2.5 py-0.5 rounded-md font-semibold transition ${
                        orientation === 'portrait'
                          ? 'bg-white text-slate-900 shadow-2xs'
                          : 'text-slate-600'
                      }`}
                    >
                      Portrait
                    </button>
                  </div>
                </div>

                {/* Format pills A4 -> A0 */}
                <div className="grid grid-cols-5 gap-1.5">
                  {FORMATS.map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setFormat(f.id)}
                      className={`p-2 rounded-xl border text-center transition ${
                        format === f.id
                          ? 'border-teal-600 bg-teal-50 text-teal-900 ring-2 ring-teal-500/15'
                          : 'border-slate-200 bg-white hover:border-slate-300 text-slate-700'
                      }`}
                    >
                      <div className="text-sm font-extrabold">{f.label}</div>
                      <div className="text-[10px] text-slate-500">{f.desc}</div>
                    </button>
                  ))}
                </div>

                {/* Multi-page Mosaic Grid */}
                <div className="pt-2 border-t border-slate-200 grid grid-cols-1 sm:grid-cols-2 gap-3 items-center">
                  <div className="space-y-2">
                    <div className="font-semibold text-slate-800 flex items-center gap-1.5">
                      <Grid className="w-3.5 h-3.5 text-teal-700" />
                      <span>
                        Scinder en mosaïque ({gridCols} × {gridRows} ={' '}
                        <strong>{totalPages} page{totalPages > 1 ? 's' : ''}</strong>)
                      </span>
                    </div>

                    <div className="flex items-center gap-2">
                      <label className="flex-1">
                        <span className="text-[10.5px] text-slate-600">Colonnes : {gridCols}</span>
                        <input
                          type="range"
                          min={1}
                          max={5}
                          value={gridCols}
                          onChange={(e) => setGridCols(Number(e.target.value))}
                          className="w-full accent-teal-700"
                        />
                      </label>
                      <label className="flex-1">
                        <span className="text-[10.5px] text-slate-600">Lignes : {gridRows}</span>
                        <input
                          type="range"
                          min={1}
                          max={5}
                          value={gridRows}
                          onChange={(e) => setGridRows(Number(e.target.value))}
                          className="w-full accent-teal-700"
                        />
                      </label>
                    </div>

                    {totalPages > 1 && (
                      <div className="space-y-1.5">
                        <label className="block">
                          <span className="flex justify-between text-[10.5px] text-slate-600">
                            <span>Chevauchement pour assemblage :</span>
                            <span className="font-mono font-bold">{overlapMm} mm</span>
                          </span>
                          <input
                            type="range"
                            min={0}
                            max={25}
                            step={5}
                            value={overlapMm}
                            onChange={(e) => setOverlapMm(Number(e.target.value))}
                            className="w-full accent-teal-700"
                          />
                        </label>
                        <label className="flex items-center gap-2 text-[11px] text-slate-700 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={showCropMarks}
                            onChange={(e) => setShowCropMarks(e.target.checked)}
                            className="accent-teal-700"
                          />
                          <span>Traits de coupe, repères A1/A2/B1… &amp; voisins</span>
                        </label>
                      </div>
                    )}
                  </div>

                  {/* Mini visual grid preview */}
                  <div className="p-2.5 rounded-xl bg-white border border-slate-200 flex flex-col items-center justify-center gap-1.5">
                    <div
                      className="grid gap-1"
                      style={{
                        gridTemplateColumns: `repeat(${gridCols}, minmax(0, 1fr))`,
                      }}
                    >
                      {Array.from({ length: totalPages }, (_, idx) => {
                        const r = Math.floor(idx / gridCols);
                        const c = idx % gridCols;
                        const label = `${String.fromCharCode(65 + r)}${c + 1}`;
                        return (
                          <div
                            key={label}
                            className={`border border-teal-600 bg-teal-50/70 rounded text-[10px] font-mono font-bold text-teal-900 flex items-center justify-center relative ${
                              orientation === 'landscape' ? 'w-11 h-8' : 'w-8 h-11'
                            }`}
                          >
                            {label}
                            {showMiniMap && (
                              <span
                                className="w-2.5 h-2 border border-rose-500 bg-white absolute top-0.5 right-0.5 rounded-[1px]"
                                title="Mini-carte avec cadre zoom"
                              />
                            )}
                          </div>
                        );
                      })}
                    </div>
                    <div className="text-[10px] text-slate-500">
                      Carte assemblée ≈ <strong>{assembledWcm} × {assembledHcm} cm</strong>
                    </div>
                  </div>
                </div>
              </div>

              {/* Content Selection: Courses + Overlays + Base Map */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {/* Courses to include */}
                <div className="p-3 rounded-xl border border-slate-200 space-y-2">
                  <div className="font-bold text-slate-800">
                    Parcours / traces à inclure
                  </div>
                  <div className="space-y-1 max-h-36 overflow-y-auto">
                    {courses.map((c) => (
                      <label
                        key={c.id}
                        className="flex items-center justify-between px-2 py-1 rounded-lg hover:bg-slate-50 cursor-pointer"
                      >
                        <span className="flex items-center gap-2 font-medium text-slate-800 truncate">
                          <span
                            className="w-3 h-3 rounded-full shrink-0"
                            style={{ backgroundColor: c.color }}
                          />
                          <span className="truncate">{c.name}</span>
                        </span>
                        <input
                          type="checkbox"
                          checked={selectedCourseIds.includes(c.id)}
                          onChange={() => toggleCourse(c.id)}
                          className="accent-teal-700 w-3.5 h-3.5"
                        />
                      </label>
                    ))}
                  </div>
                </div>

                {/* Elements & Base Map */}
                <div className="p-3 rounded-xl border border-slate-200 space-y-1.5">
                  <div className="font-bold text-slate-800 mb-1">
                    Éléments à afficher
                  </div>
                  <label className="flex items-center justify-between cursor-pointer">
                    <span>Fond de carte</span>
                    <input
                      type="checkbox"
                      checked={includeBaseMap}
                      onChange={(e) => setIncludeBaseMap(e.target.checked)}
                      className="accent-teal-700"
                    />
                  </label>
                  {includeBaseMap && (
                    <select
                      value={baseMapLayer}
                      onChange={(e) => setBaseMapLayer(e.target.value as MapLayerId)}
                      className="w-full px-2 py-1 rounded-lg border border-slate-300 text-[11px] bg-white"
                    >
                      {(Object.keys(MAP_LAYERS) as MapLayerId[]).map((id) => (
                        <option key={id} value={id}>
                          {MAP_LAYERS[id].name}
                        </option>
                      ))}
                    </select>
                  )}
                  <label className="flex items-center justify-between cursor-pointer">
                    <span>Flèches de signalétique</span>
                    <input
                      type="checkbox"
                      checked={includeSignageArrows}
                      onChange={(e) => setIncludeSignageArrows(e.target.checked)}
                      className="accent-teal-700"
                    />
                  </label>
                  <label className="flex items-center justify-between cursor-pointer">
                    <span>Postes signaleurs (S1, S2…)</span>
                    <input
                      type="checkbox"
                      checked={includeMarshals}
                      onChange={(e) => setIncludeMarshals(e.target.checked)}
                      className="accent-teal-700"
                    />
                  </label>
                  <label className="flex items-center justify-between cursor-pointer">
                    <span>Autres waypoints (ravitos, départ…)</span>
                    <input
                      type="checkbox"
                      checked={includeOtherWaypoints}
                      onChange={(e) => setIncludeOtherWaypoints(e.target.checked)}
                      className="accent-teal-700"
                    />
                  </label>
                  <label className="flex items-center justify-between cursor-pointer">
                    <span>Repères kilométriques (PK)</span>
                    <input
                      type="checkbox"
                      checked={includeKmMarkers}
                      onChange={(e) => setIncludeKmMarkers(e.target.checked)}
                      className="accent-teal-700"
                    />
                  </label>
                  <label className="flex items-center justify-between cursor-pointer">
                    <span>Mini-carte complète + cadre zoom (haut droit)</span>
                    <input
                      type="checkbox"
                      checked={showMiniMap}
                      onChange={(e) => setShowMiniMap(e.target.checked)}
                      className="accent-teal-700"
                    />
                  </label>
                  <label className="flex items-center justify-between cursor-pointer pt-1 border-t border-slate-100">
                    <span className="font-semibold">Optimiser Noir &amp; Blanc</span>
                    <input
                      type="checkbox"
                      checked={mapMonochrome}
                      onChange={(e) => setMapMonochrome(e.target.checked)}
                      className="accent-slate-900"
                    />
                  </label>
                </div>
              </div>
            </>
          ) : (
            /* === TAB 2: FICHES SIGNALEURS A4 === */
            <div className="space-y-4">
              {marshals.length === 0 ? (
                <div className="text-center py-8 text-slate-500 border border-dashed border-slate-200 rounded-xl">
                  Aucun poste signaleur n'est encore défini. Ajoutez-en dans la vue <strong>Signaleurs</strong> ou via <strong>Auto Intersections</strong>.
                </div>
              ) : (
                <>
                  {/* Color vs B&W Mode */}
                  <div className="grid grid-cols-2 gap-2.5">
                    <button
                      type="button"
                      onClick={() => setMarshalColorMode('color')}
                      className={`p-3 rounded-xl border text-left transition ${
                        marshalColorMode === 'color'
                          ? 'border-teal-600 bg-teal-50/70 ring-2 ring-teal-500/15'
                          : 'border-slate-200 hover:border-slate-300'
                      }`}
                    >
                      <div className="font-bold text-slate-900 flex items-center gap-1.5">
                        <FileText className="w-4 h-4 text-teal-700" />
                        <span>PDF Couleur sobre</span>
                      </div>
                      <p className="text-[11px] text-slate-600 mt-1">
                        Idéal pour envoi numérique (WhatsApp / email) ou impression couleur : tracés &amp; schéma aux couleurs des courses.
                      </p>
                    </button>

                    <button
                      type="button"
                      onClick={() => setMarshalColorMode('bw')}
                      className={`p-3 rounded-xl border text-left transition ${
                        marshalColorMode === 'bw'
                          ? 'border-slate-900 bg-slate-100 ring-2 ring-slate-900/15'
                          : 'border-slate-200 hover:border-slate-300'
                      }`}
                    >
                      <div className="font-bold text-slate-900 flex items-center gap-1.5">
                        <Printer className="w-4 h-4 text-slate-800" />
                        <span>Impression Noir &amp; Blanc optimisée</span>
                      </div>
                      <p className="text-[11px] text-slate-600 mt-1">
                        Fonds blancs économes en encre, contrastes renforcés et styles de traits distincts (plein/tirets/pointillés) par course.
                      </p>
                    </button>
                  </div>

                  {/* Map & Zoom settings */}
                  <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 grid grid-cols-1 sm:grid-cols-3 gap-3 items-center">
                    <label className="block sm:col-span-2">
                      <span className="text-[11px] font-semibold text-slate-700">
                        Fond de carte des fiches
                      </span>
                      <select
                        value={marshalBaseMap}
                        onChange={(e) =>
                          setMarshalBaseMap(e.target.value as MapLayerId)
                        }
                        className="w-full mt-1 px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs"
                      >
                        {(Object.keys(MAP_LAYERS) as MapLayerId[]).map((id) => (
                          <option key={id} value={id}>
                            {MAP_LAYERS[id].name}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="block">
                      <span className="text-[11px] font-semibold text-slate-700">
                        Zoom carrefour : <strong>z{marshalZoom}</strong>
                      </span>
                      <input
                        type="range"
                        min={15}
                        max={18}
                        value={marshalZoom}
                        onChange={(e) => setMarshalZoom(Number(e.target.value))}
                        className="w-full accent-teal-700 mt-1.5"
                      />
                    </label>
                  </div>

                  {/* Marshal selection list */}
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-slate-800">
                        Postes à exporter ({selectedMarshalIds.length}/{marshals.length} fiches A4)
                      </span>
                      <div className="flex items-center gap-2 text-[11px]">
                        <button
                          type="button"
                          onClick={() =>
                            setSelectedMarshalIds(marshals.map((m) => m.id))
                          }
                          className="text-teal-700 font-semibold hover:underline"
                        >
                          Tout cocher
                        </button>
                        <button
                          type="button"
                          onClick={() => setSelectedMarshalIds([])}
                          className="text-slate-500 hover:underline"
                        >
                          Aucun
                        </button>
                      </div>
                    </div>

                    <div className="max-h-44 overflow-y-auto border border-slate-200 rounded-xl divide-y divide-slate-100">
                      {marshals.map((m) => (
                        <label
                          key={m.id}
                          className="flex items-center justify-between px-3 py-2 hover:bg-slate-50 cursor-pointer"
                        >
                          <span className="flex items-center gap-2 min-w-0">
                            <span className="px-1.5 py-0.5 rounded-full bg-yellow-400 text-slate-950 font-mono font-black text-[10px] border border-slate-900 shrink-0">
                              S{m.marshalNumber ?? '?'}
                            </span>
                            <span className="font-semibold text-slate-800 truncate">
                              {m.name}
                            </span>
                          </span>
                          <input
                            type="checkbox"
                            checked={selectedMarshalIds.includes(m.id)}
                            onChange={() => toggleMarshal(m.id)}
                            className="accent-teal-700 w-4 h-4 shrink-0"
                          />
                        </label>
                      ))}
                    </div>
                  </div>

                  <div className="p-2.5 rounded-xl bg-teal-50/70 border border-teal-200 text-[11px] text-teal-950">
                    Chaque fiche A4 inclut : <strong>zoom carte</strong>, <strong>mini-carte de situation</strong>, <strong>GPS + lien Google Maps cliquable + QR code scannable</strong>, <strong>schéma directionnel arrivée/sortie par course</strong>, horaires, consignes, stationnement, débalisage et contacts PC Course.
                  </div>
                </>
              )}
            </div>
          )}

          {/* Progress Bar */}
          {isExporting && progress && (
            <div className="p-3 rounded-xl bg-slate-900 text-white space-y-1.5">
              <div className="flex items-center justify-between text-xs font-semibold">
                <span className="flex items-center gap-2">
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-teal-300" />
                  <span>{progress.label}</span>
                </span>
                <span className="font-mono">{progress.pct}%</span>
              </div>
              <div className="w-full h-1.5 bg-slate-700 rounded-full overflow-hidden">
                <div
                  className="h-full bg-teal-400 transition-all duration-200"
                  style={{ width: `${progress.pct}%` }}
                />
              </div>
            </div>
          )}
        </div>

        {/* Footer Actions */}
        <div className="px-5 py-3.5 border-t border-slate-200 bg-slate-50 flex items-center justify-between gap-2 shrink-0">
          <button
            type="button"
            disabled={isExporting}
            onClick={onClose}
            className="px-3.5 py-2 rounded-xl text-xs font-semibold text-slate-600 hover:bg-slate-200/60"
          >
            Fermer
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={
                isExporting || (tab === 'marshals' && selectedMarshalIds.length === 0)
              }
              onClick={() =>
                tab === 'map'
                  ? handleRunMapExport('print')
                  : handleRunMarshalExport('print')
              }
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-100 disabled:opacity-40 text-slate-800 text-xs font-bold transition"
            >
              <Printer className="w-4 h-4" />
              <span>Imprimer</span>
            </button>
            <button
              type="button"
              disabled={
                isExporting || (tab === 'marshals' && selectedMarshalIds.length === 0)
              }
              onClick={() =>
                tab === 'map'
                  ? handleRunMapExport('download')
                  : handleRunMarshalExport('download')
              }
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-teal-700 hover:bg-teal-800 disabled:opacity-40 text-white text-xs font-bold shadow-xs transition"
            >
              <Download className="w-4 h-4" />
              <span>
                {tab === 'map'
                  ? `Télécharger PDF (${format.toUpperCase()})`
                  : `Télécharger PDF (${selectedMarshalIds.length} fiche${
                      selectedMarshalIds.length > 1 ? 's' : ''
                    })`}
              </span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
