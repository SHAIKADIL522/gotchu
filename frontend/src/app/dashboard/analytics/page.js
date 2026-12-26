'use client';
import Skeleton from '@/components/ui/Skeleton';
import { useData } from '@/providers/Data';
import { nice } from '@/lib/format';

const SHADES = [1, 0.82, 0.68, 0.56, 0.46, 0.38];

export default function Page() {
  const { chats } = useData();
  const all = chats.data?.chats ?? [];
  const rows = [...new Set(all.map(c => c.reason))].map((reason, i) => {
    const list = all.filter(c => c.reason === reason);
    return { name: nice(reason), count: list.length, resolved: list.filter(c => c.resolvedAt).length, share: Math.round((list.length / all.length) * 100), shade: SHADES[i % SHADES.length] };
  });
  function download() {
    const lines = ['reason,shipments,resolved', ...rows.map(r => `${r.name},${r.count},${r.resolved}`)];
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([lines.join('\n')], { type: 'text/csv' }));
    a.download = 'gotchu-reasons.csv';
    a.click();
    URL.revokeObjectURL(a.href);
  }
  return <><h1>Analytics</h1>
    {chats.loading ? <Skeleton rows={5} /> : rows.length ? (
      <section>
        <div className="an-head"><h2>Failure reasons</h2><small>{all.length} shipments</small></div>
        <div className="rings">
          {rows.map(r => (
            <figure key={r.name}>
              <svg viewBox="0 0 40 40" role="img" aria-label={`${r.name}: ${r.share}%`}>
                <circle cx="20" cy="20" r="16" fill="none" stroke="var(--line)" strokeWidth="6" />
                <circle cx="20" cy="20" r="16" fill="none" stroke="var(--ink)" strokeOpacity={r.shade} strokeWidth="6" strokeLinecap="round" pathLength="100" strokeDasharray={`${r.share} 100`} transform="rotate(-90 20 20)" />
              </svg>
              <figcaption title={r.name}>{r.name}</figcaption>
            </figure>
          ))}
        </div>
        <ul className="an-rows">
          {rows.map(r => (
            <li key={r.name}>
              <i style={{ background: 'var(--ink)', opacity: r.shade }} />
              <b>{r.share}%</b>
              <span>{r.name}</span>
              <small>{r.count} shipments, {r.resolved} resolved</small>
            </li>
          ))}
        </ul>
        <button type="button" onClick={download}>Export CSV</button>
      </section>
    ) : <p>No data yet.</p>}
  </>;
}