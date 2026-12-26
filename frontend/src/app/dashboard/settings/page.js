"use client";
import { useEffect, useState } from "react";
import { useData } from "@/providers/Data";
import { readPrefs, savePrefs } from "@/lib/prefs";

export default function Page() {
  const { chats, signOut } = useData();
  const [prefs, setPrefs] = useState(null);
  useEffect(() => {
    setPrefs(readPrefs());
  }, []);
  if (!prefs) return null;
  const set = (key, value) => {
    const next = { ...prefs, [key]: value };
    setPrefs(next);
    savePrefs(next);
  };
  const row = (title, hint, control) => (
    <label className="setting">
      <span>
        <b>{title}</b>
        <small>{hint}</small>
      </span>
      {control}
    </label>
  );
  const pick = (key, options) => (
    <select
      value={prefs[key]}
      onChange={(e) =>
        set(
          key,
          typeof options[0][0] === "number"
            ? Number(e.target.value)
            : e.target.value,
        )
      }
    >
      {options.map(([v, t]) => (
        <option key={v} value={v}>
          {t}
        </option>
      ))}
    </select>
  );
  return (
    <>
      <h1>Settings</h1>
      <section>
        <h2>Appearance</h2>
        {row(
          "Theme",
          "Saved on this device.",
          pick("theme", [
            ["dark", "Dark"],
            ["light", "Light"],
          ]),
        )}
      </section>
      <section>
        <h2>Dashboard</h2>
        {row(
          "Shipments per page",
          "Used by Shipments and Conversations.",
          pick("pageSize", [
            [10, "10"],
            [25, "25"],
            [50, "50"],
          ]),
        )}
        {row(
          "Default date range",
          "Used when Overview opens.",
          pick("days", [
            [0, "All time"],
            [7, "Last 7 days"],
            [30, "Last 30 days"],
          ]),
        )}
      </section>
      <section>
        <h2>Connection</h2>
        {row(
          "Backend",
          "Checked every few seconds.",
          <span>
            {chats.loading
              ? "Checking"
              : chats.error
                ? "Not reachable"
                : "Connected"}
          </span>,
        )}
        {row(
          "Data source",
          "Set on the server.",
          <span>
            {chats.data?.demo ? "Demo" : chats.data ? "Live" : "Unknown"}
          </span>,
        )}
      </section>
      <section>
        <h2>Session</h2>
        {row(
          "Admin sign-in",
          "Ends after 8 hours.",
          <button type="button" onClick={signOut}>
            Sign out
          </button>,
        )}
      </section>
    </>
  );
}
