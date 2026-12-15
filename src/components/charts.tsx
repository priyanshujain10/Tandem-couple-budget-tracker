"use client";

import type { ReactNode } from "react";
import { clamp } from "@/lib/format";

export interface Slice {
  id: string;
  label: string;
  value: number;
  color: string;
}

export function Donut({
  slices,
  size = 220,
  thickness = 34,
  selected,
  onSelect,
  children,
}: {
  slices: Slice[];
  size?: number;
  thickness?: number;
  selected?: string | null;
  onSelect?: (id: string | null) => void;
  children?: ReactNode;
}) {
  const total = slices.reduce((s, x) => s + x.value, 0);
  const r = (size - thickness - 8) / 2;
  const C = 2 * Math.PI * r;
  const gap = slices.length > 1 ? 5 : 0;
  let offset = 0;

  return (
    <div className="relative mx-auto" style={{ width: size, height: size }}>
      <svg viewBox={`0 0 ${size} ${size}`} width={size} height={size} className="pop-in -rotate-90" aria-hidden="true">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="rgba(27,19,64,.08)" strokeWidth={thickness} />
        {total > 0 &&
          slices.map((s) => {
            const len = (s.value / total) * C;
            const dash = Math.max(len - gap, 1);
            const el = (
              <circle
                key={s.id}
                cx={size / 2}
                cy={size / 2}
                r={r}
                fill="none"
                stroke={s.color}
                strokeWidth={selected === s.id ? thickness + 8 : thickness}
                strokeDasharray={`${dash} ${C - dash}`}
                strokeDashoffset={-offset}
                opacity={selected && selected !== s.id ? 0.35 : 1}
                style={{ transition: "stroke-width .2s, opacity .2s", cursor: onSelect ? "pointer" : undefined }}
                onClick={() => onSelect?.(selected === s.id ? null : s.id)}
              />
            );
            offset += len;
            return el;
          })}
        <circle cx={size / 2} cy={size / 2} r={r + thickness / 2 + 1} fill="none" stroke="var(--ink)" strokeWidth={2} />
        <circle cx={size / 2} cy={size / 2} r={r - thickness / 2 - 1} fill="none" stroke="var(--ink)" strokeWidth={2} />
      </svg>
      <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
        {children}
      </div>
    </div>
  );
}

export function Ring({
  pct,
  size = 56,
  stroke = 8,
  color,
  track = "rgba(27,19,64,.1)",
  children,
}: {
  pct: number;
  size?: number;
  stroke?: number;
  color: string;
  track?: string;
  children?: ReactNode;
}) {
  const r = (size - stroke) / 2;
  const C = 2 * Math.PI * r;
  const p = clamp(pct, 0, 1);
  return (
    <div className="relative shrink-0" style={{ width: size, height: size }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-90" aria-hidden="true">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={track} strokeWidth={stroke} />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={color}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={`${p * C} ${C}`}
          style={{ transition: "stroke-dasharray .6s cubic-bezier(.2,.9,.3,1)" }}
        />
      </svg>
      <div className="absolute inset-0 flex items-center justify-center">{children}</div>
    </div>
  );
}

export function Bar({ ratio, color, height = 12 }: { ratio: number; color: string; height?: number }) {
  const over = ratio > 1;
  return (
    <div
      className="w-full overflow-hidden rounded-full border-2 border-ink bg-white"
      aria-hidden="true"
      style={{ height: height + 4 }}
    >
      <div
        className="grow-x h-full rounded-full"
        style={{ width: `${clamp(ratio, 0.02, 1) * 100}%`, background: over ? "var(--coral)" : color }}
      />
    </div>
  );
}

export interface BarGroup {
  label: string;
  values: number[];
}

export function BarChart({
  groups,
  colors,
  height = 150,
  active,
  onActive,
  labelEvery = 1,
  label,
}: {
  groups: BarGroup[];
  colors: string[];
  height?: number;
  active?: number | null;
  onActive?: (i: number | null) => void;
  labelEvery?: number;
  /** screen-reader summary of the chart */
  label: string;
}) {
  const W = 340;
  const labelH = 20;
  const H = height;
  const plotH = H - labelH;
  const max = Math.max(1, ...groups.flatMap((g) => g.values));
  const n = groups.length;
  const slot = W / n;
  const series = colors.length;
  const barW = Math.min(26, (slot * 0.78) / series);
  const clusterW = barW * series;

  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full select-none" role="img" aria-label={label}>
      <line x1={0} x2={W} y1={plotH} y2={plotH} stroke="var(--ink)" strokeWidth={2} />
      {[0.5, 1].map((f) => (
        <line key={f} x1={0} x2={W} y1={plotH - plotH * f * 0.9} y2={plotH - plotH * f * 0.9} stroke="rgba(27,19,64,.1)" strokeDasharray="3 5" />
      ))}
      {groups.map((g, i) => {
        const x0 = i * slot + (slot - clusterW) / 2;
        const dim = active != null && active !== i;
        return (
          <g
            key={i}
            opacity={dim ? 0.35 : 1}
            onClick={() => onActive?.(active === i ? null : i)}
            style={{ cursor: onActive ? "pointer" : undefined, transition: "opacity .2s" }}
          >
            <rect x={i * slot} y={0} width={slot} height={H} fill="transparent" />
            {g.values.map((v, j) => {
              const h = Math.max(v > 0 ? 3 : 0, (v / max) * plotH * 0.9);
              return (
                <rect
                  key={j}
                  className="grow-y"
                  style={{ transformBox: "fill-box", animationDelay: `${i * 25}ms` }}
                  x={x0 + j * barW}
                  y={plotH - h}
                  width={barW - 2}
                  height={h}
                  rx={Math.min(6, (barW - 2) / 2)}
                  fill={colors[j]}
                  stroke="var(--ink)"
                  strokeWidth={h > 0 ? 1.8 : 0}
                />
              );
            })}
            {i % labelEvery === 0 && (
              <text x={i * slot + slot / 2} y={H - 5} textAnchor="middle" fontSize={11} fontWeight={700} fill="var(--muted)">
                {g.label}
              </text>
            )}
          </g>
        );
      })}
    </svg>
  );
}

