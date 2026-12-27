import Skeleton from "@/components/ui/Skeleton";
import TrendChart from "@/components/charts/TrendChart";
import DonutChart from "@/components/charts/DonutChart";

const DAY = 86400000;
const OUTCOMES = [
  ["reattempt", "Reattempt booked"],
  ["address", "Address updated"],
  ["payment-mode", "Switched to prepaid"],
  ["rto", "Return to sender"],
];
const nice = (s) => String(s).replace(/_/g, " ").toLowerCase();
const count = (list) =>
  Object.entries(
    list.reduce((n, k) => ({ ...n, [k]: (n[k] ?? 0) + 1 }), {}),
  ).sort((a, b) => b[1] - a[1]);
const dayKey = (t) => new Date(t).toDateString();

export default function Overview({ chats, days, loading }) {
  const done = chats.filter((c) => c.resolvedAt);
  const times = done
    .map((c) => (c.resolvedAt - c.created) / 60000)
    .sort((a, b) => a - b);
  const contacted = chats.filter((c) => c.log.length);
  // Booked rescues, not confirmed deliveries: the last accepted change was not a return.
  const rescued = contacted.filter((c) => {
    const last = c.tl
      .filter((t) =>
        /^TMS accepted: (reattempt|address|payment-mode|rto)$/.test(t.event),
      )
      .at(-1);
    return last && !last.event.endsWith("rto");
  });
  const cards = [
    ["Contacted", contacted.length],
    [
      "Rescued %",
      contacted.length
        ? `${Math.round((rescued.length / contacted.length) * 100)}%`
        : "-",
    ],
    ["Resolved", done.length],
    [
      "Resolved share",
      chats.length ? `${Math.round((done.length / chats.length) * 100)}%` : "-",
    ],
    [
      "Median minutes",
      times.length ? Math.round(times[Math.floor(times.length / 2)]) : "-",
    ],
  ];
  const span = Array.from({ length: days || 14 }, (_, i) =>
    dayKey(Date.now() - ((days || 14) - 1 - i) * DAY),
  );
  const series = [
    ["Shipments", chats.map((c) => dayKey(c.created)), "var(--blue)"],
    ["Resolved", done.map((c) => dayKey(c.resolvedAt)), "var(--teal)"],
  ].map(([name, keys, color]) => ({
    name,
    color,
    values: span.map((d) => keys.filter((k) => k === d).length),
  }));
  const reasons = count(chats.map((c) => nice(c.reason)));
  const outcomes = count(
    chats.flatMap((c) =>
      c.tl
        .filter((t) => t.event.startsWith("TMS accepted: "))
        .map((t) => t.event.slice(14)),
    ),
  );
    const accepted = Object.fromEntries(outcomes);
  
  return (
    <div className="overview">
      <div className="cards">
        {loading ? (
          <Skeleton rows={1} height={86} />
        ) : (
          cards.map(([label, value]) => (
            <div key={label} className="card">
              <small>{label}</small>
              <b>{value}</b>
            </div>
          ))
        )}
      </div>
      <section className="wide">
        <h2>Daily shipments and resolutions{days ? "" : " (last 14 days)"}</h2>
        {loading ? (
          <Skeleton rows={1} height={260} />
        ) : (
          <TrendChart
            labels={span.map((d) => d.slice(4, 10))}
            series={series}
          />
        )}
      </section>
      <section>
        <h2>Failure reasons</h2>
        {loading ? (
          <Skeleton rows={1} height={220} />
        ) : reasons.length ? (
          <DonutChart data={reasons} unit="shipments" />
        ) : (
          <p>No shipments in this range.</p>
        )}
      </section>
           <section>
        <h2>Accepted outcomes</h2>
        {loading ? (
          <Skeleton rows={4} height={40} />
        ) : (
          <ul className="an-rows">
            {OUTCOMES.map(([key, label]) => (
              <li key={key}>
                <span>{label}</span>
                <small>{accepted[key] ?? 0}</small>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}