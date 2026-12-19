"use client";
import { useMemo, useRef, useState } from "react";
import { usePrefs } from "@/hooks/use-stores";
import { formatFiat } from "@/lib/util/format";

/** Minimal responsive SVG area chart with a hover crosshair. */
export function AreaChart({ points, height = 180 }: { points: [number, number][]; height?: number }) {
  const { fiat } = usePrefs();
  const ref = useRef<SVGSVGElement>(null);
  const [hover, setHover] = useState<number | null>(null);
  const W = 600;
  const { path, area, min, max, xs, ys } = useMemo(() => {
    if (points.length < 2) return { path: "", area: "", min: 0, max: 0, xs: [] as number[], ys: [] as number[] };
    const vals = points.map((p) => p[1]);
    const min = Math.min(...vals);
    const max = Math.max(...vals);
    const span = max - min || Math.abs(max) || 1;
    const t0 = points[0][0];
    const t1 = points[points.length - 1][0];
    const xs = points.map((p) => ((p[0] - t0) / (t1 - t0 || 1)) * W);
    const ys = points.map((p) => height - 8 - ((p[1] - min) / span) * (height - 24));
    const path = xs.map((x, i) => `${i ? "L" : "M"}${x.toFixed(1)},${ys[i].toFixed(1)}`).join(" ");
    return { path, area: `${path} L${W},${height} L0,${height} Z`, min, max, xs, ys };
  }, [points, height]);
  if (points.length < 2) return null;
  const up = points[points.length - 1][1] >= points[0][1];
  const color = up ? "var(--success)" : "var(--danger)";
  const hp = hover !== null ? points[hover] : null;
  return (
    <div className="relative">
      <svg
        ref={ref}
        viewBox={`0 0 ${W} ${height}`}
        preserveAspectRatio="none"
        className="h-[180px] w-full touch-none"
        style={{ height }}
        onPointerMove={(e) => {
          const r = ref.current!.getBoundingClientRect();
          const x = ((e.clientX - r.left) / r.width) * W;
          let best = 0;
          for (let i = 1; i < xs.length; i++) if (Math.abs(xs[i] - x) < Math.abs(xs[best] - x)) best = i;
          setHover(best);
        }}
        onPointerLeave={() => setHover(null)}
        role="img"
        aria-label={`Chart from ${formatFiat(points[0][1], fiat)} to ${formatFiat(points[points.length - 1][1], fiat)}; range ${formatFiat(min, fiat)} to ${formatFiat(max, fiat)}`}
      >
        <defs>
          <linearGradient id="area-fill" x1="0" x2="0" y1="0" y2="1">
            <stop offset="0%" stopColor={color} stopOpacity="0.16" />
            <stop offset="100%" stopColor={color} stopOpacity="0" />
          </linearGradient>
        </defs>
        <path d={area} fill="url(#area-fill)" />
        <path d={path} fill="none" stroke={color} strokeWidth="1.75" vectorEffect="non-scaling-stroke" />
        {hover !== null && (
          <>
            <line x1={xs[hover]} x2={xs[hover]} y1={0} y2={height} stroke="var(--border)" vectorEffect="non-scaling-stroke" />
            <circle cx={xs[hover]} cy={ys[hover]} r="3.5" fill={color} vectorEffect="non-scaling-stroke" />
          </>
        )}
      </svg>
      {hp && (
        <div className="pointer-events-none absolute left-2 top-2 rounded-md border bg-card px-2 py-1 text-xs shadow-sm">
          <span className="tabular font-medium">{formatFiat(hp[1], fiat)}</span>
          <span className="ml-2 text-muted-foreground">{new Date(hp[0]).toLocaleString(undefined, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" })}</span>
        </div>
      )}
    </div>
  );
}
