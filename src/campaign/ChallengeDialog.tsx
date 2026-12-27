import { useEffect, useRef, useState } from 'react';
import { Heart, Zap } from 'lucide-react';
import type { FightEstimate } from '../ai/planner';
import { BASE_PACK as p } from '../data/base';
import { Icon } from '../components';
import { character, faction, listed } from '../rules/common';
import type { Command, Hero } from '../rules/model';
import type { GameView } from '../rules/view';
import ChallengeBriefing from './ChallengeBriefing';
import { BossPortrait, CreatureGlyph } from './design-system';
import { regionName } from './event-text';
import { landscapeFor } from './landscape';
import { challengeProfile, challengeTarget, ThreatLevel } from './feedback';
import type { Challenge } from './invitations';
import { HeroPortrait } from './parts';

type Advice = FightEstimate | string;
type Assess = (c: Challenge) => Promise<Advice | undefined>;
type Props = { state: GameView; hero: string; legal: Command[]; bots?: string[]; send: (c: Command) => void; assess?: Assess };
const first = (id: string) => character(p, id).name.split(' ')[0];
const same = (a: string[], b: string[]) => a.length === b.length && a.every(id => b.includes(id));

export function challengeName(state: GameView, c: Challenge) {
 const enemy = state.enemies.find(e => e.id === c.target), creature = p.creatures.find(a => a.id === enemy?.creature);
 return creature?.name ?? p.events.find(e => e.id === c.target)?.name ?? p.overlords.find(o => o.id === c.target)?.name ?? (c.target === 'pvp' ? 'Enemy party' : 'Kazzak clue');
}

function Vitals({ hero }: { hero: Hero }) {
 return <span className="challenge-vitals">
  <span aria-label={hero.health + ' health'}><Heart size={12} aria-hidden />{hero.health}</span>
  <span aria-label={hero.energy + ' energy'}><Zap size={12} aria-hidden />{hero.energy}</span>
 </span>;
}

/** Each target has a separate, revision-scoped cache. A late reply can only fill its own row. */
function Assessment({ command, assess, health }: { command: Challenge; assess: Assess; health: number }) {
 const key = [...command.allies].sort().join(',');
 const [cache, setCache] = useState<Record<string, Advice | null>>({});
 const requested = useRef(new Set<string>());
 const [attempt, retry] = useState(0);
 useEffect(() => {
  if (requested.current.has(key)) return;
  requested.current.add(key);
  const save = (value?: Advice) => setCache(current => ({ ...current, [key]: value || null }));
  void assess(command).then(save, () => save());
 }, [command, key, assess, attempt]);
 const advice = cache[key], solo = key && cache[''];
 if (advice === null) return <div className="challenge-unavailable" role="status">
  Estimate unavailable. <button type="button" className="quiet-button" onClick={() => {
   requested.current.delete(key);
   setCache(current => { const next = { ...current }; delete next[key]; return next; });
   retry(n => n + 1);
  }}>Retry estimate</button>
 </div>;
 if (!advice || typeof advice === 'string') return <p className="challenge-advice" role="status">
  <Icon name="compass" size={15} />{advice || 'Estimating the fight…'}
 </p>;
 return <div className="challenge-estimate" role="status" aria-label="Battle estimate" aria-atomic="true" data-risk={advice.risk}>
  <div><Icon name="compass" size={17}/><strong>{advice.risk} risk</strong><small>Advisor estimate</small></div>
  <div><b>{advice.rounds}</b> {advice.rounds === 1 ? 'round' : 'rounds'}</div>
  <div><b>{advice.wounds.toFixed(1)}</b> wounds</div>
  <div><b>{health}</b> party health</div>
  {solo && typeof solo === 'object' && <small>Solo estimate · {solo.risk} risk · {solo.rounds} {solo.rounds === 1 ? 'round' : 'rounds'} · {solo.wounds.toFixed(1)} wounds</small>}
 </div>;
}

