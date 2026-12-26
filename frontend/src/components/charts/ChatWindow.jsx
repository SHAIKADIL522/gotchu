'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { api, newId } from '@/lib/api/api';
import { usePoll } from '@/lib/hooks/usePoll';
import Skeleton, { ErrorState } from '@/components/ui/Skeleton';

const store = {
  get: k => { try { return JSON.parse(sessionStorage.getItem(k)); } catch { return null; } },
  set: (k, v) => { try { v ? sessionStorage.setItem(k, JSON.stringify(v)) : sessionStorage.removeItem(k); } catch {} },
};
const wait = ms => new Promise(r => setTimeout(r, ms));
const LABEL = { processing: 'Processing…', checking: 'Checking status…', failed: 'Not completed.' };

export default function ChatWindow({ id }) {
  const base = `/chat/${encodeURIComponent(id)}`;
  const log = usePoll(base, 3000);
  const [text, setText] = useState('');
  const [send, setSend] = useState('ready');
  const [change, setChange] = useState(null);
  const [stop, setStop] = useState('');
  const busy = useRef(false);
  const end = useRef(null);
  const key = `gotchu:${id}`;

  const checkChange = useCallback(async actionId => {
    try {
      const a = await api(`${base}/actions/${actionId}`);
      setChange(a.state === 'success' ? null : a);
      if (a.state === 'success') store.set(`${key}:change`, null);
    } catch (e) {
      // 404: proposed but not confirmed yet. Other errors: keep what we know.
      if (e.status === 404) setChange(null);
    }
  }, [base, key]);

  // Sends one message ID until its outcome is known. A lost response never creates a new ID.
  const deliver = useCallback(async msg => {
    if (busy.current) return;
    busy.current = true;
    setSend('processing');
    let post = true;
    for (;;) {
      try {
        const r = post ? await api(base, { body: msg }) : await api(`${base}/actions/${msg.id}`);
        post = false;
        if (r.actionId) { store.set(`${key}:change`, r.actionId); await checkChange(r.actionId); }
        if (r.state === 'success') { store.set(key, null); setText(''); setSend('ready'); break; }
        if (r.state === 'failed') { setSend('failed'); break; }
        setSend('checking');
      } catch (e) {
        if (!post && e.status === 404) { post = true; } // never arrived: same ID again
        else if (post && e.status >= 400 && e.status < 500) { setSend('failed'); break; }
        else { post = false; setSend('checking'); }
      }
      await wait(3000);
    }
    busy.current = false;
    log.refresh();
  }, [base, key, checkChange, log.refresh]);

  useEffect(() => {
    const msg = store.get(key), actionId = store.get(`${key}:change`);
    if (msg) { setText(msg.text); deliver(msg); }
    if (actionId) checkChange(actionId);
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (change?.state !== 'checking' && change?.state !== 'processing') return;
    const t = setInterval(() => checkChange(change.id), 3000);
    return () => clearInterval(t);
  }, [change, checkChange]);

  const count = log.data?.log.length;
  useEffect(() => { end.current?.scrollIntoView({ block: 'nearest' }); }, [count]);

  function submit(e) {
    e.preventDefault();
    const value = text.trim();
    if (!value || busy.current) return;
    const old = store.get(key);
    const msg = old?.text === value ? old : { id: newId(), text: value };
    store.set(key, msg);
    deliver(msg);
  }

  // STOP has its own path and ID, so it never waits for a pending message.
  async function optOut() {
    if (stop !== 'confirm') return setStop('confirm');
    setStop('sending');
    const msg = { id: newId(), text: 'STOP' };
    for (let i = 0; i < 5; i++) {
      try { if ((await api(base, { body: msg })).state === 'success') { setStop('done'); return log.refresh(); } } catch {}
      await wait(2000);
    }
    setStop('failed');
  }

  async function retryChange() {
    const actionId = change.id;
    setChange({ id: actionId, state: 'processing' });
    try { await api(`${base}/actions/${actionId}/retry`, { body: {} }); } catch {}
    await checkChange(actionId);
    log.refresh();
  }

  const pending = send === 'processing' || send === 'checking';
  const status = change ? `Change: ${LABEL[change.state]}` : LABEL[send];
  return (
    <main className="chat">
      <section>
        <div className="log" aria-live="polite">
          {log.loading ? <Skeleton rows={4} /> : null}
          {log.error ? <ErrorState message="Chat could not be loaded." onRetry={log.refresh} /> : null}
          {log.data?.log.map((m, i) => <div key={m.msgId ?? `${m.at}-${i}`} className={m.from === 'customer' ? 'm me' : 'm'}>{m.text}</div>)}
          <div ref={end} />
        </div>
        <p className="status" role="status">{status}{stop === 'failed' ? ' STOP not confirmed. Please tap again.' : ''}
          {change?.state === 'failed' ? <button type="button" onClick={retryChange}>Retry change</button> : null}
        </p>
        <form onSubmit={submit}>
          <input value={text} onChange={e => setText(e.target.value)} readOnly={pending} aria-label="Message" placeholder="Type your reply" />
          <button disabled={pending || !text.trim()}>{send === 'failed' ? 'Retry' : 'Send'}</button>
        </form>
        <button type="button" className="stop" onClick={optOut} disabled={stop === 'sending' || stop === 'done'}>
          {stop === 'confirm' ? 'Tap again to stop messages' : stop === 'sending' ? 'Stopping…' : stop === 'done' ? 'Messages stopped' : 'Stop messages (STOP)'}
        </button>
      </section>
    </main>
  );
}
