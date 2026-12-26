"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";

const WORDS = [
  "Failed delivery recovery",
  "Reattempt requests",
  "Address fixes",
  "STOP respected",
  "Human desk takeover",
];

export default function Landing() {
  const router = useRouter();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  function customer(e) {
    e.preventDefault();
    const value = new FormData(e.currentTarget).get("link").trim();
    const id = value.includes("id=")
      ? value.split("id=")[1].split("&")[0]
      : value;
    router.push(`/chat?id=${encodeURIComponent(id)}`);
  }
  async function admin(e) {
    e.preventDefault();
    setBusy(true);
    setError("");
    const token = new FormData(e.currentTarget).get("token").trim();
    const res = await fetch("/session", {
      method: "POST",
      body: JSON.stringify({ token }),
    }).catch(() => null);
    if (res?.ok) return router.push("/dashboard");
    setError(res?.status === 401 ? "Wrong token." : "Backend not reachable.");
    setBusy(false);
  }
  return (
    <div className="landing">
      <section className="hero">
        <div className="marquee" aria-hidden="true">
          <div>
            {[...WORDS, ...WORDS].map((w, i) => (
              <span key={i}>{w}</span>
            ))}
          </div>
        </div>
        <h1>Order cancelled? Gotchu.</h1>
        <p>
          We reach the customer after a failed delivery and get the parcel
          moving again.
        </p>
        <a className="pill" href="#sign-in">
          Sign in
        </a>
        <div className="giant" aria-hidden="true">
          GOTCHU
        </div>
      </section>
      <section className="signin" id="sign-in">
        <form onSubmit={customer}>
          <h2>Customer</h2>
          <p>Paste the chat link we sent you.</p>
          <input
            name="link"
            required
            aria-label="Chat link"
            placeholder="Chat link"
          />
          <button className="pill">Open my chat</button>
        </form>
        <form onSubmit={admin}>
          <h2>Admin</h2>
          <p>Manage shipments and desk cases.</p>
          <input
            name="token"
            type="password"
            required
            aria-label="Admin token"
            placeholder="Admin token"
          />
          <button className="pill" disabled={busy}>
            Open dashboard
          </button>
          {error ? (
            <p className="error" role="alert">
              {error}
            </p>
          ) : null}
        </form>
      </section>
    </div>
  );
}