function Opponent({ state, hero, options, bots = [], assess, send }: Omit<Props, 'legal'> & { options: Challenge[] }) {
 const [invited, setInvited] = useState<string[]>([]);
 const solo = options.find(c => !c.allies.length) ?? options[0], profile = challengeProfile(state, solo);
 const enemy = state.enemies.find(e => e.id === solo.target), creature = p.creatures.find(a => a.id === enemy?.creature);
 const leader = state.heroes.find(h => h.id === hero)!;
 const where = solo.region ?? leader.location;
 const present = state.heroes.filter(h => h.id !== hero && h.location === where && faction(p, h.id) === faction(p, hero));
 const able = new Set(options.flatMap(c => c.allies)), party = invited.filter(id => able.has(id));
 const all = options.find(c => c.allies.length === able.size);
 const command = options.find(c => same(c.allies, party));
 const toggle = (id: string) => setInvited(party.includes(id) ? party.filter(a => a !== id) : [...party, id]);
 const title = (profile && profile.count > 1 ? profile.count + ' × ' : '') + challengeName(state, solo);
 const health = leader.health + present.filter(a => party.includes(a.id)).reduce((n, h) => n + h.health, 0);
 const last = [leader, ...present.filter(a => party.includes(a.id))].filter(h => h.actions === 1);
 return <section className="challenge-card" aria-label={`Challenge ${title}`}>
  <header style={{ backgroundImage: `linear-gradient(90deg,#091519ed,#0b181cc2 50%,#11192024),url(${landscapeFor(where)})` }}>
   {creature ? <CreatureGlyph type={creature.rule} /> : profile ? <BossPortrait id={solo.target} /> : <Icon name="swords" size={30} />}
   <div><small>{regionName(where)}{solo.region && ' · Intercept'}</small><strong>{title}</strong>
    {profile && <span className="challenge-stats"><ThreatLevel value={profile.threat} compact />
     <span><Icon name="swords" size={14} />{profile.attack} attack</span>
     <span><Icon name="heart" size={14} />{profile.health} health</span>
    </span>}
   </div>
  </header>
  <ChallengeBriefing state={state} command={solo} />
  <div className="challenge-party-heading"><span>Party · {party.length + 1}</span>
   {able.size > 1 && all && <button type="button" onClick={() => setInvited(party.length === able.size ? [] : all.allies)}>
    {party.length === able.size ? 'Leave all out' : 'Invite all'}
   </button>}
  </div>
  <div className="challenge-party" role="group" aria-label={`Party against ${title}`}>
   <span className="challenge-member leader"><HeroPortrait id={hero} small /><span><b>{first(hero)}<Vitals hero={leader}/></b>
    <small>Leads · {leader.actions === 1 ? 'last action' : leader.actions + ' actions left'}</small>
   </span></span>
   {present.map(a => {
    const can = able.has(a.id), on = party.includes(a.id), note = !can ? 'no action left' : on ? 'joins · spends 1 action' : `can join · ${a.actions} ${a.actions === 1 ? 'action' : 'actions'} left`;
    return <button type="button" key={a.id} className={`challenge-member ${on ? 'invited' : ''}`} aria-pressed={on} disabled={!can} aria-label={`${on ? 'Leave out' : 'Invite'} ${first(a.id)}${can ? '' : ': no action left'}`} aria-description={`${a.health} health, ${a.energy} energy, ${note}`} onClick={() => toggle(a.id)}>
     <HeroPortrait id={a.id} small /><span><b>{first(a.id)}{bots.includes(a.id) && <i>AI</i>}<Vitals hero={a}/></b><small>{note}</small></span><Icon name={on ? 'check' : can ? 'plus' : 'x'} size={14} />
    </button>;
   })}
   {!present.length && <span className="challenge-alone">No ally stands in {regionName(where)}. Allies who travel here can be invited.</span>}
  </div>
  {assess && command && <Assessment command={command} assess={assess} health={health} />}
  <div className="challenge-confirm">
   <span>{party.length ? `${party.length + 1} heroes · 1 action each` : '1 action'}
    {last.length > 0 && (last.length === party.length + 1 && party.length ? ' · Last action for all' : ' · Last action for ' + listed(last.map(h => first(h.id))))}
   </span>
   <button type="button" className="gold-button" disabled={!command} onClick={() => command && send(command)}>{party.length ? `Challenge with ${listed(party.map(first))}` : 'Challenge alone'}<Icon name="arrow" size={15} /></button>
  </div>
 </section>;
}

/** One card per opponent, with every invitation resolved back to a legal command. */
export default function ChallengeDialog({ legal, ...props }: Props) {
 const groups = new Map<string, Challenge[]>();
 for (const c of legal) {
  if (c.type !== 'challenge' || c.hero !== props.hero) continue;
  const key = challengeTarget(props.state, c);
  if (!groups.has(key)) groups.set(key, []);
  groups.get(key)!.push(c);
 }
 if (!groups.size) return <div className="dialog-content"><p>Nothing here can be challenged now.</p></div>;
 return <div className="dialog-content challenge-dialog">
  <div className="challenge-list">{[...groups].map(([key, options]) => <Opponent key={`${props.state.revision}:${props.hero}:${key}`} {...props} options={options} />)}</div>
 </div>;
}
