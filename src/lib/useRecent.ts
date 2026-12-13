import { useSyncExternalStore } from "react";
import { RECENT_KEY, addRecent, parseRecent, type RecentCheck } from "./recent";

// The browser side of "Your recent checks": the list lives in this browser's own storage and is never sent anywhere.

const EMPTY: RecentCheck[] = [];
let cache: { raw: string | null; list: RecentCheck[] } = { raw: null, list: EMPTY };
const listeners = new Set<() => void>();

/** The list as the browser has it now. The same array comes back until the stored text changes. */
export function readRecent(): RecentCheck[] {
  let raw: string | null = null;
  try {
    raw = window.localStorage.getItem(RECENT_KEY);
  } catch {
    // Storage is blocked (private mode, a strict setting): behave as if nothing was kept.
  }
  if (raw !== cache.raw) cache = { raw, list: raw ? parseRecent(raw) : EMPTY };
  return cache.list;
}

function write(list: RecentCheck[]): void {
  try {
    if (list.length === 0) window.localStorage.removeItem(RECENT_KEY);
    else window.localStorage.setItem(RECENT_KEY, JSON.stringify(list));
  } catch {
    // Storage is full or blocked: the list is simply not kept.
  }
  listeners.forEach((tell) => tell());
}

function subscribe(onChange: () => void): () => void {
  listeners.add(onChange);
  window.addEventListener("storage", onChange); // another tab of this site changed the list
  return () => {
    listeners.delete(onChange);
    window.removeEventListener("storage", onChange);
  };
}

export const rememberCheck = (entry: RecentCheck): void => write(addRecent(readRecent(), entry));
export const forgetChecks = (): void => write([]);

/** Empty on the server and on the first paint, then whatever this browser kept. */
export function useRecent(): RecentCheck[] {
  return useSyncExternalStore(subscribe, readRecent, () => EMPTY);
}
