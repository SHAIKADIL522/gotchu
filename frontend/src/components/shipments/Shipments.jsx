"use client";
import { useEffect, useRef, useState } from "react";
import { api, newId } from "@/lib/api/api";
import Skeleton from "@/components/ui/Skeleton";
import { readPrefs } from "@/lib/prefs";
import { useData } from "@/providers/Data";
import { nice } from "@/lib/format";

export default function Shipments({ talking }) {
  const { chats, token } = useData();
  const [selected, setSelected] = useState(null);
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("all");
  const [sort, setSort] = useState("new");
  const [page, setPage] = useState(0);
  const [size, setSize] = useState(10);
  useEffect(() => {
    setSize(Number(readPrefs().pageSize) || 10);
  }, []);

  // Any change to search, filter or sort goes back to the first page.
  function change(setter) {
    return (e) => {
      setter(e.target.value);
      setPage(0);
    };
  }

  const all = (chats.data?.chats ?? []).filter((c) => !talking || c.log.length);
  const chat = all.find((c) => c.id === selected);
  const shown = all.filter(
    (c) =>
      `${c.awb} ${nice(c.reason)}`
        .toLowerCase()
        .includes(query.trim().toLowerCase()) &&
      (status === "all" ||
        (status === "desk"
          ? c.human
          : status === "done"
            ? c.resolvedAt
            : !c.resolvedAt)),
  );
  const sorted = [...shown].sort((a, b) =>
    sort === "awb"
      ? a.awb.localeCompare(b.awb)
      : sort === "old"
        ? a.created - b.created
        : b.created - a.created,
  );
  const pages = Math.max(1, Math.ceil(sorted.length / size));
  const at = Math.min(page, pages - 1);
  return (
    <>
      <h1>{talking ? "Conversations" : "Shipments"}</h1>
      <div className="grid ship">
        <section>
          <input
            value={query}
            onChange={change(setQuery)}
            aria-label="Search"
            placeholder="Search AWB or reason"
          />
          <select
            value={status}
            onChange={change(setStatus)}
            aria-label="Status"
          >
            <option value="all">All</option>
            <option value="open">Open</option>
            <option value="done">Resolved</option>
            <option value="desk">With desk</option>
          </select>
          <select value={sort} onChange={change(setSort)} aria-label="Sort">
            <option value="new">Newest</option>
            <option value="old">Oldest</option>
            <option value="awb">AWB</option>
          </select>
          {chats.loading ? (
            <Skeleton rows={5} />
          ) : sorted.length ? (
            sorted.slice(at * size, (at + 1) * size).map((c) => (
              <button
                type="button"
                key={c.id}
                className="row"
                aria-pressed={c.id === selected}
                onClick={() => setSelected(c.id)}
              >
                {c.awb} · {nice(c.reason)}
                {c.human ? " · desk" : c.resolvedAt ? " · done" : ""}
              </button>
            ))
          ) : (
            <p>No matches.</p>
          )}
          {pages > 1 ? (
            <p className="status">
              <button
                type="button"
                disabled={!at}
                onClick={() => setPage(at - 1)}
              >
                Previous
              </button>
              {at + 1} of {pages}
              <button
                type="button"
                disabled={at >= pages - 1}
                onClick={() => setPage(at + 1)}
              >
                Next
              </button>
            </p>
          ) : null}
        </section>
        <section>
          {chats.loading ? (
            <Skeleton rows={6} />
          ) : chat ? (
            <Conversation
              key={chat.id}
              chat={chat}
              token={token}
              refresh={chats.refresh}
            />
          ) : (
            <p>Select a shipment.</p>
          )}
        </section>
        <section>
          <h2>Timeline</h2>
          {chat ? null : <p>No shipment selected.</p>}
          <ol className="timeline">
            {chat?.tl.map((t, i) => (
              <li key={`${t.at}-${i}`}>{t.event}</li>
            ))}
          </ol>
        </section>
      </div>
    </>
  );
}

function Conversation({ chat, token, refresh }) {
  const [draft, setDraft] = useState({ id: null, text: "" });
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);
  const log = useRef(null);
  const link = `/chat?id=${encodeURIComponent(chat.id)}`;

  // Keep the newest message in view.
  useEffect(() => {
    if (log.current) log.current.scrollTop = log.current.scrollHeight;
  }, [chat.log.length]);

  async function post(what, body, done) {
    setBusy(what);
    setError("");
    try {
      await api(`/admin/chats/${chat.id}`, { token, body });
    } catch {
      setError(
        what === "send"
          ? "Not confirmed. Press Send to try again safely."
          : "Could not update. Try again.",
      );
      setBusy("");
      return;
    }
    done?.();
    // The change is saved, so a failed refresh must not look like a failed send.
    try {
      await refresh();
    } catch {
      setError("Saved, but the screen could not refresh.");
    }
    setBusy("");
  }
  function send(e) {
    e.preventDefault();
    if (!draft.text.trim() || busy) return;
    const id = draft.id ?? newId();
    setDraft({ ...draft, id });
    post("send", { id, text: draft.text.trim() }, () =>
      setDraft({ id: null, text: "" }),
    );
  }
  async function copy() {
    try {
      await navigator.clipboard.writeText(`${window.location.origin}${link}`);
      setCopied(true);
    } catch {
      setError("Could not copy. Right-click the chat link instead.");
    }
  }
  return (
    <>
      <h2>{chat.awb}</h2>
      <div className="log" ref={log}>
        {chat.log.map((m, i) => (
          <div
            key={`${m.at}-${i}`}
            className={m.from === "customer" ? "m" : "m me"}
          >
            {m.text}
          </div>
        ))}
      </div>
      <p className="status">
        <button
          type="button"
          disabled={Boolean(busy)}
          onClick={() => post("take", { human: !chat.human })}
        >
          {chat.human ? "Resume AI" : "Take over"}
        </button>
        <a href={link} target="_blank" rel="noreferrer">
          Open customer chat
        </a>
        <button type="button" onClick={copy}>
          {copied ? "Copied" : "Copy chat link"}
        </button>
      </p>
      {error ? (
        <p className="error" role="alert">
          {error}
        </p>
      ) : null}
      <form onSubmit={send}>
        <input
          value={draft.text}
          onChange={(e) => setDraft({ id: null, text: e.target.value })}
          disabled={!chat.human}
          readOnly={busy === "send"}
          aria-label="Agent message"
          placeholder={chat.human ? "Message as agent" : "Take over to reply"}
        />
        <button disabled={!chat.human || Boolean(busy) || !draft.text.trim()}>
          Send
        </button>
      </form>
    </>
  );
}