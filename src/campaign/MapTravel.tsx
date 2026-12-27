import { useEffect, useState } from 'react';
import { Icon } from '../components';
import { BASE_PACK as p } from '../data/base';
import { card, character, listed } from '../rules/common';
import type { Command, Hero, Region } from '../rules/model';
import { canLeaveBlue } from '../rules/movement';
import type { GameView } from '../rules/view';
import { activeEvent, plagued } from '../rules/world';
import { creatureStacks } from './MapTokens';
import type { QuestMarker } from './map-state';
import { travelRiskLabel, type TravelOutlook } from './travel-outlook';

type Travel = Extract<Command, { type: 'travel' }>;
export type TravelPlan = {
 open: boolean;
 target: string;
 choose: (region?: string) => void;
 cancel: () => void;
};

/** Both maps quote the cost of the command being previewed, including a powered route. */
export function travelEnergy(state: GameView, hero: Hero, move: Travel) {
 const teleport = move.power && card(p, move.power).actionPower === 'teleport';
 return (teleport ? move.path.length : 0) + (activeEvent(p, state, 'winds') && plagued(p, hero.location) ? 1 : 0);
}

/** The same destinations back the desktop picker and the fullscreen region finder.
 * The flags come from active quest markers, never from unrevealed cards. */
export function travelDestinations(state: GameView, hero: Hero, regions: Record<string, Region>, reachable: Map<string, number>, markers: QuestMarker[]) {
 const faction = character(p, hero.id).faction;
 const objectives = markers.filter(m => m.quest.faction === faction && reachable.has(m.region));
 const forced = new Set(canLeaveBlue(p, hero) ? [] : state.enemies.filter(e => e.color === 'blue').map(e => e.region));
 const ordered = Object.keys(regions).sort((a, b) => regions[a].name.localeCompare(regions[b].name));
 return ordered.map(id => ({
  id, name: regions[id].name, steps: reachable.get(id), here: hero.location === id,
  objectives: objectives.filter(m => m.region === id), forced: forced.has(id),
 }));
}
type Destinations = ReturnType<typeof travelDestinations>;

export function RegionOptions({ places, all = false }: { places: Destinations; all?: boolean }) {
 const group = (label: string, list: Destinations) => list.length ? <optgroup label={label}>
  {list.map(({ id, name, steps, objectives, forced, here }) =>
   <option key={id} value={id}>{name}{here && ' · You are here'}{steps && ` · ${steps} ${steps === 1 ? 'step' : 'steps'}`}
    {objectives.map(m => ` · ${m.label}`)}{steps && forced && ' · Challenge next'}</option>)}
 </optgroup> : null;
 return <>
  {group('Quests in range', places.filter(d => d.objectives.length))}
  {group('In range', places.filter(d => d.steps && !d.objectives.length))}
  {all && group('Other regions', places.filter(d => !d.steps))}
 </>;
}

/** Replaces the printed key only while choosing a destination. A shortcut selects, never travels. */
export function QuestDestinations({ places, plan }: { places: Destinations; plan: TravelPlan }) {
 const targets = places.filter(d => d.objectives.length);
 if (!targets.length) return null;
 return <div className="quest-destinations" role="group" aria-label="Quests in range">
  <span><Icon name="flag" size={13}/>Quests in range</span>
  {targets.map(({ id, name, objectives, forced }) => {
   const title = objectives.map(m => m.quest.name).join(', ');
   const reference = objectives.map(m => m.label).join(' · ');
   return <button key={id} aria-pressed={plan.target === id} onClick={() => plan.choose(id)}
     title={`${title} · ${name}${forced ? ' · Challenge next' : ''}`}
     aria-label={`${reference} · ${title} in ${name}${forced ? ' · Challenge next' : ''}`}>
    <b>{reference}</b><span>{name}</span>{forced && <Icon name="swords" size={13}/>}
   </button>;
  })}
 </div>;
}

/** The small board keeps the zoomable dialog. On a wide board a draft belongs only to the current hero and command. */
export function useTableTravel(enabled: boolean, hero: string, revision: number): TravelPlan | undefined {
 const [media] = useState(() => typeof window === 'undefined' ? undefined : window.matchMedia?.('(min-width: 1000px)'));
 const [wide, setWide] = useState(!!media?.matches);
 const [draft, setDraft] = useState<{ hero: string; revision: number; target: string }>();
 useEffect(() => {
  if (!media) return;
  const update = () => setWide(media.matches);
  media.addEventListener?.('change', update);
  return () => media.removeEventListener?.('change', update);
 }, [media]);
 const active = enabled && wide && draft?.hero === hero && draft.revision === revision;
 useEffect(() => {
  if (!active) { setDraft(undefined); return; }
  const escape = (e: KeyboardEvent) => {
   if (e.key === 'Escape' && !e.defaultPrevented && !document.querySelector('dialog[open]')) {
    e.preventDefault();
    setDraft(undefined);
    document.querySelector<HTMLButtonElement>('[data-action="travel"]')?.focus({ preventScroll: true });
   }
  };
  window.addEventListener('keydown', escape);
  return () => window.removeEventListener('keydown', escape);
 }, [active]);
 if (!enabled || !wide) return;
 return {
  open: active,
  target: active ? draft.target : '',
  choose: (target = '') => setDraft({ hero, revision, target }),
  cancel: () => setDraft(undefined),
 };
}

