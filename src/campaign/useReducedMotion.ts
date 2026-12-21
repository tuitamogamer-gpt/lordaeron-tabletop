import { useEffect, useState } from 'react';

/** Respect changes to the system motion preference during a game. */
export function useReducedMotion() {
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
