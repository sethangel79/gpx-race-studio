import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeftRight,
  ChevronDown,
  ChevronUp,
  GitBranch,
  RefreshCw,
  Wand2,
  X,
} from 'lucide-react';
import {
  LoopSplicePreview,
  TrackSegment,
} from '../types/gpx';
import {
  analyzeLoopSplice,
  ApplyLoopSpliceParams,
  computeCumulativeDistances,
  distanceMeters,
  formatDistance,
} from '../utils/geometry';

interface LoopSpliceModalProps {
  isOpen: boolean;
  segments: TrackSegment[];
  initialBaseId: string | null;
  initialLoopId: string | null;
  onClose: () => void;
  onPreviewChange: (preview: LoopSplicePreview | null) => void;
  onApply: (params: ApplyLoopSpliceParams) => void;
}

export const LoopSpliceModal: React.FC<LoopSpliceModalProps> = ({
  isOpen,
  segments,
  initialBaseId,
  initialLoopId,
  onClose,
  onPreviewChange,
  onApply,
}) => {
  const validSegments = useMemo(
    () => segments.filter((s) => s.points.length >= 2),
    [segments]
  );

  const [baseId, setBaseId] = useState<string>('');
  const [loopId, setLoopId] = useState<string>('');
  const [reverseLoop, setReverseLoop] = useState(false);
  const [exitIdx, setExitIdx] = useState(0);
  const [rejoinIdx, setRejoinIdx] = useState(0);
  const [loopStartIdx, setLoopStartIdx] = useState(0);
  const [loopEndIdx, setLoopEndIdx] = useState(0);
  const [showLoopTrim, setShowLoopTrim] = useState(false);
  const [mergeIntoSingle, setMergeIntoSingle] = useState(false);

  // Initialize base & loop when opened
  useEffect(() => {
    if (!isOpen || validSegments.length < 2) {
      onPreviewChange(null);
      return;
    }

    const chosenBase =
      validSegments.find((s) => s.id === initialBaseId)?.id ?? validSegments[0].id;
    const chosenLoop =
      validSegments.find((s) => s.id === initialLoopId && s.id !== chosenBase)?.id ??
      validSegments.find((s) => s.id !== chosenBase)?.id ??
      '';

    setBaseId(chosenBase);
    setLoopId(chosenLoop);
    setReverseLoop(false);
    setShowLoopTrim(false);
    setMergeIntoSingle(false);
  }, [isOpen, initialBaseId, initialLoopId, validSegments.length]);

  const baseSeg = validSegments.find((s) => s.id === baseId) ?? null;
  const loopSeg = validSegments.find((s) => s.id === loopId) ?? null;

  const orientedLoopPts = useMemo(() => {
    if (!loopSeg) return [];
    return reverseLoop ? [...loopSeg.points].reverse() : loopSeg.points;
  }, [loopSeg, reverseLoop]);

  // Reset loop trim bounds when loop segment or direction changes
  useEffect(() => {
    if (!loopSeg) return;
    setLoopStartIdx(0);
    setLoopEndIdx(Math.max(0, loopSeg.points.length - 1));
  }, [loopSeg?.id, reverseLoop]);

  // Auto-snap exitIdx & rejoinIdx whenever baseSeg, loopSeg, reverseLoop, or loop trims change
  useEffect(() => {
    if (!isOpen || !baseSeg || !loopSeg) return;
    const analysis = analyzeLoopSplice(
      baseSeg,
      loopSeg,
      reverseLoop,
      loopStartIdx,
      loopEndIdx || loopSeg.points.length - 1
    );
    if (analysis) {
      setExitIdx(analysis.exitIdx);
      setRejoinIdx(analysis.rejoinIdx);
    }
  }, [isOpen, baseSeg?.id, loopSeg?.id, reverseLoop, loopStartIdx, loopEndIdx]);

  const baseCum = useMemo(
    () => (baseSeg ? computeCumulativeDistances(baseSeg.points) : []),
    [baseSeg]
  );
  const loopCum = useMemo(
    () => computeCumulativeDistances(orientedLoopPts),
    [orientedLoopPts]
  );

  // Push live map preview markers
  useEffect(() => {
    if (!isOpen || !baseSeg || !loopSeg || orientedLoopPts.length < 2) {
      onPreviewChange(null);
      return;
    }
    const safeExit = Math.max(0, Math.min(exitIdx, baseSeg.points.length - 1));
    const safeRejoin = Math.max(0, Math.min(rejoinIdx, baseSeg.points.length - 1));
    const safeLoopStart = Math.max(0, Math.min(loopStartIdx, orientedLoopPts.length - 1));
    const safeLoopEnd = Math.max(
      safeLoopStart,
      Math.min(loopEndIdx, orientedLoopPts.length - 1)
    );

    onPreviewChange({
      baseSegmentId: baseSeg.id,
      loopSegmentId: loopSeg.id,
      exitPoint: baseSeg.points[safeExit],
      rejoinPoint: baseSeg.points[safeRejoin],
      loopStartPoint: orientedLoopPts[safeLoopStart],
      loopEndPoint: orientedLoopPts[safeLoopEnd],
    });
  }, [
    isOpen,
    baseSeg,
    loopSeg,
    orientedLoopPts,
    exitIdx,
    rejoinIdx,
    loopStartIdx,
    loopEndIdx,
    onPreviewChange,
  ]);

  if (!isOpen || !baseSeg || !loopSeg) return null;

  const safeExit = Math.max(0, Math.min(exitIdx, baseSeg.points.length - 1));
  const safeRejoin = Math.max(0, Math.min(rejoinIdx, baseSeg.points.length - 1));
  const safeLoopStart = Math.max(0, Math.min(loopStartIdx, orientedLoopPts.length - 1));
  const safeLoopEnd = Math.max(
    safeLoopStart,
    Math.min(loopEndIdx, orientedLoopPts.length - 1)
  );

  const baseTotal = baseCum[baseCum.length - 1] ?? 0;
  const exitPk = baseCum[safeExit] ?? 0;
  const rejoinPk = baseCum[safeRejoin] ?? 0;
  const part1Dist = exitPk;
  const loopDist = Math.max(0, (loopCum[safeLoopEnd] ?? 0) - (loopCum[safeLoopStart] ?? 0));
  const part3Dist = Math.max(0, baseTotal - rejoinPk);
  const exitGap = distanceMeters(baseSeg.points[safeExit], orientedLoopPts[safeLoopStart]);
  const rejoinGap = distanceMeters(orientedLoopPts[safeLoopEnd], baseSeg.points[safeRejoin]);
  const newTotalDist = part1Dist + loopDist + part3Dist;

  const isCommonSection = safeRejoin < safeExit;
  const isClosedLoop = safeRejoin === safeExit;
  const commonOrSkippedMeters = Math.abs(exitPk - rejoinPk);

  const handleSwapBaseAndLoop = () => {
    const oldBase = baseId;
    setBaseId(loopId);
    setLoopId(oldBase);
    setReverseLoop(false);
  };

  const handleAutoSnap = () => {
    const analysis = analyzeLoopSplice(
      baseSeg,
      loopSeg,
      reverseLoop,
      safeLoopStart,
      safeLoopEnd
    );
    if (analysis) {
      setExitIdx(analysis.exitIdx);
      setRejoinIdx(analysis.rejoinIdx);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onApply({
      baseSegmentId: baseSeg.id,
      loopSegmentId: loopSeg.id,
      exitIdx: safeExit,
      rejoinIdx: safeRejoin,
      reverseLoop,
      loopStartIdx: safeLoopStart,
      loopEndIdx: safeLoopEnd,
      mergeIntoSingle,
    });
    onPreviewChange(null);
    onClose();
  };

  return (
    <div className="fixed top-[60px] left-[360px] max-w-[440px] w-[calc(100vw-24px)] max-h-[calc(100vh-76px)] z-[950] bg-white rounded-2xl shadow-2xl border border-slate-200 flex flex-col overflow-hidden">
      {/* Header */}
      <div className="flex items-center justify-between px-4 py-3 border-b border-slate-200 bg-teal-50/70 shrink-0">
        <div className="flex items-center gap-2">
          <div className="w-7 h-7 rounded-lg bg-teal-700 text-white flex items-center justify-center">
            <GitBranch className="w-4 h-4" />
          </div>
          <div>
            <h2 className="text-sm font-bold text-slate-900">
              Insérer une boucle / variante
            </h2>
            <p className="text-[11px] text-slate-500">
              Recalcule automatiquement les PK sans fausse liaison
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => {
            onPreviewChange(null);
            onClose();
          }}
          className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200/70"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Body */}
      <form onSubmit={handleSubmit} className="p-4 space-y-3.5 overflow-y-auto text-xs">
        {/* Segment selectors */}
        <div className="space-y-2">
          <div>
            <label className="block text-[11px] font-semibold text-slate-600 mb-1">
              Parcours principal (support)
            </label>
            <select
              value={baseId}
              onChange={(e) => {
                const nextBase = e.target.value;
                setBaseId(nextBase);
                if (nextBase === loopId) {
                  const other = validSegments.find((s) => s.id !== nextBase);
                  if (other) setLoopId(other.id);
                }
              }}
              className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-800 outline-none focus:border-teal-500"
            >
              {validSegments.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} ({formatDistance(computeCumulativeDistances(s.points).slice(-1)[0] ?? 0)})
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-2">
            <div className="flex-1">
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                Boucle / variante à insérer
              </label>
              <select
                value={loopId}
                onChange={(e) => setLoopId(e.target.value)}
                className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-800 outline-none focus:border-teal-500"
              >
                {validSegments
                  .filter((s) => s.id !== baseId)
                  .map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} ({formatDistance(computeCumulativeDistances(s.points).slice(-1)[0] ?? 0)})
                    </option>
                  ))}
              </select>
            </div>

            <div className="flex flex-col gap-1 pt-4">
              <button
                type="button"
                onClick={handleSwapBaseAndLoop}
                className="p-1.5 rounded-lg border border-slate-200 hover:bg-slate-100 text-slate-600"
                title="Permuter parcours principal et boucle"
              >
                <RefreshCw className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          <div className="flex items-center justify-between gap-2 pt-0.5">
            <button
              type="button"
              onClick={() => setReverseLoop((r) => !r)}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-[11px] font-semibold transition ${
                reverseLoop
                  ? 'border-purple-500 bg-purple-50 text-purple-900'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              <ArrowLeftRight className="w-3.5 h-3.5" />
              <span>
                {reverseLoop ? 'Sens de la boucle inversé' : 'Inverser le sens de la boucle'}
              </span>
            </button>

            <button
              type="button"
              onClick={handleAutoSnap}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-teal-50 text-teal-800 text-[11px] font-semibold transition"
              title="Recaler automatiquement sur les points les plus proches"
            >
              <Wand2 className="w-3 h-3" />
              <span>Auto-caler</span>
            </button>
          </div>
        </div>

        {/* Exit & Rejoin sliders */}
        <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5">
          {/* Exit point */}
          <div>
            <div className="flex items-center justify-between text-[11px] mb-1">
              <span className="font-bold text-emerald-800 flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-emerald-600 inline-block" />
                Embranchement (sortie vers la boucle)
              </span>
              <span className="font-mono font-bold text-slate-900">
                PK {(exitPk / 1000).toFixed(2)} km
              </span>
            </div>
            <input
              type="range"
              min={0}
              max={Math.max(0, baseSeg.points.length - 1)}
              value={safeExit}
              onChange={(e) => setExitIdx(Number(e.target.value))}
              className="w-full accent-emerald-600"
            />
            <div className="flex justify-between text-[10px] text-slate-500">
              <span>Point #{safeExit + 1} / {baseSeg.points.length}</span>
              <span className={exitGap > 80 ? 'text-amber-700 font-semibold' : 'text-emerald-700'}>
                Écart entrée : {formatDistance(exitGap)}
              </span>
            </div>
          </div>

          {/* Rejoin point */}
          <div className="pt-2 border-t border-slate-200">
            <div className="flex items-center justify-between text-[11px] mb-1">
              <span className="font-bold text-purple-800 flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-purple-600 inline-block" />
                Retour sur le parcours principal
              </span>
              <span className="font-mono font-bold text-slate-900">
                PK {(rejoinPk / 1000).toFixed(2)} km
              </span>
            </div>
            <input
              type="range"
              min={0}
              max={Math.max(0, baseSeg.points.length - 1)}
              value={safeRejoin}
              onChange={(e) => setRejoinIdx(Number(e.target.value))}
              className="w-full accent-purple-600"
            />
            <div className="flex justify-between text-[10px] text-slate-500">
              <span>Point #{safeRejoin + 1} / {baseSeg.points.length}</span>
              <span className={rejoinGap > 80 ? 'text-amber-700 font-semibold' : 'text-purple-700'}>
                Écart retour : {formatDistance(rejoinGap)}
              </span>
            </div>
          </div>

          {/* Optional loop head/tail trim */}
          <div className="pt-1.5 border-t border-slate-200">
            <button
              type="button"
              onClick={() => setShowLoopTrim((v) => !v)}
              className="flex items-center justify-between w-full text-[11px] font-semibold text-slate-600 hover:text-slate-900"
            >
              <span>Ajuster le début / fin de la boucle (si chevauchement)</span>
              {showLoopTrim ? (
                <ChevronUp className="w-3.5 h-3.5" />
              ) : (
                <ChevronDown className="w-3.5 h-3.5" />
              )}
            </button>
            {showLoopTrim && (
              <div className="mt-2 space-y-2">
                <label className="block text-[11px] text-slate-600">
                  <span className="flex justify-between">
                    <span>Début de la boucle :</span>
                    <span className="font-mono">Pt #{safeLoopStart + 1}</span>
                  </span>
                  <input
                    type="range"
                    min={0}
                    max={Math.max(0, safeLoopEnd - 1)}
                    value={safeLoopStart}
                    onChange={(e) => setLoopStartIdx(Number(e.target.value))}
                    className="w-full accent-teal-600"
                  />
                </label>
                <label className="block text-[11px] text-slate-600">
                  <span className="flex justify-between">
                    <span>Fin de la boucle :</span>
                    <span className="font-mono">Pt #{safeLoopEnd + 1}</span>
                  </span>
                  <input
                    type="range"
                    min={Math.min(orientedLoopPts.length - 1, safeLoopStart + 1)}
                    max={Math.max(0, orientedLoopPts.length - 1)}
                    value={safeLoopEnd}
                    onChange={(e) => setLoopEndIdx(Number(e.target.value))}
                    className="w-full accent-teal-600"
                  />
                </label>
              </div>
            )}
          </div>
        </div>

        {/* Recalculated Course Itinerary Preview */}
        <div className="p-3 rounded-xl bg-teal-50/60 border border-teal-200 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wide text-teal-900">
              Itinéraire recalculé
            </span>
            <span
              className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                isCommonSection
                  ? 'bg-purple-100 text-purple-900'
                  : isClosedLoop
                  ? 'bg-emerald-100 text-emerald-900'
                  : 'bg-blue-100 text-blue-900'
              }`}
            >
              {isCommonSection
                ? `Tronçon commun ×2 (${formatDistance(commonOrSkippedMeters)})`
                : isClosedLoop
                ? 'Boucle fermée'
                : `Variante (${formatDistance(commonOrSkippedMeters)} remplacés)`}
            </span>
          </div>

          <div className="space-y-1 text-[11px] font-mono text-slate-700">
            {part1Dist > 0 && (
              <div className="flex justify-between">
                <span className="font-sans">1. Départ → Embranchement</span>
                <span>
                  PK 0.00 → {(part1Dist / 1000).toFixed(2)} km
                </span>
              </div>
            )}
            <div className="flex justify-between text-teal-900 font-semibold">
              <span className="font-sans">2. Boucle insérée (+{formatDistance(loopDist)})</span>
              <span>
                PK {(part1Dist / 1000).toFixed(2)} → {((part1Dist + loopDist) / 1000).toFixed(2)} km
              </span>
            </div>
            {part3Dist > 0 && (
              <div className="flex justify-between">
                <span className="font-sans">
                  3. Retour (PK {(rejoinPk / 1000).toFixed(2)}) → Arrivée
                </span>
                <span>
                  PK {((part1Dist + loopDist) / 1000).toFixed(2)} → {(newTotalDist / 1000).toFixed(2)} km
                </span>
              </div>
            )}
          </div>

          <div className="pt-1.5 border-t border-teal-200 flex items-center justify-between">
            <span className="text-xs font-bold text-slate-900">
              Nouvelle distance totale
            </span>
            <span className="text-sm font-extrabold font-mono text-teal-800">
              {formatDistance(newTotalDist)}
            </span>
          </div>
        </div>

        {/* Merge option */}
        <label className="flex items-center gap-2 text-[11px] text-slate-700 cursor-pointer select-none">
          <input
            type="checkbox"
            checked={mergeIntoSingle}
            onChange={(e) => setMergeIntoSingle(e.target.checked)}
            className="accent-teal-700 w-3.5 h-3.5"
          />
          <span>
            Fusionner immédiatement en 1 seule trace continue (sinon conserve 3 tronçons ordonnés)
          </span>
        </label>

        {/* Actions */}
        <div className="flex items-center justify-end gap-2 pt-1">
          <button
            type="button"
            onClick={() => {
              onPreviewChange(null);
              onClose();
            }}
            className="px-3 py-1.5 rounded-lg text-xs font-semibold text-slate-600 hover:bg-slate-100"
          >
            Annuler
          </button>
          <button
            type="submit"
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-xs font-bold shadow-xs transition"
          >
            <GitBranch className="w-3.5 h-3.5" />
            <span>Insérer & recalculer les km</span>
          </button>
        </div>
      </form>
    </div>
  );
};
