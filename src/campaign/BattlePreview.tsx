import { useEffect, useState, type CSSProperties } from 'react';
import { ArrowLeft, Crosshair, Dices, Play, RotateCcw, Shield, Swords, Target } from 'lucide-react';
import type { Color, Die } from '../rules/model';
import type { CombatPresentation } from './combat-flow';
import D8 from './D8';
import DuelStage from './DuelStage';
import { diceSettleMs, DICE_STAGGER_MS, DICE_TOSS_MS, LIVE_BEATS } from './table-time';
import './battle-preview.css';

const drills = [
 { kind: 'melee', color: 'red', label: 'Melee', icon: Swords, action: 'Strike', windup: 'Closing the distance', result: 'Melee strike' },
 { kind: 'ranged', color: 'blue', label: 'Ranged', icon: Crosshair, action: 'Fire', windup: 'Taking aim', result: 'Ranged strike' },
 { kind: 'defend', color: 'green', label: 'Guard', icon: Shield, action: 'Block', windup: 'Bracing for impact', result: 'Attack blocked' },
] as const;
const target = 5;
const hit = (die: Die) => die.value >= target;
const prepare = (color: Color): Die[] => Array.from({ length: 4 }, (_, id) =>
 ({ id, color, value: 0, removed: false, rerolled: false, spotted: false }));
const motionQuery = '(prefers-reduced-motion: reduce)';

