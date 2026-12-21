import { useEffect, useLayoutEffect, useRef, type CSSProperties } from 'react';
import type { CombatCue, CombatPresentation } from './combat-flow';
import { LIVE_BEATS } from './table-time';
import { useReducedMotion } from './useReducedMotion';

type Kind = CombatCue['kind'] | 'ready' | 'rolling';
type Phase = CombatPresentation['phase'];
type Beats = Record<keyof typeof LIVE_BEATS, number>;
const path = '/assets/combat-motion/';

// One complete 24 fps slash, with blade contact on frame 14. The parry is a slower, looping hold.
// Sample each section independently so that a late timer never reveals a hit before the game does.
const keys = {
 anticipation: [0, 7, 0, 3], action: [7, 14, 3, 6],
 impact: [14, 23, 6, 9], recovery: [23, 35, 9, 11],
} as const;

function playSheet(element: HTMLElement | null, first: number, last: number, columns: number, rows: number, duration: number) {
 if (!element?.animate) return;
 const frames = Array.from({ length: Math.abs(last - first) + 1 }, (_, i) => {
  const frame = first + i * Math.sign(last - first);
  const x = frame % columns / (columns - 1), y = Math.floor(frame / columns) / (rows - 1);
  return { backgroundPosition: (100 * x) + '% ' + (100 * y) + '%', easing: 'steps(1, end)' };
 });
 return element.animate(frames, { duration, fill: 'both' });
}

/** Practice uses the two sparring miniatures. Campaign fights use the participants on the table. */
export default function DuelStage({ kind, phase, pace = 1, beats = LIVE_BEATS }: {
 kind: Kind; phase: Phase; pace?: number; beats?: Beats;
}) {
 const reduced = useReducedMotion();
 const reverse = kind === 'defend' || kind === 'hurt';
 const attack = useRef<HTMLSpanElement>(null), guard = useRef<HTMLSpanElement>(null);
 const striking = kind === 'melee' || kind === 'ranged' || reverse;
 const duration = pace * (phase === 'anticipation' ? beats.action
  : phase === 'action' ? beats.impact - beats.action
  : phase === 'impact' ? beats.recovery - beats.impact : beats.complete - beats.recovery);

 useEffect(() => {
  // Warm the opposite pair only when the combat surface is mounted.
  if (!reduced) for (const file of ['opponentSlash', 'knightGuard']) {
   const image = new Image();
   image.src = path + file + '.webp';
  }
 }, [reduced]);
 useLayoutEffect(() => {
  if (reduced || phase === 'idle' || !striking) return;
  const [a, b, c, d] = keys[phase];
  // Frames 35 → 26 raise the blade and point it forward for a ranged shot.
  const swing = kind !== 'ranged' ? playSheet(attack.current, a, b, 6, 6, duration)
   : phase === 'anticipation' ? playSheet(attack.current, 35, 26, 6, 6, duration)
   : phase === 'recovery' ? playSheet(attack.current, 26, 35, 6, 6, duration) : undefined;
  const parry = playSheet(guard.current, c, d, 4, 3, duration);
  return () => { swing?.cancel(); parry?.cancel(); };
 }, [phase, duration, reduced, striking, reverse, kind]);

 return <div className="duel-stage" aria-hidden="true" data-move={kind} data-beat={phase}
  style={{ '--beat-time': duration + 'ms' } as CSSProperties}>
  <div className={'duel-floor' + (reverse ? ' duel-reverse' : '')}>
   <div className="duel-piece duel-attack"><span ref={attack} /></div>
   <div className="duel-piece duel-guard"><span ref={guard} /></div>
   {kind === 'ranged' && phase === 'action' && <i className="duel-bolt" />}
   {kind === 'defend' && (phase === 'action' || phase === 'impact') && <i className="duel-barrier" />}
   {phase === 'impact' && <i className={striking ? 'duel-contact' : 'duel-aura'} />}
  </div>
 </div>;
}