/** Running total through the month, against a budget line. */
export function PaceChart({
  values,
  limit,
  color,
  todayIndex,
  label,
}: {
  values: number[];
  limit?: number;
  color: string;
  /** index of the last day with real data (future days are not drawn) */
  todayIndex: number;
  label: string;
}) {
  const W = 340;
  const H = 150;
  const padB = 20;
  const plotH = H - padB - 8;
  const n = values.length;
  const cum: number[] = [];
  values.reduce((s, v, i) => (cum[i] = s + v), 0);
  const upto = clamp(todayIndex, 0, n - 1);
  const max = Math.max(1, limit ?? 0, cum[upto] ?? 0) * 1.08;
  const x = (i: number) => (i / Math.max(1, n - 1)) * (W - 10) + 5;
  const y = (v: number) => 8 + plotH - (v / max) * plotH;
  const pts = cum.slice(0, upto + 1).map((v, i) => `${x(i)},${y(v)}`);
  const line = pts.join(" ");
  const area = `${x(0)},${y(0)} ${line} ${x(upto)},${y(0)}`;
  const over = limit != null && (cum[upto] ?? 0) > limit;
  const stroke = over ? "var(--coral)" : color;

  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full select-none" role="img" aria-label={label}>
      <line x1={0} x2={W} y1={y(0)} y2={y(0)} stroke="var(--ink)" strokeWidth={2} />
      {limit != null && (
        <>
          <line x1={x(0)} y1={y(0)} x2={x(n - 1)} y2={y(limit)} stroke="var(--ink)" strokeDasharray="5 5" strokeWidth={1.6} opacity={0.5} />
          <text x={W - 4} y={y(limit) - 6} textAnchor="end" fontSize={10.5} fontWeight={700} fill="var(--muted)">
            budget pace
          </text>
        </>
      )}
      <polygon points={area} fill={stroke} opacity={0.18} />
      <polyline
        className="draw"
        style={{ ["--len" as string]: 1200 }}
        strokeDasharray={1200}
        points={line}
        fill="none"
        stroke={stroke}
        strokeWidth={4}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx={x(upto)} cy={y(cum[upto] ?? 0)} r={6} fill={stroke} stroke="var(--ink)" strokeWidth={2.5} />
      {[0, Math.floor(n / 3), Math.floor((2 * n) / 3), n - 1].map((i) => (
        <text key={i} x={x(i)} y={H - 5} textAnchor={i === 0 ? "start" : i === n - 1 ? "end" : "middle"} fontSize={11} fontWeight={700} fill="var(--muted)">
          {i + 1}
        </text>
      ))}
    </svg>
  );
}
