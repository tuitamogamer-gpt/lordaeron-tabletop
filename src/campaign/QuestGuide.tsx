import { useState } from 'react';
import { Icon } from '../components';
import { BASE_PACK as p } from '../data/base';
import { character } from '../rules/common';
import type { Command, Hero } from '../rules/model';
import { canLeaveBlue } from '../rules/movement';
import type { GameView } from '../rules/view';
import { regionName } from './event-text';
import { encounterProfile } from './feedback';
import { creatureStacks } from './MapTokens';
import { questMarkers, type QuestMarker } from './map-state';
import { questRoute, type QuestRoute } from './quest-route';

type Pin = { id: string; region?: string };
type Pins = Record<string, Pin>;
const key = 'lordaeron-quest-pins-v1:';

// A bookmark belongs to this tab, not to a saved game or another player's seat.
// Never restore a route. Even a single new creature can change the next stop.
function readPins(scope?: string): Pins {
 if (scope) {
  try {
   const stored = JSON.parse(sessionStorage.getItem(key + scope) ?? 'null');
   if (stored && typeof stored === 'object') {
    return Object.fromEntries(Object.entries(stored as Pins)
     .filter(([, pin]) => typeof pin?.id === 'string' && (pin.region === undefined || typeof pin.region === 'string')));
   }
  } catch { /* The table is still usable without storage. */ }
 }
 return {};
}

export function useQuestPins(state: GameView, hero: string, scope?: string) {
 const [pins, setPins] = useState(() => readPins(scope));
 const pin = pins[hero];
 const selectedQuest = pin && state.quests.includes(pin.id) ? pin.id : undefined;
 const active = selectedQuest ? questMarkers(p, state).filter(m => m.quest.id === selectedQuest) : [];
 const goal = active.find(m => m.region === pin.region) ?? active[0];

 function track(id?: string, region?: string) {
  const next = { ...pins };
  if (id) next[hero] = { id, region };
  else delete next[hero];
  setPins(next);
  if (scope) {
   try {
    if (Object.keys(next).length) sessionStorage.setItem(key + scope, JSON.stringify(next));
    else sessionStorage.removeItem(key + scope);
   }
   catch { /* Session storage is optional. */ }
  }
 }
 return { selectedQuest, goal, track };
}

export type QuestGuide = {
 goal: QuestMarker;
 route?: QuestRoute;
 note?: string;
 plan?: () => void;
 challenge?: () => void;
 clear: () => void;
};

export function guideToQuest(state: GameView, hero: Hero, legal: Command[], goal: QuestMarker,
 plan: (stop: string) => void, challenge: () => void, clear: () => void): QuestGuide {
 const base = { goal, clear };
 if (state.faction !== character(p, hero.id).faction) return { ...base, note: 'Waiting for your faction' };
 if (!hero.actions) return { ...base, note: 'No actions left' };
 const leaveBlue = canLeaveBlue(p, hero);
 const forced = (region: string) => !leaveBlue && state.enemies.some(e => e.color === 'blue' && e.region === region);
 const here = hero.location === goal.region;
 if (here || forced(hero.location)) {
  const canFight = legal.some(c => c.type === 'challenge' && c.hero === hero.id);
  return { ...base, challenge: canFight ? challenge : undefined,
   note: forced(hero.location) ? 'Blue creatures · Challenge first' : 'At the objective' };
 }
 const route = questRoute(state, hero, legal, goal.region);
 if (!route) return { ...base, note: legal.some(c => c.type === 'travel' && c.hero === hero.id && c.path.length)
  ? 'No clear route past blue creatures' : 'Travel unavailable' };
 return { ...base, route, plan: () => plan(route.first.path.at(-1)!),
  note: forced(goal.region) ? 'Blue creatures at goal' : undefined };
}

/** Show the quest creatures separately from the blue groups sharing their region. */
export function QuestOpposition({ state, goal }: { state: GameView; goal: QuestMarker }) {
 const enemies = state.enemies.filter(e => e.region === goal.region && (e.color === 'blue' || e.quest === goal.quest.id));
 const stacks = creatureStacks(enemies).sort((a,b) => Number(a.color === 'blue') - Number(b.color === 'blue'));
 return <div className="quest-opposition">
  {stacks.map(({ creature, color, count }) => {
   const name = p.creatures.find(c => c.id === creature)!.name;
   const enemy = enemies.find(e => e.creature === creature && e.color === color)!;
   const stats = encounterProfile(state, enemy.id)!;
   const threat = `Threat ${stats.threat}+ · ${stats.attack} attack · ${stats.health} health${count > 1 ? ' each' : ''}`;
   return <div key={creature + color} title={threat}>
    <img width="23" height="23" alt={color} src={`/assets/tokens/plastic/${creature}-${color}.webp`}/>
    <span>{count} × {name}{color === 'blue' && <em> · Blue</em>}</span>
    <b aria-label={threat}><Icon name="shield" size={12}/>{stats.threat}+</b>
   </div>;
  })}
 </div>;
}

/** The numbered stops are action endpoints, not the individual regions crossed. */
export function QuestRouteBar({ guide }: { guide: QuestGuide }) {
 const { goal, route, plan, challenge, clear, note } = guide;
 const stops = route ? [route.first.path, ...route.later] : [];
 const count = stops.length;
 const cost = count === 1 ? '1 travel action' : count ? `Est. ${count} travel actions` : '';
 return <section className="quest-itinerary" aria-label="Tracked quest" data-goal={goal.region}
  data-stops={stops.map(path => path.at(-1)).join(' ')}>
  <span className={`quest-reference ${goal.quest.faction}`}>{goal.label}</span>
  <div className="itinerary-goal" aria-live="polite">
   <strong>{goal.quest.name}</strong>
   <span>{!count && regionName(goal.region)}{cost}{note && <> · <em>{note}</em></>}</span>
  </div>
  {count > 0 && <ol aria-label="Travel stops">{stops.map((path, i) =>
   <li key={i} title={path.map(regionName).join(' → ')}>
    <b>{i + 1}</b>{regionName(path.at(-1)!)}
   </li>)}</ol>}
  {(plan || challenge) && <button className="itinerary-plan" onClick={plan ?? challenge}>
   <Icon name={plan ? 'walk' : 'swords'} size={16}/>{plan ? 'Plan travel' : 'Challenge'}
  </button>}
  <button className="itinerary-clear" title="Stop tracking" aria-label={`Stop tracking ${goal.quest.name}`} onClick={clear}><Icon name="x" size={16}/></button>
 </section>;
}
