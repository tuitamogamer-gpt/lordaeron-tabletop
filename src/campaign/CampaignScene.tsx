import { useEffect, useRef, useState } from 'react';
import type { Beat } from './stage';
import { useReducedMotion } from './useReducedMotion';

export type Scene = NonNullable<Beat['scene']>;

/** A one-shot illustration. Its lifetime belongs to the action, never to a media event. */
export default function CampaignScene({ scene, hold, held = false, still = false }: {
 scene: Scene; hold?: number; held?: boolean; still?: boolean;
}) {
 const reduced = useReducedMotion();
 const [failed, setFailed] = useState(false);
 const film = useRef<HTMLVideoElement>(null);
 const pausedByHold = useRef(false);
 const path = '/assets/chronicle/' + scene;
 const animate = !reduced && !still && !failed;
 useEffect(() => {
  const video = film.current;
  if (!video || video.ended) return;
  // Leave the last frame in place on a manual step or a long hold. A short step
  // can cut away early, without turning the clip into an unnaturally fast loop.
  video.playbackRate = hold ? Math.min(2, Math.max(0.8, 4000 / hold)) : 1;
  if (held) {
   pausedByHold.current = true;
   if (!video.paused) video.pause();
  } else if (pausedByHold.current) {
   pausedByHold.current = false;
   void video.play().catch(() => { if (!pausedByHold.current) setFailed(true); });
  }
 }, [animate, held, hold]);
 return <div className="campaign-scene" aria-hidden="true" data-scene={scene}>
  <img src={path + '.webp'} alt="" draggable={false} />
  {animate && <video ref={film} aria-hidden="true" autoPlay muted playsInline
   src={path + '.mp4'} onPlay={e => { if (held) e.currentTarget.pause(); }}
   onError={() => setFailed(true)} />}
 </div>;
}
