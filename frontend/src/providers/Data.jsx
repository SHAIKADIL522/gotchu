'use client';
import { createContext, useContext } from 'react';
import { usePoll } from '@/lib/hooks/usePoll';
const Ctx = createContext(null);
export const useData = () => useContext(Ctx);
export default function Data({ token, signOut, children }) {
  const chats = usePoll('/admin/chats', 4000, token);
  const events = usePoll('/admin/ndr-events', 10000, token);
  return <Ctx.Provider value={{ token, signOut, chats, events }}>{children}</Ctx.Provider>;
}
