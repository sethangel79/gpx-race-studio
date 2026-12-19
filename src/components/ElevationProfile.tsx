import React, { useMemo, useRef, useState } from 'react';
import { ChevronDown, ChevronUp, Mountain, TrendingDown, TrendingUp } from 'lucide-react';
import { MergedPoint, RaceWaypoint, SegmentStats } from '../types/gpx';
import { formatDistance } from '../utils/geometry';
import { WAYPOINT_META } from '../utils/waypointMeta';

interface ElevationProfileProps {
  mergedPoints: MergedPoint[];
  stats: SegmentStats;
  waypoints: RaceWaypoint[];
  unifiedColorView: boolean;
  collapsed: boolean;
  onToggleCollapsed: () => void;
  onHoverPoint: (point: MergedPoint | null) => void;
  onClickPoint: (point: MergedPoint) => void;
  onRequestElevations: () => void;
}

export const ElevationProfile: React.FC<ElevationProfileProps> = ({
  mergedPoints,
  stats,
  waypoints,
  unifiedColorView,
  collapsed,
  onToggleCollapsed,
  onHoverPoint,
  onClickPoint,
  onRequestElevations,
}) => {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  // Downsample for SVG rendering when huge (> 600 points)
  const chartPoints = useMemo(() => {
    const withEle = mergedPoints.filter((p) => typeof p.ele === 'number');
    if (withEle.length < 2) return [];
    const maxSamples = 600;
    if (withEle.length <= maxSamples) return withEle;
    const stride = (withEle.length - 1) / (maxSamples - 1);
    const sampled: MergedPoint[] = [];
    for (let i = 0; i < maxSamples; i++) {
      sampled.push(withEle[Math.round(i * stride)]);
    }
    return sampled;
  }, [mergedPoints]);

  const width = 1000;
  const height = 148;
  const padLeft = 44;
  const padRight = 18;
  const padTop = 18;
  const padBottom = 22;
  const innerW = width - padLeft - padRight;
  const innerH = height - padTop - padBottom;

  const { totalDist, minEle, maxEle, eleRange } = useMemo(() => {
    if (chartPoints.length < 2) {
      return { totalDist: 1, minEle: 0, maxEle: 100, eleRange: 100 };
    }
    const dist = Math.max(1, chartPoints[chartPoints.length - 1].cumDist);
    let min = Infinity;
    let max = -Infinity;
    for (const p of chartPoints) {
      const e = p.ele ?? 0;
      if (e < min) min = e;
      if (e > max) max = e;
    }
    const rawRange = max - min;
    const margin = Math.max(15, rawRange * 0.12);
    const paddedMin = Math.floor((min - margin) / 10) * 10;
    const paddedMax = Math.ceil((max + margin) / 10) * 10;
    return {
      totalDist: dist,
      minEle: paddedMin,
      maxEle: paddedMax,
      eleRange: Math.max(20, paddedMax - paddedMin),
    };
  }, [chartPoints]);

  const toX = (cumDist: number) => padLeft + (cumDist / totalDist) * innerW;
  const toY = (ele: number) => padTop + innerH - ((ele - minEle) / eleRange) * innerH;

  // Group contiguous segments for colored strokes
  const segmentPaths = useMemo(() => {
    if (chartPoints.length < 2) return [];
    const groups: Array<{ color: string; pts: MergedPoint[] }> = [];
    for (const p of chartPoints) {
      const color = unifiedColorView ? '#0f766e' : p.segmentColor;
      const last = groups[groups.length - 1];
      if (!last || last.color !== color) {
        if (last) {
          // Connect smoothly to previous group's last point
          groups.push({ color, pts: [last.pts[last.pts.length - 1], p] });
        } else {
          groups.push({ color, pts: [p] });
        }
      } else {
        last.pts.push(p);
      }
    }
    return groups.map((g) => {
      const lineD = g.pts
        .map((p, i) => `${i === 0 ? 'M' : 'L'}${toX(p.cumDist).toFixed(1)},${toY(p.ele ?? 0).toFixed(1)}`)
        .join(' ');
      const firstX = toX(g.pts[0].cumDist).toFixed(1);
      const lastX = toX(g.pts[g.pts.length - 1].cumDist).toFixed(1);
      const baseY = (padTop + innerH).toFixed(1);
      const areaD = `${lineD} L${lastX},${baseY} L${firstX},${baseY} Z`;
      return { color: g.color, lineD, areaD };
    });
  }, [chartPoints, unifiedColorView, totalDist, minEle, eleRange]);

  // Compute slope % at hovered point
  const hoveredData = useMemo(() => {
    if (hoverIdx === null || !chartPoints[hoverIdx]) return null;
    const pt = chartPoints[hoverIdx];
    const prev = chartPoints[Math.max(0, hoverIdx - 2)];
    const next = chartPoints[Math.min(chartPoints.length - 1, hoverIdx + 2)];
    const dDist = next.cumDist - prev.cumDist;
    const dEle = (next.ele ?? 0) - (prev.ele ?? 0);
    const slope = dDist > 5 ? (dEle / dDist) * 100 : 0;
    return { pt, slope };
  }, [hoverIdx, chartPoints]);

  const handlePointerMove = (e: React.MouseEvent<SVGSVGElement>) => {
    if (chartPoints.length < 2 || !svgRef.current) return;
    const rect = svgRef.current.getBoundingClientRect();
    const relX = ((e.clientX - rect.left) / rect.width) * width;
    const clampedX = Math.max(padLeft, Math.min(padLeft + innerW, relX));
    const targetDist = ((clampedX - padLeft) / innerW) * totalDist;

    // Binary search nearest cumDist
    let lo = 0;
    let hi = chartPoints.length - 1;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (chartPoints[mid].cumDist < targetDist) lo = mid + 1;
      else hi = mid;
    }
    setHoverIdx(lo);
    onHoverPoint(chartPoints[lo]);
  };

  const handlePointerLeave = () => {
    setHoverIdx(null);
    onHoverPoint(null);
  };

  const handleClick = () => {
    if (hoverIdx !== null && chartPoints[hoverIdx]) {
      onClickPoint(chartPoints[hoverIdx]);
    }
  };

  // Horizontal Y grid ticks
  const yTicks = [0, 0.5, 1].map((t) => Math.round(minEle + t * eleRange));
  // Distance X grid ticks
  const xTickCount = 5;
  const xTicks = Array.from({ length: xTickCount + 1 }, (_, i) => (totalDist * i) / xTickCount);

  // Waypoints along profile
  const profileWaypoints = useMemo(() => {
    if (chartPoints.length < 2) return [];
    return waypoints
      .filter((w) => w.pkMeters !== undefined && w.pkMeters <= totalDist * 1.01)
      .map((w) => {
        const pk = Math.min(totalDist, w.pkMeters!);
        // Find elevation on chart
        let lo = 0;
        let hi = chartPoints.length - 1;
        while (lo < hi) {
          const mid = (lo + hi) >> 1;
          if (chartPoints[mid].cumDist < pk) lo = mid + 1;
          else hi = mid;
        }
        const ele = w.ele ?? chartPoints[lo]?.ele ?? minEle;
        return { wp: w, x: toX(pk), y: toY(ele) };
      });
  }, [waypoints, chartPoints, totalDist, minEle, eleRange]);

  return (
    <div className="bg-white border-t border-slate-200 shadow-[0_-4px_12px_rgba(15,23,42,0.06)] z-[400] select-none">
      {/* Header bar */}
      <div className="flex items-center justify-between px-4 py-1.5 border-b border-slate-100 bg-slate-50/80">
        <div className="flex items-center gap-4 text-xs">
          <button
            type="button"
            onClick={onToggleCollapsed}
            className="flex items-center gap-1.5 font-semibold text-slate-800 hover:text-teal-700"
          >
            <Mountain className="w-4 h-4 text-teal-700" />
            <span>Profil altimétrique</span>
            {collapsed ? (
              <ChevronUp className="w-3.5 h-3.5 text-slate-400" />
            ) : (
              <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
            )}
          </button>

          {mergedPoints.length > 0 && (
            <div className="hidden sm:flex items-center gap-3 font-mono text-[11px] text-slate-600">
              <span className="font-semibold text-slate-900">
                {formatDistance(stats.distanceMeters)}
              </span>
              {stats.hasElevation && (
                <>
                  <span className="inline-flex items-center gap-0.5 text-emerald-700 font-semibold">
                    <TrendingUp className="w-3.5 h-3.5" />+{stats.elevationGain} m
                  </span>
                  <span className="inline-flex items-center gap-0.5 text-rose-600 font-semibold">
                    <TrendingDown className="w-3.5 h-3.5" />-{stats.elevationLoss} m
                  </span>
                  <span className="text-slate-500">
                    Min {stats.minEle} m • Max {stats.maxEle} m
                  </span>
                </>
              )}
            </div>
          )}
        </div>

        {/* Live hovered stats */}
        {hoveredData && !collapsed && (
          <div className="flex items-center gap-3 text-[11px] font-mono bg-slate-900 text-white px-2.5 py-0.5 rounded-full">
            <span className="text-teal-300 font-semibold">
              PK {(hoveredData.pt.cumDist / 1000).toFixed(2)} km
            </span>
            <span>{Math.round(hoveredData.pt.ele ?? 0)} m</span>
            <span
              className={
                hoveredData.slope > 8
                  ? 'text-rose-300'
                  : hoveredData.slope < -8
                  ? 'text-sky-300'
                  : 'text-slate-300'
              }
            >
              {hoveredData.slope >= 0 ? '+' : ''}
              {hoveredData.slope.toFixed(1)}%
            </span>
            <span className="hidden md:inline text-slate-400 font-sans truncate max-w-[180px]">
              {hoveredData.pt.segmentName}
            </span>
          </div>
        )}
      </div>

      {/* Chart Area */}
      {!collapsed && (
        <div className="h-[154px] w-full px-2 py-1 relative">
          {chartPoints.length < 2 ? (
            <div className="h-full flex flex-col items-center justify-center text-xs text-slate-500 gap-2">
              {mergedPoints.length >= 2 ? (
                <>
                  <span>Aucune donnée d'altitude dans les fichiers GPX importés.</span>
                  <button
                    type="button"
                    onClick={onRequestElevations}
                    className="px-3 py-1 rounded-lg bg-teal-700 text-white font-semibold hover:bg-teal-800 transition"
                  >
                    Récupérer les altitudes gratuitement (IGN / Open-Meteo)
                  </button>
                </>
              ) : (
                <span>Importez ou tracez un parcours pour afficher son profil altimétrique.</span>
              )}
            </div>
          ) : (
            <svg
              ref={svgRef}
              viewBox={`0 0 ${width} ${height}`}
              preserveAspectRatio="none"
              className="w-full h-full cursor-crosshair overflow-visible"
              onMouseMove={handlePointerMove}
              onMouseLeave={handlePointerLeave}
              onClick={handleClick}
            >
              {/* Horizontal grid */}
              {yTicks.map((val, idx) => {
                const y = toY(val);
                return (
                  <g key={idx}>
                    <line
                      x1={padLeft}
                      x2={width - padRight}
                      y1={y}
                      y2={y}
                      stroke="#e2e8f0"
                      strokeDasharray="3,3"
                      strokeWidth="1"
                    />
                    <text
                      x={padLeft - 6}
                      y={y + 3}
                      textAnchor="end"
                      fill="#64748b"
                      fontSize="10"
                      fontFamily="monospace"
                    >
                      {val}m
                    </text>
                  </g>
                );
              })}

              {/* Vertical distance ticks */}
              {xTicks.map((d, idx) => {
                const x = toX(d);
                return (
                  <g key={idx}>
                    <line
                      x1={x}
                      x2={x}
                      y1={padTop}
                      y2={padTop + innerH}
                      stroke="#f1f5f9"
                      strokeWidth="1"
                    />
                    <text
                      x={x}
                      y={height - 5}
                      textAnchor="middle"
                      fill="#64748b"
                      fontSize="10"
                      fontFamily="monospace"
                    >
                      {(d / 1000).toFixed(d >= 10000 ? 0 : 1)} km
                    </text>
                  </g>
                );
              })}

              {/* Colored segment areas & strokes */}
              {segmentPaths.map((seg, i) => (
                <g key={i}>
                  <path d={seg.areaD} fill={seg.color} fillOpacity="0.16" />
                  <path
                    d={seg.lineD}
                    fill="none"
                    stroke={seg.color}
                    strokeWidth="2.4"
                    strokeLinejoin="round"
                    vectorEffect="non-scaling-stroke"
                  />
                </g>
              ))}

              {/* Waypoint markers along profile */}
              {profileWaypoints.map(({ wp, x, y }) => {
                const meta = WAYPOINT_META[wp.category];
                return (
                  <g key={wp.id}>
                    <line
                      x1={x}
                      x2={x}
                      y1={padTop}
                      y2={y}
                      stroke={meta.bgColor}
                      strokeWidth="1"
                      strokeDasharray="2,2"
                      opacity="0.55"
                    />
                    <circle
                      cx={x}
                      cy={y}
                      r="3.8"
                      fill={meta.bgColor}
                      stroke="#ffffff"
                      strokeWidth="1.4"
                    >
                      <title>{`${wp.name} (${meta.label})`}</title>
                    </circle>
                  </g>
                );
              })}

              {/* Hover crosshair */}
              {hoveredData && (
                <g pointerEvents="none">
                  <line
                    x1={toX(hoveredData.pt.cumDist)}
                    x2={toX(hoveredData.pt.cumDist)}
                    y1={padTop}
                    y2={padTop + innerH}
                    stroke="#f97316"
                    strokeWidth="1.5"
                    strokeDasharray="4,3"
                  />
                  <circle
                    cx={toX(hoveredData.pt.cumDist)}
                    cy={toY(hoveredData.pt.ele ?? 0)}
                    r="5"
                    fill="#f97316"
                    stroke="#ffffff"
                    strokeWidth="2"
                  />
                </g>
              )}
            </svg>
          )}
        </div>
      )}
    </div>
  );
};
