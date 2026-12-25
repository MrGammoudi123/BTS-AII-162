export type Series = { label: string; color: string; points: [number, number][]; dashed?: boolean };
export type Marker = { x: number; label: string };

export function LineChart({
  series, yMin = 0, yMax, unit, xLabel, markers = [], threshold,
}: {
  series: Series[]; yMin?: number; yMax: number; unit: string; xLabel: [string, string];
  markers?: Marker[]; threshold?: { y: number; label: string };
}) {
  const W = 320, H = 170, L = 30, R = 8, T = 18, B = 24;
  const xs = series.flatMap((s) => s.points.map((p) => p[0]));
  const x0 = xs.length ? Math.min(...xs) : 0;
  const x1 = xs.length ? Math.max(...xs, x0 + 0.001) : 1;
  const top = Math.max(yMax, ...series.flatMap((s) => s.points.map((p) => p[1])));
  const X = (x: number) => L + ((x - x0) / (x1 - x0)) * (W - L - R);
  const Y = (y: number) => T + (1 - (y - yMin) / (top - yMin)) * (H - T - B);
  const fmt = (v: number) => (v >= 1000 ? `${(v / 1000).toFixed(0)}k` : v >= 10 ? v.toFixed(0) : v.toFixed(1));
  return (
    <figure>
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label={`Graphique (${unit})`}>
        {[0, 0.5, 1].map((k) => {
          const v = yMin + (top - yMin) * k;
          return (
            <g key={k}>
              <line x1={L} x2={W - R} y1={Y(v)} y2={Y(v)} stroke="#ffffff1f" />
              <text x={L - 4} y={Y(v) + 3} textAnchor="end" fontSize="9" fill="#9fb6c4">{fmt(v)}</text>
            </g>
          );
        })}
        <text x={2} y={9} fontSize="9" fill="#9fb6c4">{unit}</text>
        {markers.map((m) => (
          <g key={m.label}>
            <line x1={X(m.x)} x2={X(m.x)} y1={T} y2={H - B} stroke="#ffffff2a" strokeDasharray="2 3" />
            <text x={X(m.x)} y={H - B + 10} textAnchor="middle" fontSize="8.5" fill="#b9ccd8">{m.label}</text>
          </g>
        ))}
        {threshold && (
          <g>
            <line x1={L} x2={W - R} y1={Y(threshold.y)} y2={Y(threshold.y)} stroke="#f7b955" strokeDasharray="4 3" />
            <text x={W - R} y={Y(threshold.y) - 3} textAnchor="end" fontSize="8.5" fill="#f7b955">{threshold.label}</text>
          </g>
        )}
        {series.map((s) => (
          <polyline
            key={s.label} fill="none" stroke={s.color} strokeWidth={s.dashed ? 1.4 : 2.2}
            strokeDasharray={s.dashed ? "4 3" : undefined} strokeLinejoin="round"
            points={s.points.map(([x, y]) => `${X(x).toFixed(1)},${Y(y).toFixed(1)}`).join(" ")}
          />
        ))}
        <text x={L} y={H - 3} fontSize="8.5" fill="#9fb6c4">{xLabel[0]}</text>
        <text x={W - R} y={H - 3} fontSize="8.5" fill="#9fb6c4" textAnchor="end">{xLabel[1]}</text>
      </svg>
      <figcaption className="flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-slate-300">
        {series.map((s) => (
          <span key={s.label} className="flex items-center gap-1.5">
            <i className="inline-block h-0.5 w-4" style={{ background: s.dashed ? `repeating-linear-gradient(90deg,${s.color} 0 4px,transparent 4px 7px)` : s.color }} />
            {s.label}
          </span>
        ))}
      </figcaption>
    </figure>
  );
}

export function Bar({ label, value, before, icon }: { label: string; value: number; before?: number; icon: string }) {
  const color = value > 75 ? "#37d39a" : value > 45 ? "#f7b955" : "#ff6b6b";
  const word = value > 75 ? "bon" : value > 45 ? "dégradé" : "critique";
  return (
    <div>
      <div className="mb-1 flex justify-between text-xs">
        <span><span aria-hidden>{icon}</span> {label}</span>
        <span style={{ color }} className="font-semibold tabular-nums">{value.toFixed(0)} · {word}</span>
      </div>
      <div className="relative h-2 rounded-full bg-white/10">
        <div className="h-full rounded-full transition-all duration-300" style={{ width: `${value}%`, background: color }} />
        {before !== undefined && (
          <div className="absolute -top-0.5 h-3 w-0.5 bg-white" style={{ left: `calc(${before}% - 1px)` }} title={`Avant intervention : ${before.toFixed(0)}`} />
        )}
      </div>
    </div>
  );
}
