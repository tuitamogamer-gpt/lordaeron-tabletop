import { publicState } from '../ai/public-state';
import { createStrategy, riskOf } from '../ai/strategy';
import { BASE_PACK as p } from '../data/base';
import { character, faction } from '../rules/common';
import { apply } from '../rules/game';
import type { Command } from '../rules/model';
import type { GameView } from '../rules/view';

type Travel = Extract<Command, { type: 'travel' }>;
type Risk = ReturnType<typeof riskOf>;
type Fight = { id: string; name: string; solo: Risk; party?: Risk; wounds: number };
export type TravelOutlook = { actions: number; allies: string[]; fights: Fight[] };

/** Apply just the proposed move to a public copy. This accounts for powers consumed on the way,
 * movement costs and energy gained on arrival. Never run a challenge or a reward draw. */
export function travelOutlook(state: GameView, move: Travel): TravelOutlook | undefined {
 if (!move.path.length) return;
 const at = move.path.at(-1)!;
 const hero = state.heroes.find(h => h.id === move.hero);
 if (!hero || !hero.actions) return;
 if (hero.actions === 1) return { actions: 0, allies: [], fights: [] };
 if (!state.enemies.some(e => e.region === at) && state.overlord.region !== at && !state.kazzak?.some(t => t.region === at) &&
  !state.world?.some(w => p.events.find(e => e.id === w.id)?.boss?.region === at)) return;
 // A stale route must not take the travel controls down with the preview.
 let after;
 try { after = apply(p, publicState(state), move); }
 catch { return; }
 const arriving = after.heroes.find(h => h.id === move.hero)!;
 const side = faction(p, arriving.id);
 const allies = after.heroes.filter(h => h.id !== arriving.id && h.location === at && faction(p,h.id) === side && h.actions > 0);
 const strategy = createStrategy(p, { ...state, heroes: after.heroes, travelPowers: after.travelPowers, travels: after.travels }, 1);
 const blue = state.enemies.some(e => e.region === at && e.color === 'blue');
 const fights = strategy.targets(side).filter(o => o.region === at && !o.clue &&
  (blue ? o.enemies[0]?.color === 'blue' : o.enemies.length || o.boss)).map<Fight>(o => {
   const solo = strategy.forecast(o, [arriving]);
   const party = allies.length ? riskOf(strategy.forecast(o, [arriving, ...allies]).win) : undefined;
   const type = p.creatures.find(c => c.id === o.enemies[0]?.creature);
   const name = (o.enemies.length > 1 ? o.enemies.length + ' × ' : '') + (type?.name ?? o.label);
   return { id: o.id, name, solo: riskOf(solo.win), wounds: solo.wounds, party };
  });
 if (!fights.length) return;
 return { actions: arriving.actions, allies: allies.map(h => character(p,h.id).name.split(' ')[0]), fights };
}

export function travelRiskLabel(outlook: TravelOutlook) {
 if (!outlook.actions) return 'Last action';
 if (outlook.fights.length > 1) return outlook.fights.length + ' possible fights';
 const { solo, party } = outlook.fights[0];
 return solo[0].toUpperCase() + solo.slice(1) + ' solo risk' + (party ? ' · ' + party + ' with allies' : '');
}
