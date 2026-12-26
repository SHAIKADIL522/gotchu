"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "@/lib/api/api";
// Keeps old data during refresh; `loading` is true only before the first answer.
export function usePoll(path, ms, token) {
  const [state, setState] = useState({ data: null, error: "", loading: true });
  const seq = useRef(0);
  const refresh = useCallback(async () => {
    if (!path) return;
    const n = ++seq.current;
    try {
      const data = await api(path, { token });
      if (n === seq.current) setState({ data, error: "", loading: false });
    } catch (e) {
      if (n === seq.current)
        setState((s) => ({
          data: e.status === 401 ? null : s.data,
          error: e.message,
          loading: false,
        }));
    }
  }, [path, token]);
  useEffect(() => {
    let timer,
      live = true;
    const tick = async () => {
      await refresh();
      if (live) timer = setTimeout(tick, ms);
    };
    tick();
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [refresh, ms]);
  return { ...state, refresh };
}
