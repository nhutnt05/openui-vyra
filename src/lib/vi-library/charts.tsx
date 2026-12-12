"use client";

import { useState } from "react";

/* ---------- Squarified treemap ---------- */

export type TreeItem = { key: string; value: number; color: string };
export type Rect = { key: string; x: number; y: number; w: number; h: number; value: number; color: string };

export function squarify(items: TreeItem[], W: number, H: number): Rect[] {
  const total = items.reduce((a, i) => a + i.value, 0);
  if (!total) return [];
  const scale = (W * H) / total;
  const nodes = items.filter((i) => i.value > 0).sort((a, b) => b.value - a.value).map((i) => ({ ...i, area: i.value * scale }));
  const out: Rect[] = [];
  let x = 0, y = 0, w = W, h = H;
  let row: typeof nodes = [];

  const worst = (r: typeof nodes, side: number) => {
    const s = r.reduce((a, n) => a + n.area, 0);
    const max = Math.max(...r.map((n) => n.area));
    const min = Math.min(...r.map((n) => n.area));
    return Math.max((side * side * max) / (s * s), (s * s) / (side * side * min));
  };
  const layout = (r: typeof nodes) => {
    const s = r.reduce((a, n) => a + n.area, 0);
    if (w >= h) {
      const cw = s / h;
      let cy = y;
      for (const n of r) {
        const nh = n.area / cw;
        out.push({ key: n.key, x, y: cy, w: cw, h: nh, value: n.value, color: n.color });
        cy += nh;
      }
      x += cw;
      w -= cw;
    } else {
      const rh = s / w;
      let cx = x;
      for (const n of r) {
        const nw = n.area / rh;
        out.push({ key: n.key, x: cx, y, w: nw, h: rh, value: n.value, color: n.color });
        cx += nw;
      }
      y += rh;
      h -= rh;
    }
  };
  for (const n of nodes) {
    const side = Math.min(w, h);
    if (!row.length || worst([...row, n], side) <= worst(row, side)) row.push(n);
    else {
      layout(row);
      row = [n];
    }
  }
  if (row.length) layout(row);
  return out;
}

/* ---------- Bar chart with average line ---------- */

export function Bars({
  data,
  format,
  color = "var(--vi-accent)",
  highlight,
  height = 160,
  onSelect,
}: {
  data: { label: string; value: number; partial?: boolean }[];
  format: (n: number) => string;
  color?: string;
  highlight?: number;
  height?: number;
  onSelect?: (i: number) => void;
}) {
  const [hover, setHover] = useState<number | null>(null);
  const max = Math.max(...data.map((d) => d.value), 1);
  const full = data.filter((d) => !d.partial);
  const avg = full.length ? full.reduce((a, d) => a + d.value, 0) / full.length : 0;
  const active = hover ?? highlight ?? null;
  return (
    <div className="vi-bars" style={{ height }}>
      <div className="vi-bars-plot">
        {avg > 0 && (
          <div className="vi-bars-avg" style={{ bottom: `${(avg / max) * 100}%` }}>
            <span>avg {format(avg)}</span>
          </div>
        )}
        {data.map((d, i) => (
          <button
            key={d.label + i}
            type="button"
            className={`vi-bar ${active === i ? "is-active" : ""} ${d.partial ? "is-partial" : ""}`}
            onMouseEnter={() => setHover(i)}
            onMouseLeave={() => setHover(null)}
            onClick={() => onSelect?.(i)}
          >
            <span className="vi-bar-fill" style={{ height: `${(d.value / max) * 100}%`, background: color }}>
              {active === i && <span className="vi-bar-val">{format(d.value)}</span>}
            </span>
          </button>
        ))}
      </div>
      <div className="vi-bars-labels">
        {data.map((d, i) => (
          <span key={i}>{d.label}{d.partial ? "*" : ""}</span>
        ))}
      </div>
    </div>
  );
}

/* ---------- Line chart (balance projections) ---------- */