export function ArrivalReport({ outlook }: { outlook: TravelOutlook }) {
 return <div className="arrival-report">
  <strong>After travel · {outlook.actions || 'No'} {outlook.actions === 1 ? 'action' : 'actions'} left</strong>
  {outlook.fights.map(f => <div key={f.id} data-risk={f.solo}>
   <b>{f.name} · {f.solo} solo risk</b>
   <span>Estimated wounds alone · {f.wounds.toFixed(1)}</span>
   {f.party && <span>With {listed(outlook.allies)} · {f.party} risk</span>}
  </div>)}
  {!outlook.actions && <span>This hero will need another turn to start a challenge.</span>}
 </div>;
}

/** Select a legal destination or a different power without ever constructing a command from the UI. */
export function TravelPicker({ plan, state, hero, regions, places, routes, move, chooseRoute, inspect, confirm, outlook }: {
 plan: TravelPlan; state: GameView; hero: Hero; regions: Record<string, Region>; places: Destinations;
 outlook?: TravelOutlook;
 routes: Travel[]; move?: Travel; chooseRoute: (index: number) => void; inspect: () => void; confirm: (move: Travel) => void;
}) {
 const name = character(p, hero.id).name.split(' ')[0];
 const stops = [hero.location, ...(move?.path ?? [])];
 const byAir = stops.some((id, i) => i > 0 && !regions[stops[i - 1]].neighbors.includes(id));
 const route = stops.map(id => regions[id].name).join(' → ');
 const power = move?.power ? card(p, move.power) : undefined;
 const energy = move ? travelEnergy(state, hero, move) : 0;
 const stacks = creatureStacks(state.enemies.filter(e => e.region === plan.target));
 const forced = stacks.some(s => s.color === 'blue') && !canLeaveBlue(p, hero);
 const threats = stacks.map(s => `${s.count} × ${p.creatures.find(c => c.id === s.creature)!.name} · ${s.color}`);
 if (state.overlord.region === plan.target) threats.push(p.overlords.find(o => o.id === state.overlord.id)!.name);
 for (const active of state.world ?? []) {
  if (active.cleared) continue;
  const event = p.events.find(e => e.id === active.id);
  if (event?.boss?.region === plan.target || (event?.script === 'plague' && active.tokens.includes(plan.target))) threats.push(event.name);
 }
 const via = stops.slice(1, -1).map(id => regions[id].name).join(' → ');
 return <header className="travel-picker" role="group" aria-label="Plan travel">
  <button className="quiet-button travel-cancel" title="Cancel travel (Esc)" aria-label="Cancel travel" onClick={plan.cancel}>
   <Icon name="x" size={16}/><span>Cancel</span>
  </button>
  <label className="travel-place">
   <select aria-label="Travel destination" autoFocus={!move} value={plan.target} onChange={e => plan.choose(e.target.value)}>
    <option value="">Choose a destination</option>
    <RegionOptions places={places}/>
   </select>
   <small title={route}>{name} · {power && routes.length === 1 && `${power.name} · `}{byAir ? 'Flight from' : 'From'} {regions[hero.location].name}{via && ` via ${via}`}</small>
  </label>
  {routes.length > 1 && <select className="travel-options" aria-label="Travel route" value={move ? routes.indexOf(move) : 0} onChange={e => chooseRoute(Number(e.target.value))}>
   {routes.map((r, i) => <option key={i} value={i}>{r.power ? card(p, r.power).name : 'Travel'} · {r.path.map(id => regions[id].name).join(' → ')}</option>)}
  </select>}
  <output className={`travel-arrival ${forced ? 'forced' : ''}`} aria-live="polite"
   title={[...threats, ...(outlook ? [travelRiskLabel(outlook)] : [])].join(' · ')}>
   <Icon name={forced ? 'swords' : threats.length ? 'shield' : move ? 'pin' : 'compass'} size={18}/>
   <span>{!move ? 'Pick a highlighted region' : threats.length ? threats.join(' · ') : 'No creatures'}
    {(forced || outlook) && <strong>{forced && 'Challenge next'}{forced && outlook && ' · '}
     {outlook && <em className="arrival-risk" data-risk={outlook.fights.length === 1 ? outlook.fights[0].solo : undefined}>{travelRiskLabel(outlook)}</em>}
    </strong>}
   </span>
  </output>
  <button className="icon-button" title="Region details in fullscreen (F)" aria-label="Open fullscreen map" onClick={inspect}><Icon name="expand" size={16}/></button>
  <button className="gold-button travel-confirm" disabled={!move} onClick={() => move && confirm(move)}>
   <Icon name={byAir ? 'wind' : 'walk'} size={17}/><span>Travel here<small>1 action{energy > 0 && ` · ${energy} energy`}</small></span>
  </button>
 </header>;
}
