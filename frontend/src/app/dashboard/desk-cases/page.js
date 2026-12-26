'use client';
import { useState } from 'react';
import { api } from '@/lib/api/api';
import Skeleton, { ErrorState } from '@/components/ui/Skeleton';
import { useData } from '@/providers/Data';
import { nice } from '@/lib/format';
export default function Page() {
  const { events, token } = useData();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const desk = events.data?.events.filter(e => e.status === 'needs_desk' || e.status === 'suppressed') ?? [];
  async function save(ev, c) {
    ev.preventDefault();
    const closed = ev.nativeEvent.submitter.value === 'toggle' ? !c.case_closed : !!c.case_closed;
    setBusy(true); setError('');
    try { await api('/admin/cases', { token, body: { ndrId: c.ndr_id, tenant: c.tenant, note: new FormData(ev.target).get('note'), assignee: new FormData(ev.target).get('assignee'), closed } }); await events.refresh(); }
    catch { setError('Not saved. Try again.'); }
    setBusy(false);
  }
  return <><h1>Desk cases</h1>
    {events.error ? <ErrorState message={events.error} onRetry={events.refresh} /> : null}
    {error ? <p className="error" role="alert">{error}</p> : null}
    {events.loading ? <Skeleton rows={3} /> : desk.length ? desk.map(c => (
      <section key={`${c.tenant}-${c.ndr_id}`}>
        <p>{c.awb}: {nice(c.status)}{c.case_closed ? ' (resolved)' : ''}</p>
        <form onSubmit={e => save(e, c)}><input name="assignee" defaultValue={c.assignee ?? ''} maxLength={60} aria-label={`Assignee for ${c.awb}`} placeholder="Assigned to" /><input name="note" defaultValue={c.note ?? ''} maxLength={500} aria-label={`Note for ${c.awb}`} placeholder="Internal note" /><button value="note" disabled={busy}>Save</button><button value="toggle" disabled={busy}>{c.case_closed ? 'Reopen' : 'Resolve'}</button></form>
      </section>
    )) : <p>No desk cases.</p>}
  </>;
}
