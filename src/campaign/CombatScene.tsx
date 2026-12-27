import type { CSSProperties } from 'react';
import { Crosshair, Dices, Flame, Footprints, Heart, HeartCrack, PawPrint, Shield, Skull, Swords, Trophy } from 'lucide-react';
import { BASE_PACK as p } from '../data/base';
import { capacity, character, faction, other } from '../rules/common';
import { eventBoss } from '../rules/world';
import { lastEscapedHero } from '../multiplayer/ownership';
import type { GameView } from '../rules/view';
import { CardArt, FactionCrest } from './Art';
import { BossPortrait, CreatureGlyph } from './design-system';
import { factionLabel, HeroPortrait } from './parts';
import { beatTiming, type CombatCue, type CombatPresentation } from './combat-flow';
import { roundForecast } from './combat-forecast';
import { outcomeNext, outcomeTitle, sceneWords } from './combat-report';
import { landscapeFor } from './landscape';
import EnemyInfo from './CombatEnemyInfo';

const counters = { damage: Crosshair, defense: Swords, armor: Shield, attrition: Flame } as const;
const lanes = Object.keys(counters) as (keyof typeof counters)[];

/** A short receipt on the field. Only settled changes belong here. */
function Impact({ state, cue }: { state: GameView; cue: CombatCue }) {
 const b = state.battle!, old = cue.before.battle!;
 const id = cue.heroId, side = id ? faction(p, id) : b.first, box = old.boxes[side];
 if (cue.kind === 'bank' || cue.kind === 'power') {
  return lanes.map(key => {
   const added = b.boxes[side][key] - box[key], Glyph = counters[key];
   return added > 0 && <span className={key} key={key}><Glyph />+{added}</span>;
  });
 }
 if (cue.kind === 'heal' || cue.kind === 'hurt') {
  if (cue.pet) return <span className="wound"><PawPrint />−1</span>;
  if (id && b.defeated.includes(id)) return <span className="wound"><Skull /></span>;
  const delta = (state.heroes.find(h => h.id === id)?.health ?? 0) - (cue.before.heroes.find(h => h.id === id)?.health ?? 0);
  return delta !== 0 && <span className={delta < 0 ? 'wound' : 'mend'}><Heart />{delta < 0 ? '−' : '+'}{Math.abs(delta)}</span>;
 }
 if (b.kind !== 'pve') return <>{[b.first, other(b.first)].map(f =>
  b.wounds[f] > 0 && <span key={f} className="wound"><FactionCrest faction={f} /><HeartCrack />{b.wounds[f]}</span>)}</>;
 const { stopped = 0, wounds = 0 } = cue.incoming ?? {};
 const attrition = cue.kind === 'melee' && eventBoss(p, cue.before)?.combat !== 'spilskin' ? box.attrition : 0;
 return <>
  {cue.kind === 'melee' && box.defense > 0 && <span className="defense"><Swords />{box.defense}</span>}
  {attrition > 0 && <span className="attrition"><Flame />{attrition}</span>}
  {!!cue.kills && <span className="slain"><Skull />{cue.kills}</span>}
  {stopped > 0 && <span className="armor"><Shield />{stopped}</span>}
  {wounds > 0 && <span className="wound"><HeartCrack />{wounds}</span>}
 </>;
}

function BattleMeter({ value, total, title, enemy = false }: { value: number; total: number; title: string; enemy?: boolean }) {
 const fraction = Math.max(0, Math.min(1, value / Math.max(1, total)));
 return <span className={`battle-health${enemy ? ' enemy-health' : ''}`} title={title} aria-label={title}>
  <i style={{ width: `${fraction * 100}%` }} />
  {total > 1 && total <= 12 && <span aria-hidden="true" className="battle-ticks" style={{ backgroundSize: `${100 / total}% 100%` }} />}
  <small>{value} HP</small>
 </span>;
}

