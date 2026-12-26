"use client";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import Data, { useData } from "@/providers/Data";
import { readPrefs, savePrefs } from "@/lib/prefs";
import { ErrorState } from "@/components/ui/Skeleton";

const LINKS = [
  ["", "Overview"],
  ["/shipments", "Shipments"],
  ["/conversations", "Conversations"],
  ["/desk-cases", "Desk cases"],
  ["/analytics", "Analytics"],
  ["/settings", "Settings"],
];

export default function Layout({ children }) {
  const [signed, setSigned] = useState(false);
  const path = usePathname();
  const router = useRouter();
  useEffect(() => {
    savePrefs(readPrefs());
  }, []);
  useEffect(() => {
    fetch("/session")
      .then((r) => {
        if (!r.ok) throw new Error(`Session check failed (${r.status})`);
        return r.json();
      })
      .then((d) => (d.ok ? setSigned(true) : router.replace("/")))
      .catch(() => router.replace("/"));
  }, [router]);
  const signOut = useCallback(async () => {
    await fetch("/session", { method: "DELETE" }).catch(() => {});
    router.replace("/");
  }, [router]);
  if (!signed) return <p className="pad">Loading</p>;
  return (
    <Data signOut={signOut}>
      <div className="shell">
        <header className="topbar">
          <Link href="/dashboard" className="brand">
            <img src="/logo.png" alt="" width="36" height="36" />
            Gotchu
          </Link>
          <nav aria-label="Dashboard">
            {LINKS.map(([to, name]) => {
              const href = `/dashboard${to}`;
              const active =
                path === href || (to !== "" && path.startsWith(`${href}/`));
              return (
                <Link
                  key={name}
                  href={href}
                  aria-current={active ? "page" : undefined}
                >
                  {name}
                  {name === "Desk cases" ? <Alerts /> : null}
                </Link>
              );
            })}
          </nav>
          <button type="button" onClick={signOut}>
            Sign out
          </button>
        </header>
        <div className="shell top">
          <main key={path} className="enter">
            <Errors />
            {children}
          </main>
        </div>
      </div>
    </Data>
  );
}
function Errors() {
  const { chats, signOut } = useData();
  const expired = Boolean(chats.error?.includes("401"));
  useEffect(() => {
    if (expired) signOut();
  }, [expired, signOut]);
  return chats.error ? (
    <ErrorState message={chats.error} onRetry={chats.refresh} />
  ) : null;
}
function Alerts() {
  const { events } = useData();
  const n = events.data?.events.filter(
    (e) => e.status === "needs_desk" && !e.case_closed,
  ).length;
  return n ? (
    <span className="badge" aria-label={`${n} open cases`}>
      {n}
    </span>
  ) : null;
}
