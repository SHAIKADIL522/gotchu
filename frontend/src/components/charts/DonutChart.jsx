'use client';
import { useState } from 'react';

const SHADES = [1, 0.82, 0.68, 0.56, 0.46, 0.38];

export default function DonutChart({ data, unit }) {
  const [picked, setPicked] = useState(null);
  const total = data.reduce((n, [, v]) => n + v, 0);
  let start = 0;
  const parts = data.map(([name, value], i) => {
    const share = (value / total) * 100;
    const angle = ((start + share / 2) / 100) * 2 * Math.PI - Math.PI / 2;
    const part = { name, value, share, start, shade: SHADES[i % SHADES.length], x: 100 + 74 * Math.cos(angle), y: 100 + 74 * Math.sin(angle) };
    start += share;
    return part;
  });
  const active = parts.find(p => p.name === picked);
  const dim = p => (active && p !== active ? 0.3 : 1);

  return (
    <div className="donut">
      <svg viewBox="0 0 200 200" role="img" aria-label={parts.map(p => `${p.name}: ${p.value}`).join(', ')}>
        {parts.map(p => (
          <g key={p.name} opacity={dim(p)}>
            <circle cx="100" cy="100" r="74" fill="none" stroke="var(--ink)" strokeOpacity={p.shade} strokeWidth="40" pathLength="100" strokeDasharray={`${Math.max(p.share - (parts.length > 1 ? 0.8 : 0), 0)} 100`} strokeDashoffset={-p.start} transform="rotate(-90 100 100)">
              <title>{`${p.name}: ${p.value}`}</title>
            </circle>
            {p.share >= 7 ? <text x={p.x} y={p.y + 4} textAnchor="middle" className="donut-share">{Math.round(p.share)}%</text> : null}
          </g>
        ))}
        <text x="100" y="100" textAnchor="middle" className="donut-total">{active ? active.value : total}</text>
        <text x="100" y="118" textAnchor="middle" className="donut-unit">{unit}</text>
      </svg>
      <div className="donut-keys">
        {parts.map(p => (
          <button type="button" key={p.name} aria-pressed={p === active} style={{ opacity: dim(p) }} onClick={() => setPicked(p === active ? null : p.name)}>
            <i style={{ background: 'var(--ink)', opacity: p.shade }} />
            <span>{p.name}</span>
            <small>{p.value} ({Math.round(p.share)}%)</small>
          </button>
        ))}
      </div>
    </div>
  );
}