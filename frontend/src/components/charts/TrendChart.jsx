'use client';
import { useEffect, useId, useRef, useState } from 'react';

const H = 260, L = 34, R = 12, T = 12, B = 28;

export default function TrendChart({ labels, series }) {
  const box = useRef(null);
  const id = useId();
  const [w, setW] = useState(600);
  const [hover, setHover] = useState(null);
  const [only, setOnly] = useState(null);
  useEffect(() => {
    const seen = new ResizeObserver(([e]) => setW(e.contentRect.width));
    seen.observe(box.current);
    return () => seen.disconnect();
  }, []);
  const shown = only ? series.filter(s => s.name === only) : series;
  const step = Math.max(1, Math.ceil(Math.max(0, ...shown.flatMap(s => s.values)) / 4));
  const max = step * 4;
  const last = labels.length - 1;
  const x = i => L + (i / Math.max(1, last)) * (w - L - R);
  const y = v => T + (1 - v / max) * (H - T - B);
  const every = Math.ceil(labels.length / Math.max(2, Math.floor(w / 80)));
  const move = e => {
    const px = e.clientX - e.currentTarget.getBoundingClientRect().left;
    setHover(Math.max(0, Math.min(last, Math.round(((px - L) / (w - L - R)) * last))));
  };

  return (
    <div className="trend" ref={box}>
      <div className="trend-keys">
        {series.map(s => (
          <button type="button" key={s.name} aria-pressed={only === s.name} className={only && only !== s.name ? 'dim' : ''} onClick={() => setOnly(only === s.name ? null : s.name)}>
            <span><i style={{ background: s.color }} />{s.name}</span>
            <b>{s.values.reduce((a, b) => a + b, 0)}</b>
          </button>
        ))}
      </div>
      <div className="trend-plot">
        <svg width={w} height={H} role="img" aria-label={series.map(s => `${s.name}: ${s.values.join(', ')}`).join('. ')} onPointerMove={move} onPointerLeave={() => setHover(null)}>
          {[0, 1, 2, 3, 4].map(n => (
            <g key={n}>
              <line x1={L} x2={w - R} y1={y(n * step)} y2={y(n * step)} className="trend-grid" />
              <text x={L - 8} y={y(n * step) + 4} textAnchor="end">{n * step}</text>
            </g>
          ))}
          {labels.map((label, i) => (last - i) % every === 0 ? <text key={label} x={x(i)} y={H - 8} textAnchor={i === last ? 'end' : 'middle'}>{label}</text> : null)}
          {shown.map((s, n) => {
            const line = s.values.map((v, i) => `${i ? 'L' : 'M'}${x(i)},${y(v)}`).join('');
            return (
              <g key={s.name}>
                <linearGradient id={`${id}${n}`} x1="0" x2="0" y1="0" y2="1">
                  <stop offset="0" stopColor={s.color} stopOpacity="0.35" />
                  <stop offset="1" stopColor={s.color} stopOpacity="0" />
                </linearGradient>
                <path d={`${line}L${x(last)},${y(0)}L${x(0)},${y(0)}Z`} fill={`url(#${id}${n})`} />
                <path d={line} fill="none" stroke={s.color} strokeWidth="2.5" />
                {hover === null ? null : <circle cx={x(hover)} cy={y(s.values[hover])} r="4" fill={s.color} />}
              </g>
            );
          })}
          {hover === null ? null : <line x1={x(hover)} x2={x(hover)} y1={T} y2={H - B} className="trend-grid" />}
        </svg>
        {hover === null ? null : (
          <div className="trend-tip" style={{ left: Math.min(Math.max(x(hover), 80), w - 80) }}>
            <b>{labels[hover]}</b>
            {shown.map(s => <span key={s.name}><i style={{ background: s.color }} />{s.name}: {s.values[hover]}</span>)}
          </div>
        )}
      </div>
    </div>
  );
}