// Lightweight dependency-free SVG charts.

/** Smooth area/line chart. data = [{ label, value }]. Pass `max` to share a
 *  y-scale across overlaid charts; `fillOpacity` overrides the gradient top. */
export function AreaChart({ data = [], height = 180, color = '#6E4CF0', gradientId = 'areaGrad', max: maxOverride, fillOpacity }) {
  const w = 640;
  const h = height;
  const pad = { t: 14, r: 8, b: 22, l: 8 };
  if (!data.length) return <div className="empty" style={{ height }}>No data</div>;

  const values = data.map((d) => Number(d.value) || 0);
  const max = maxOverride != null ? maxOverride : Math.max(...values, 1);
  const min = Math.min(...values, 0);
  const range = max - min || 1;
  const innerW = w - pad.l - pad.r;
  const innerH = h - pad.t - pad.b;
  const step = data.length > 1 ? innerW / (data.length - 1) : 0;

  const pts = values.map((v, i) => {
    const x = pad.l + i * step;
    const y = pad.t + innerH - ((v - min) / range) * innerH;
    return [x, y];
  });

  // Smooth path via Catmull-Rom → Bézier.
  const line = smooth(pts);
  const area = `${line} L ${pts[pts.length - 1][0]},${pad.t + innerH} L ${pts[0][0]},${pad.t + innerH} Z`;

  return (
    <svg viewBox={`0 0 ${w} ${h}`} width="100%" height={h} preserveAspectRatio="none">
      <defs>
        <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={color} stopOpacity={fillOpacity != null ? fillOpacity : 0.28} />
          <stop offset="100%" stopColor={color} stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={area} fill={`url(#${gradientId})`} />
      <path d={line} fill="none" stroke={color} strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
      {pts.map((p, i) => (
        <circle key={i} cx={p[0]} cy={p[1]} r="3" fill="#fff" stroke={color} strokeWidth="2" />
      ))}
      {data.map((d, i) => (
        <text key={i} x={pad.l + i * step} y={h - 6} textAnchor="middle" fontSize="10" fontWeight="700" fill="#948FA3">
          {d.label}
        </text>
      ))}
    </svg>
  );
}

function smooth(pts) {
  if (pts.length < 2) return `M ${pts[0]?.[0] || 0},${pts[0]?.[1] || 0}`;
  let d = `M ${pts[0][0]},${pts[0][1]}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i - 1] || pts[i];
    const p1 = pts[i];
    const p2 = pts[i + 1];
    const p3 = pts[i + 2] || p2;
    const c1x = p1[0] + (p2[0] - p0[0]) / 6;
    const c1y = p1[1] + (p2[1] - p0[1]) / 6;
    const c2x = p2[0] - (p3[0] - p1[0]) / 6;
    const c2y = p2[1] - (p3[1] - p1[1]) / 6;
    d += ` C ${c1x},${c1y} ${c2x},${c2y} ${p2[0]},${p2[1]}`;
  }
  return d;
}

/** Vertical bar chart. data = [{ label, value }]. */
export function BarChart({ data = [], height = 200, color = '#8A6CF7' }) {
  const w = 640;
  const h = height;
  const pad = { t: 12, r: 8, b: 24, l: 8 };
  if (!data.length) return <div className="empty" style={{ height }}>No data</div>;
  const values = data.map((d) => Number(d.value) || 0);
  const max = Math.max(...values, 1);
  const innerW = w - pad.l - pad.r;
  const innerH = h - pad.t - pad.b;
  const slot = innerW / data.length;
  const bw = Math.min(slot * 0.55, 46);

  return (
    <svg viewBox={`0 0 ${w} ${h}`} width="100%" height={h}>
      {data.map((d, i) => {
        const bh = ((Number(d.value) || 0) / max) * innerH;
        const x = pad.l + i * slot + (slot - bw) / 2;
        const y = pad.t + innerH - bh;
        return (
          <g key={i}>
            <rect x={x} y={y} width={bw} height={bh} rx="7" fill={color} opacity={0.88} />
            <text x={x + bw / 2} y={h - 8} textAnchor="middle" fontSize="10" fontWeight="700" fill="#948FA3">
              {d.label}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

/** Donut chart. data = [{ label, value, color }]. */
export function DonutChart({ data = [], size = 180, thickness = 26 }) {
  const total = data.reduce((s, d) => s + (Number(d.value) || 0), 0);
  const r = (size - thickness) / 2;
  const c = size / 2;
  const circ = 2 * Math.PI * r;
  let offset = 0;

  if (!total) {
    return (
      <svg viewBox={`0 0 ${size} ${size}`} width={size} height={size}>
        <circle cx={c} cy={c} r={r} fill="none" stroke="#EDEBF5" strokeWidth={thickness} />
      </svg>
    );
  }

  return (
    <svg viewBox={`0 0 ${size} ${size}`} width={size} height={size}>
      <circle cx={c} cy={c} r={r} fill="none" stroke="#EDEBF5" strokeWidth={thickness} />
      {data.map((d, i) => {
        const frac = (Number(d.value) || 0) / total;
        const len = frac * circ;
        const el = (
          <circle
            key={i}
            cx={c}
            cy={c}
            r={r}
            fill="none"
            stroke={d.color}
            strokeWidth={thickness}
            strokeDasharray={`${len} ${circ - len}`}
            strokeDashoffset={-offset}
            transform={`rotate(-90 ${c} ${c})`}
            strokeLinecap="butt"
          />
        );
        offset += len;
        return el;
      })}
      <text x={c} y={c - 4} textAnchor="middle" fontSize="22" fontWeight="800" fill="#1E1B2E">
        {total}
      </text>
      <text x={c} y={c + 16} textAnchor="middle" fontSize="11" fontWeight="700" fill="#948FA3">
        Total
      </text>
    </svg>
  );
}

/** Tiny inline sparkline. values = number[]. */
export function Sparkline({ values = [], width = 90, height = 30, color = '#22C7A9' }) {
  if (!values.length) return null;
  const max = Math.max(...values, 1);
  const min = Math.min(...values, 0);
  const range = max - min || 1;
  const step = values.length > 1 ? width / (values.length - 1) : 0;
  const pts = values.map((v, i) => [i * step, height - ((v - min) / range) * height]);
  const d = pts.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p[0]},${p[1]}`).join(' ');
  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`}>
      <path d={d} fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