export default function CombatScene({ state, busy, presentation, live = 0, intro = false, enemyHealth }: {
 state: GameView; live?: number; busy: boolean; presentation?: CombatPresentation; intro?: boolean;
 enemyHealth?: number;
}) {
 const b = state.battle!, cue = busy ? undefined : presentation?.cue, phase = cue ? presentation!.phase : 'idle';
 const kind = busy ? 'rolling' : cue?.kind ?? 'ready', revealed = phase === 'impact' || phase === 'recovery';
 const beats = beatTiming(cue, live);
 const duration = (live || 1) * (phase === 'anticipation' ? beats.action : phase === 'action' ? beats.impact - beats.action
  : phase === 'impact' ? beats.recovery - beats.impact : beats.complete - beats.recovery);
 const over = b.stage === 'over', won = b.winner === b.first, pve = b.kind === 'pve';
 const result = outcomeTitle(b), escaped = pve && !b.participants.length;
 const idle = over ? { heading: result, detail: outcomeNext(p, state) } : sceneWords(p, state, roundForecast(p, state));
 const heading = busy ? 'The dice are in motion…' : cue ? !revealed ? cue.anticipation : over ? result : cue.title : idle.heading;
 const detail = busy ? 'They count once they lie still.' : cue ? revealed ? cue.detail : '' : idle.detail;

 // Group strikes and incoming wounds belong to a faction until a recipient is selected.
 const collective = kind === 'ranged' || kind === 'melee' || kind === 'defend';
 const actor = collective ? undefined : cue?.heroId ?? b.active?.heroId;
 const left = actor ? faction(p, actor) : b.first, right = other(left);
 const standing = (f: typeof left) => b.participants.filter(id => faction(p, id) === f && !b.defeated.includes(id));
 const friends = standing(left), rivals = standing(right);
 const heroId = actor ?? (friends.length === 1 ? friends[0] : !b.participants.length ? lastEscapedHero(b) : undefined);
 const hero = state.heroes.find(h => h.id === heroId);
 const opponent = !pve && rivals.length === 1 ? rivals[0] : undefined;
 const opponentHero = opponent && state.heroes.find(h => h.id === opponent);
 const damage = b.boxes[b.first].damage;
 const Emblem = busy ? Dices : over ? escaped ? Footprints : b.winner === 'draw' ? Swords : won || !pve ? Trophy : Skull
  : b.stage === 'wounds' ? HeartCrack : b.stage === 'defense' ? Shield : Swords;
 const enemy = (phase !== 'recovery' && cue?.target) || state.enemies.find(e => b.enemies.includes(e.id)) || b.killed?.at(-1);
 const creature = p.creatures.find(c => c.id === enemy?.creature), boss = p.overlords.find(o => o.id === b.boss) ?? p.events.find(e => e.id === b.boss && e.boss);

 // Effects travel between the pieces in play, only when their side actually strikes.
 const old = cue?.before.battle, card = cue?.cardId && p.cards.find(c => c.id === cue.cardId);
 const strength = (side: typeof left) => {
  const box = old?.boxes[side];
  return !box ? 0 : kind === 'ranged' ? box.damage : kind === 'melee' ? box.defense + box.attrition : 0;
 };
 const outgoing = strength(left) > 0, incoming = kind === 'defend' || (!pve && strength(right) > 0);
 const attrition = kind === 'melee' && pve && !old?.boxes[left].defense;
 const counter = kind === 'ranged' && !!cue?.incoming;
 const guarding = !!cue?.incoming?.stopped && (!counter || revealed);
 const leftHit = kind === 'hurt' && !cue?.pet || !!cue?.incoming?.wounds || !pve && b.wounds[left] > 0 && collective;
 const rightHit = outgoing && (pve || b.wounds[right] > 0);
 const name = (id: string) => character(p, id).name.split(' ')[0];
 return <section className={`battle-scene cinematic-scene beat-${phase} cue-${kind} ${over && (!cue || revealed) ? `finished ${escaped ? 'escaped' : b.winner === 'draw' ? 'draw' : won ? 'victory' : 'defeat'}` : ''}`}
  aria-label="Battle animation" aria-busy={presentation?.busy || busy} style={{ '--beat-time': duration + 'ms' } as CSSProperties}>
  <div className={`duel-stage ${b.boss ? 'citadel' : ''}`} aria-hidden="true" data-move={kind} data-beat={phase}>
   {!b.boss && <img key={b.region} className="duel-landscape" alt="" src={landscapeFor(b.region)} onError={e => { e.currentTarget.hidden = true; }} />}
   {intro && b.boss && <video className="duel-sky" muted autoPlay playsInline poster="/assets/chronicle/citadel.webp" src="/assets/chronicle/citadel.mp4" />}
   {!cue && <span className="battle-emblem" key={busy ? 'toss' : b.stage}><Emblem strokeWidth={1.65} /></span>}
  </div>
  <div className={`battle-fighter hero ${guarding ? 'guarding' : ''} ${leftHit && revealed ? 'struck' : ''}`}>
   <div className="battle-portrait-ring">
    {hero ? <HeroPortrait id={hero.id} small /> : <FactionCrest faction={left} />}
    {guarding && <i className="battle-shield" aria-hidden="true"><Shield size={32} /></i>}
   </div>
   <span>{hero ? name(hero.id) : factionLabel(left)}</span>
   {hero && !b.defeated.includes(hero.id) && <BattleMeter value={hero.health} total={capacity(p, hero).health} title={`${name(hero.id)} has ${hero.health} health left`} />}
  </div>
  <div className={`battle-fighter enemy ${rightHit && revealed ? 'struck' : ''}`}>
   <EnemyInfo state={state}><div className="battle-portrait-ring" data-figure={enemy?.color}>
    {opponent ? <HeroPortrait id={opponent} small /> : boss ? <BossPortrait id={boss.id} /> : creature ? <CreatureGlyph type={creature.rule} name={creature.name} /> : <FactionCrest faction={right} />}
   </div></EnemyInfo>
   <span>{opponent ? name(opponent) : boss?.name ?? creature?.name ?? factionLabel(right)}</span>
   {opponentHero && <BattleMeter value={opponentHero.health} total={capacity(p, opponentHero).health} title={`${name(opponentHero.id)} has ${opponentHero.health} health left`} />}
   {pve && !over && !!enemyHealth && <BattleMeter enemy value={Math.max(0, enemyHealth - damage)} total={enemyHealth}
    title={`${enemyHealth} total enemy health less ${damage} damage already banked`} />}
  </div>
  {cue && <div key={cue.key} className="battle-exchange" aria-hidden="true">
   {phase === 'action' && outgoing && !attrition && <i className="battle-flight outbound" />}
   {phase === 'action' && incoming && <i className="battle-flight inbound" />}
   {phase === 'impact' && counter && <i className="battle-flight inbound counter" />}
   {phase === 'impact' && (leftHit || guarding || kind === 'heal') && <i className="battle-contact near" />}
   {phase === 'impact' && rightHit && <i className={`battle-contact far ${attrition ? 'ember' : ''}`} />}
   <div className="battle-impact">
    {card && <span className="battle-card"><CardArt card={card} /></span>}
    {revealed && <Impact state={state} cue={cue} />}
   </div>
  </div>}
  <div className="battle-scene-center" aria-label={cue ? `Battle animation: ${phase}` : 'Ready for your decision'}>
   <strong role="status">{heading}</strong><small>{detail}</small>
  </div>
 </section>;
}
