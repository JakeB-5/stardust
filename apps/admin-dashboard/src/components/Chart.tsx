// Simple SVG-based charts: bar, line, and pie

import React from 'react';

// ─── Bar Chart ────────────────────────────────────────────────────────────────

interface BarChartProps {
  data: Array<{ label: string; value: number; color?: string }>;
  width?: number;
  height?: number;
  title?: string;
  valueFormatter?: (v: number) => string;
}

export function BarChart({ data, width = 500, height = 220, title, valueFormatter = String }: BarChartProps) {
  if (data.length === 0) return <ChartEmpty />;
  const padLeft = 48;
  const padRight = 16;
  const padTop = 24;
  const padBottom = 36;
  const chartW = width - padLeft - padRight;
  const chartH = height - padTop - padBottom;
  const maxVal = Math.max(...data.map(d => d.value), 1);
  const barW = Math.max(4, (chartW / data.length) * 0.6);
  const gap = chartW / data.length;
  const yTicks = 4;

  return (
    <div style={{ width: '100%' }}>
      {title && <p style={{ fontSize: 13, fontWeight: 600, color: '#374151', margin: '0 0 8px' }}>{title}</p>}
      <svg viewBox={`0 0 ${width} ${height}`} style={{ width: '100%', height: 'auto', overflow: 'visible' }}>
        {/* Y-axis grid lines and labels */}
        {Array.from({ length: yTicks + 1 }, (_, i) => {
          const val = (maxVal * i) / yTicks;
          const y = padTop + chartH - (chartH * i) / yTicks;
          return (
            <g key={i}>
              <line x1={padLeft} y1={y} x2={padLeft + chartW} y2={y} stroke="#f3f4f6" strokeWidth={1} />
              <text x={padLeft - 6} y={y + 4} textAnchor="end" fontSize={10} fill="#9ca3af">
                {valueFormatter(Math.round(val))}
              </text>
            </g>
          );
        })}
        {/* Bars */}
        {data.map((d, i) => {
          const barH = Math.max(2, (d.value / maxVal) * chartH);
          const x = padLeft + i * gap + (gap - barW) / 2;
          const y = padTop + chartH - barH;
          const color = d.color ?? '#6366f1';
          return (
            <g key={i}>
              <rect x={x} y={y} width={barW} height={barH} rx={3} fill={color} fillOpacity={0.85} />
              <text x={x + barW / 2} y={padTop + chartH + 16} textAnchor="middle" fontSize={10} fill="#6b7280">
                {d.label.length > 6 ? d.label.slice(0, 5) + '…' : d.label}
              </text>
            </g>
          );
        })}
        {/* X axis */}
        <line x1={padLeft} y1={padTop + chartH} x2={padLeft + chartW} y2={padTop + chartH} stroke="#e5e7eb" strokeWidth={1} />
      </svg>
    </div>
  );
}

// ─── Line Chart ───────────────────────────────────────────────────────────────

interface LineChartProps {
  data: Array<{ label: string; value: number }>;
  width?: number;
  height?: number;
  title?: string;
  color?: string;
  valueFormatter?: (v: number) => string;
  showArea?: boolean;
}

export function LineChart({ data, width = 500, height = 200, title, color = '#6366f1', valueFormatter = String, showArea = true }: LineChartProps) {
  if (data.length === 0) return <ChartEmpty />;
  const padLeft = 52;
  const padRight = 16;
  const padTop = 20;
  const padBottom = 32;
  const chartW = width - padLeft - padRight;
  const chartH = height - padTop - padBottom;
  const maxVal = Math.max(...data.map(d => d.value), 1);
  const minVal = Math.min(...data.map(d => d.value), 0);
  const range = maxVal - minVal || 1;
  const yTicks = 4;

  const toX = (i: number) => padLeft + (i / (data.length - 1)) * chartW;
  const toY = (v: number) => padTop + chartH - ((v - minVal) / range) * chartH;

  const points = data.map((d, i) => `${toX(i).toFixed(1)},${toY(d.value).toFixed(1)}`).join(' ');

  // Area path
  const areaPath = data.length > 1
    ? `M ${toX(0).toFixed(1)},${(padTop + chartH).toFixed(1)} ` +
      data.map((d, i) => `L ${toX(i).toFixed(1)},${toY(d.value).toFixed(1)}`).join(' ') +
      ` L ${toX(data.length - 1).toFixed(1)},${(padTop + chartH).toFixed(1)} Z`
    : '';

  const labelStep = Math.max(1, Math.floor(data.length / 6));

  return (
    <div style={{ width: '100%' }}>
      {title && <p style={{ fontSize: 13, fontWeight: 600, color: '#374151', margin: '0 0 8px' }}>{title}</p>}
      <svg viewBox={`0 0 ${width} ${height}`} style={{ width: '100%', height: 'auto', overflow: 'visible' }}>
        <defs>
          <linearGradient id={`area-grad-${color.replace('#', '')}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={color} stopOpacity={0.25} />
            <stop offset="100%" stopColor={color} stopOpacity={0.02} />
          </linearGradient>
        </defs>
        {/* Grid */}
        {Array.from({ length: yTicks + 1 }, (_, i) => {
          const val = minVal + (range * i) / yTicks;
          const y = padTop + chartH - (chartH * i) / yTicks;
          return (
            <g key={i}>
              <line x1={padLeft} y1={y} x2={padLeft + chartW} y2={y} stroke="#f3f4f6" strokeWidth={1} />
              <text x={padLeft - 6} y={y + 4} textAnchor="end" fontSize={10} fill="#9ca3af">
                {valueFormatter(Math.round(val))}
              </text>
            </g>
          );
        })}
        {/* Area fill */}
        {showArea && data.length > 1 && (
          <path d={areaPath} fill={`url(#area-grad-${color.replace('#', '')})`} />
        )}
        {/* Line */}
        {data.length > 1 && (
          <polyline points={points} fill="none" stroke={color} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
        )}
        {/* Data points — only show a subset to avoid clutter */}
        {data.map((d, i) => {
          if (data.length > 20 && i % Math.floor(data.length / 10) !== 0) return null;
          return (
            <circle key={i} cx={toX(i)} cy={toY(d.value)} r={3} fill={color} stroke="#fff" strokeWidth={1.5} />
          );
        })}
        {/* X labels */}
        {data.map((d, i) => {
          if (i % labelStep !== 0 && i !== data.length - 1) return null;
          return (
            <text key={i} x={toX(i)} y={padTop + chartH + 18} textAnchor="middle" fontSize={10} fill="#9ca3af">
              {d.label.length > 8 ? d.label.slice(5) : d.label}
            </text>
          );
        })}
        {/* X axis */}
        <line x1={padLeft} y1={padTop + chartH} x2={padLeft + chartW} y2={padTop + chartH} stroke="#e5e7eb" strokeWidth={1} />
      </svg>
    </div>
  );
}

