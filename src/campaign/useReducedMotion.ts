import { useEffect, useState, useSyncExternalStore } from 'react';

const key = 'lordaeron-reduce-motion';
function readPreference() {
 try { return localStorage.getItem(key) === 'on'; } catch { return false; }
}
let preference = readPreference();
const listeners = new Set<() => void>();
function sync() {
 preference = readPreference();
 listeners.forEach(update => update());
}
function subscribe(update: () => void) {
 if (!listeners.size) window.addEventListener('storage', sync);
 listeners.add(update);
 return () => {
  listeners.delete(update);
  if (!listeners.size) window.removeEventListener('storage', sync);
 };
}
export function setReducedMotion(enabled: boolean) {
 preference = enabled;
 try { localStorage.setItem(key, enabled ? 'on' : 'off'); } catch { /* Session only. */ }
 listeners.forEach(update => update());
}

export function useMotionPreference() {
 return useSyncExternalStore(subscribe, () => preference, () => false);
}

export function useSystemMotion() {
 const [media] = useState(() => typeof window === 'undefined' ? undefined : window.matchMedia?.('(prefers-reduced-motion: reduce)'));
 const [reduced, setReduced] = useState(!!media?.matches);
 useEffect(() => {
  if (!media) return;
  const update = () => setReduced(media.matches);
  media.addEventListener?.('change', update);
  return () => media.removeEventListener?.('change', update);
 }, [media]);
 return reduced;
}

/** System settings take priority. A player can also opt out on this device. */
export function useReducedMotion() {
 const system = useSystemMotion();
 const optedOut = useMotionPreference();
 return system || optedOut;
}
