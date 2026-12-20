import EnemyInfo from './CombatEnemyInfo';
import { Icon } from '../components';
import { BASE_PACK as p } from '../data/base';
import { capacity, character, faction } from '../rules/common';
import { lastEscapedHero } from '../multiplayer/ownership';
import type { GameView } from '../rules/view';
import { BossPortrait, CreatureGlyph } from './design-system';
import { factionLabel, HeroPortrait } from './parts';
import { beatTiming, type CombatPresentation } from './combat-flow';
import DuelStage from './DuelStage';
import { roundForecast } from './combat-forecast';
import { outcomeNext, sceneWords } from './combat-report';

export default function CombatScene({ state, busy, presentation, live = 0 }: { state: GameView; live?: number; busy: boolean; presentation?: CombatPresentation }) {
 const b = state.battle!, cue = presentation?.cue, phase = presentation?.phase ?? 'idle';
 const heroId = cue?.heroId ?? b.active?.heroId ?? b.participants.find(id => !b.defeated.includes(id)) ?? b.participants[0] ?? lastEscapedHero(b);
 const hero = state.heroes.find(h => h.id === heroId);
 const enemy = state.enemies.find(e => b.enemies.includes(e.id)) ?? cue?.before.enemies.find(e => cue.before.battle?.enemies.includes(e.id)) ?? b.killed?.[0];
 const creature = p.creatures.find(c => c.id === enemy?.creature), boss = p.overlords.find(o => o.id === b.boss) ?? p.events.find(e => e.id === b.boss && e.boss);
 const opponent = b.kind !== 'pve' ? b.participants.find(id => faction(p, id) !== faction(p, heroId)) : undefined;
 const over = b.stage === 'over', won = b.winner === b.first;
 const result = b.winner === 'draw' ? 'Draw' : b.kind === 'pve' ? won ? 'Victory' : 'Defeat' : `${factionLabel(b.winner ?? '')} victory`;
 // While the table waits for the player the scene says where the round stands; a finished fight says what follows it.
 const idle = over ? { heading: result, detail: outcomeNext(p, state) } : sceneWords(p, state, roundForecast(p, state));
 const revealed = phase === 'impact' || phase === 'recovery';
 const heading = busy ? 'The dice are in motion…' : cue ? phase === 'anticipation' ? cue.anticipation : over && revealed ? result : cue.title : idle.heading;
 // While the dice tumble nothing is read off them (Combat.tsx keeps the summary of before the throw for the same reason).
 const detail = busy ? 'They count once they lie still.' : cue ? revealed ? cue.detail : 'A moment before the clash' : idle.detail;
 const kind = busy ? 'rolling' : cue?.kind ?? 'ready';
 const phaseIndex = ['anticipation', 'action', 'impact', 'recovery'].indexOf(phase);
 const fighterClass = (side: 'hero' | 'enemy') => {
  if (!cue) return busy && side === 'hero' ? 'channeling' : '';
  if (side === 'hero') return cue.kind === 'hurt' ? 'receiving' : cue.kind === 'heal' || cue.kind === 'bank' || cue.kind === 'power' ? 'channeling' : cue.kind === 'defend' ? 'guarding' : 'attacking';
  return cue.kind === 'hurt' || cue.kind === 'defend' ? 'attacking' : cue.kind === 'melee' || cue.kind === 'ranged' ? 'receiving' : '';
 };
 return <section className={`battle-scene cinematic-scene beat-${phase} cue-${kind} ${over && (!cue || revealed) ? `finished ${won ? 'victory' : 'defeat'}` : ''}`} aria-label="Battle animation" aria-busy={presentation?.busy || busy}>
  <DuelStage kind={kind} phase={phase} pace={live || 1} beats={beatTiming(cue, live)} />
  <span className="battle-scene-caption">{over && (!cue || revealed) ? 'ENCOUNTER COMPLETE' : 'THE BATTLEFIELD'}</span>
  <div className={`battle-fighter hero ${fighterClass('hero')}`}><div className="battle-portrait-ring">{hero ? <HeroPortrait id={hero.id} small /> : <Icon name="flag" size={32} />}<i className="battle-shield"><Icon name="shield" size={32} /></i></div><span>{hero ? character(p, hero.id).name.split(' ')[0] : factionLabel(b.first)}</span>{hero && <span className="battle-health"><i style={{ width: `${Math.max(0, hero.health / capacity(p, hero).health * 100)}%` }} /><small>{hero.health} HP</small></span>}</div>
  <div key={cue?.key ?? 'ready'} className="battle-scene-center">
   <div className="battle-exchange" aria-hidden="true"><i className="battle-projectile" /><i className="battle-slash" /><i className="battle-shockwave" /><Icon name={over && (!cue || revealed) ? won ? 'trophy' : 'flag' : busy || kind === 'power' ? 'spark' : kind === 'hurt' || kind === 'heal' ? 'heart' : kind === 'bank' || kind === 'defend' ? 'shield' : 'swords'} size={25} /></div>
   <strong role="status">{heading}</strong><small>{detail}</small>
   <div className="battle-beats" aria-label={cue ? `Battle animation: ${phase}` : 'Ready for your decision'}>{['Prepare', 'Strike', 'Impact', 'Settle'].map((label, index) => <span key={label} className={index === phaseIndex ? 'active' : index < phaseIndex ? 'complete' : ''}><i />{label}</span>)}</div>
  </div>
  <div className={`battle-fighter enemy ${fighterClass('enemy')}`}><EnemyInfo state={state}><div className="battle-portrait-ring">{opponent ? <HeroPortrait id={opponent} small /> : boss ? <BossPortrait id={boss.id} /> : creature ? <CreatureGlyph type={creature.rule} name={creature.name} /> : <Icon name="skull" size={44} />}</div></EnemyInfo><span>{opponent ? character(p, opponent).name.split(' ')[0] : boss?.name ?? creature?.name ?? 'Encounter'}</span></div>
 </section>;
}
