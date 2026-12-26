"use client";
import { useEffect, useState } from "react";
import Overview from "@/components/dashboard/Overview";
import { readPrefs } from "@/lib/prefs";
import { useData } from "@/providers/Data";
export default function Page() {
  const { chats } = useData();
  const [days, setDays] = useState(0);
  useEffect(() => {
    setDays(readPrefs().days);
  }, []);
  const start = new Date().setHours(0, 0, 0, 0) - (days - 1) * 86400000;
  const all = chats.data?.chats ?? [];
  return (
    <>
      <div className="title">
        <h1>Overview</h1>
        <select
          value={days}
          onChange={(e) => setDays(Number(e.target.value))}
          aria-label="Date range"
        >
          <option value="0">All time</option>
          <option value="7">Last 7 days</option>
          <option value="30">Last 30 days</option>
        </select>
      </div>
      <Overview
        chats={days ? all.filter((c) => c.created >= start) : all}
        days={days}
        loading={chats.loading}
      />
    </>
  );
}