export function LineChart({
  series,
  labels,
  format,
  height = 180,
  zeroLine = true,
  floor,
}: {
  series: { name: string; values: number[]; color: string; dashed?: boolean }[];
  labels: string[];
  format: (n: number) => string;
  height?: number;
  zeroLine?: boolean;
  /** A horizontal guide, e.g. a safety buffer. */
  floor?: { value: number; label: string };
}) {
  const W = 600;
  const H = height;
  const pad = { l: 8, r: 8, t: 14, b: 22 };
  const all = series.flatMap((s) => s.values).concat(floor ? [floor.value] : []).concat(zeroLine ? [0] : []);
  const min = Math.min(...all);
  const max = Math.max(...all);
  const span = max - min || 1;
  const n = Math.max(...series.map((s) => s.values.length), 2);
  const X = (i: number) => pad.l + (i / (n - 1)) * (W - pad.l - pad.r);
  const Y = (v: number) => pad.t + (1 - (v - min) / span) * (H - pad.t - pad.b);
  const [hover, setHover] = useState<number | null>(null);
  return (
    <div className="vi-line">
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" style={{ height }}
        onMouseLeave={() => setHover(null)}
        onMouseMove={(e) => {
          const r = (e.currentTarget as SVGElement).getBoundingClientRect();
          const i = Math.round(((e.clientX - r.left) / r.width) * (n - 1));
          setHover(Math.max(0, Math.min(n - 1, i)));
        }}
      >
        {zeroLine && min < 0 && <line x1={0} x2={W} y1={Y(0)} y2={Y(0)} stroke="var(--vi-danger)" strokeDasharray="4 4" strokeWidth={1} />}
        {floor && (
          <>
            <line x1={0} x2={W} y1={Y(floor.value)} y2={Y(floor.value)} stroke="var(--vi-warn)" strokeDasharray="6 5" strokeWidth={1.2} />
            <text x={W - 6} y={Y(floor.value) - 5} textAnchor="end" className="vi-line-note">{floor.label}</text>
          </>
        )}
        {series.map((s) => {
          const d = s.values.map((v, i) => `${i ? "L" : "M"}${X(i)},${Y(v)}`).join(" ");
          const area = `${d} L${X(s.values.length - 1)},${H - pad.b} L${X(0)},${H - pad.b} Z`;
          return (
            <g key={s.name}>
              {!s.dashed && <path d={area} fill={s.color} opacity={0.08} />}
              <path d={d} fill="none" stroke={s.color} strokeWidth={2.5} strokeDasharray={s.dashed ? "6 6" : undefined} vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
            </g>
          );
        })}
        {hover !== null && <line x1={X(hover)} x2={X(hover)} y1={pad.t} y2={H - pad.b} stroke="var(--vi-border-strong)" />}
        {labels.map((l, i) =>
          i % Math.ceil(labels.length / 7) === 0 || i === labels.length - 1 ? (
            <text key={i} x={X(i)} y={H - 6} textAnchor={i === 0 ? "start" : i === labels.length - 1 ? "end" : "middle"} className="vi-line-label">{l}</text>
          ) : null,
        )}
      </svg>
      <div className="vi-line-legend">
        {series.map((s) => (
          <span key={s.name}>
            <i style={{ background: s.color }} /> {s.name}
            {hover !== null && s.values[hover] !== undefined && <b> {format(s.values[hover])}</b>}
          </span>
        ))}
        {hover !== null && <span className="vi-muted">{labels[hover]}</span>}
      </div>
    </div>
  );
}

export function Sparkline({ values, color, width = 120, height = 32 }: { values: number[]; color: string; width?: number; height?: number }) {
  if (values.length < 2) return null;
  const max = Math.max(...values, 1);
  const min = Math.min(...values, 0);
  const span = max - min || 1;
  const pts = values.map((v, i) => `${(i / (values.length - 1)) * width},${height - 3 - ((v - min) / span) * (height - 6)}`);
  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} className="vi-spark">
      <polyline points={pts.join(" ")} fill="none" stroke={color} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
      <circle cx={width} cy={Number(pts.at(-1)!.split(",")[1])} r={3} fill={color} />
    </svg>
  );
}