// ─── Pie Chart ────────────────────────────────────────────────────────────────

interface PieChartProps {
  data: Array<{ label: string; value: number; color: string }>;
  size?: number;
  title?: string;
  showLegend?: boolean;
}

function polarToCartesian(cx: number, cy: number, r: number, angleDeg: number) {
  const rad = ((angleDeg - 90) * Math.PI) / 180;
  return { x: cx + r * Math.cos(rad), y: cy + r * Math.sin(rad) };
}

function describeArc(cx: number, cy: number, r: number, startAngle: number, endAngle: number): string {
  const start = polarToCartesian(cx, cy, r, endAngle);
  const end = polarToCartesian(cx, cy, r, startAngle);
  const largeArcFlag = endAngle - startAngle <= 180 ? '0' : '1';
  return `M ${cx} ${cy} L ${start.x.toFixed(2)} ${start.y.toFixed(2)} A ${r} ${r} 0 ${largeArcFlag} 0 ${end.x.toFixed(2)} ${end.y.toFixed(2)} Z`;
}

export function PieChart({ data, size = 180, title, showLegend = true }: PieChartProps) {
  if (data.length === 0) return <ChartEmpty />;
  const total = data.reduce((s, d) => s + d.value, 0) || 1;
  const cx = size / 2;
  const cy = size / 2;
  const r = size / 2 - 8;
  const innerR = r * 0.55; // donut

  let currentAngle = 0;
  const slices = data.map(d => {
    const angle = (d.value / total) * 360;
    const start = currentAngle;
    currentAngle += angle;
    return { ...d, startAngle: start, endAngle: currentAngle, percentage: (d.value / total) * 100 };
  });

  return (
    <div style={{ width: '100%' }}>
      {title && <p style={{ fontSize: 13, fontWeight: 600, color: '#374151', margin: '0 0 8px' }}>{title}</p>}
      <div style={{ display: 'flex', alignItems: 'center', gap: 24, flexWrap: 'wrap' }}>
        <svg viewBox={`0 0 ${size} ${size}`} style={{ width: size, height: size, flexShrink: 0 }}>
          {slices.map((s, i) => (
            <path key={i} d={describeArc(cx, cy, r, s.startAngle, s.endAngle)} fill={s.color} />
          ))}
          {/* Donut hole */}
          <circle cx={cx} cy={cy} r={innerR} fill="white" />
          {/* Center label */}
          <text x={cx} y={cy - 6} textAnchor="middle" fontSize={11} fill="#6b7280">Total</text>
          <text x={cx} y={cy + 10} textAnchor="middle" fontSize={14} fontWeight={700} fill="#111827">
            {total >= 1000 ? `${(total / 1000).toFixed(1)}K` : total}
          </text>
        </svg>
        {showLegend && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {slices.map((s, i) => (
              <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <span style={{ width: 10, height: 10, borderRadius: 2, background: s.color, flexShrink: 0 }} />
                <span style={{ fontSize: 12, color: '#374151' }}>{s.label}</span>
                <span style={{ fontSize: 12, color: '#6b7280', marginLeft: 'auto' }}>
                  {s.percentage.toFixed(1)}%
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function ChartEmpty() {
  return (
    <div style={{ padding: '32px', textAlign: 'center', color: '#9ca3af', fontSize: 13 }}>
      No data available
    </div>
  );
}