/** A self-contained drill. No campaign state, saved games or game random stream are involved. */
export default function BattlePreview() {
 const [drill, setDrill] = useState<typeof drills[number]>(drills[0]);
 const [dice, setDice] = useState(() => prepare(drills[0].color));
 const [selected, setSelected] = useState<number[]>([]);
 const [thrown, setThrown] = useState<number[]>([]);
 const [phase, setPhase] = useState<CombatPresentation['phase']>('idle');
 const [played, setPlayed] = useState(false);
 const [reduced, setReduced] = useState(() => typeof window !== 'undefined' && !!window.matchMedia?.(motionQuery).matches);
 const rolled = dice[0].value > 0, rolling = thrown.length > 0, playing = phase !== 'idle';
 const busy = rolling || playing, rerolled = dice.some(d => d.rerolled);
 const canChoose = rolled && !busy && !played && !rerolled;
 const hits = dice.filter(hit).length, failed = rolled && hits === 0;
 const contact = phase === 'impact' || phase === 'recovery';
 const outcome = failed ? 'Enemy strike' : drill.result;

 useEffect(() => {
  const media = window.matchMedia?.(motionQuery);
  if (!media) return;
  const update = () => setReduced(media.matches);
  media.addEventListener?.('change', update);
  return () => media.removeEventListener?.('change', update);
 }, []);
 useEffect(() => {
  if (!rolling) return;
  if (reduced) { setThrown([]); return; }
  const timer = window.setTimeout(() => setThrown([]), diceSettleMs(thrown.length));
  return () => window.clearTimeout(timer);
 }, [rolling, thrown.length, reduced]);
 useEffect(() => {
  if (!playing) return;
  if (reduced) { setPhase('idle'); return; }
  const timers = (['action', 'impact', 'recovery', 'complete'] as const).map(beat =>
   window.setTimeout(() => setPhase(beat === 'complete' ? 'idle' : beat), LIVE_BEATS[beat]));
  return () => timers.forEach(timer => window.clearTimeout(timer));
 }, [playing, reduced]);

 function changeDrill(next: typeof drill) {
  setDrill(next);
  setDice(prepare(next.color));
  setSelected([]);
  setPlayed(false);
 }
 function roll(again = false) {
  const ids = again ? selected : dice.map(d => d.id);
  const next = dice.map(d => ids.includes(d.id) ? { ...d, value: 1 + Math.floor(Math.random() * 8), rerolled: again } : d);
  setDice(next);
  setThrown(reduced ? [] : ids);
  setSelected(again ? [] : next.filter(d => !hit(d)).map(d => d.id));
  setPlayed(false);
 }
 function play() {
  setPlayed(true);
  setSelected([]);
  if (!reduced) setPhase('anticipation');
 }
 const count = `${hits} ${hits === 1 ? 'hit' : 'hits'} out of ${dice.length}`;
 const title = rolling ? (rerolled ? 'Rerolling…' : 'Rolling…')
  : playing && !contact ? (failed ? 'Brace for impact' : drill.windup)
  : played ? outcome : rolled ? count : drill.kind === 'defend' ? 'Sword guard' : drill.result;
 const note = rolling ? 'Each die showing 5 or higher scores a hit.'
  : playing && !contact ? (rolled ? count : 'Watch the move before trying it with dice.')
  : played ? (rolled ? `${count}. ${failed ? 'The opponent strikes back.' : 'Your move succeeds.'}` : 'Try the same move with a roll of your own.')
  : canChoose ? 'Select dice to reroll once, or keep your roll. Misses start selected.'
  : rerolled ? 'Your roll is final. Play the exchange to see the outcome.'
  : 'Roll a 5 or higher on any die to succeed. If all four miss, the opponent strikes back.';
 const fresh = !rolled || played;

 return <main className="battle-preview">
  <div className="practice-table">
   <header className="practice-heading">
    <h1>Combat practice</h1>
    <a href="./"><ArrowLeft size={16} aria-hidden />Back to game</a>
   </header>
   <div className="practice-frame">
    <div className="practice-arena" aria-hidden="true">
     <DuelStage kind={rolling ? 'rolling' : played ? failed ? 'hurt' : drill.kind : 'ready'} phase={phase} pace={1} />
    </div>
    <section className="practice-controls" aria-label="Practice round">
     <div className="practice-pool">
      <div className="practice-drills" role="group" aria-label="Practice move">
       {drills.map(move => <button type="button" key={move.kind} className={`practice-${move.color}`} aria-pressed={move === drill} disabled={busy}
        onClick={() => { if (move !== drill) changeDrill(move); }}><move.icon size={17} aria-hidden />{move.label}</button>)}
      </div>
      <div className="practice-dice" role="group" aria-label="Practice dice" aria-busy={rolling} style={{ '--die-toss': `${DICE_TOSS_MS}ms` } as CSSProperties}>
       {dice.map(d => <D8 key={d.id} die={d} index={d.id} hit={hit(d)} disabled={!canChoose} animate={thrown.includes(d.id)}
        delay={Math.max(0, thrown.indexOf(d.id)) * DICE_STAGGER_MS} selected={canChoose && selected.includes(d.id)}
        selectionOrder={selected.indexOf(d.id) + 1} onSelect={() => setSelected(ids => ids.includes(d.id) ? ids.filter(id => id !== d.id) : [...ids, d.id])} />)}
      </div>
     </div>
     <div className="practice-command">
      <span className="practice-target"><Target size={15} aria-hidden />Target {target}+</span>
      <div role="status" aria-atomic="true"><h2>{title}</h2><p>{note}</p></div>
      <div className="practice-actions">
       <button type="button" className="practice-primary" disabled={busy} onClick={() => fresh ? roll() : play()}>
        {fresh ? <Dices size={18} aria-hidden /> : <drill.icon size={17} aria-hidden />}
        {rolling ? 'Rolling…' : playing ? 'In combat…' : fresh ? (rolled ? 'Roll again' : 'Roll 4 dice') : failed ? 'Resolve' : drill.action}
       </button>
       {fresh ? <button type="button" disabled={busy} onClick={play}><Play size={15} aria-hidden />{played ? 'Replay' : 'Preview move'}</button>
        : <button type="button" disabled={!canChoose || !selected.length} onClick={() => roll(true)}><RotateCcw size={15} aria-hidden />
         {rerolled ? 'Reroll used' : canChoose && selected.length ? `Reroll (${selected.length})` : 'Reroll'}
        </button>}
      </div>
     </div>
    </section>
   </div>
   <p className="practice-note">Practice rolls leave your campaign and saves unchanged.</p>
  </div>
 </main>;
}
