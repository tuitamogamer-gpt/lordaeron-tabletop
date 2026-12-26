import { BASE_PACK } from '../data/base';
import { card, contentFor } from '../rules/common';
import { equipped } from '../rules/inventory';
import type { Command, Hero } from '../rules/model';
import { canLeaveBlue, steps } from '../rules/movement';
import type { GameView } from '../rules/view';

type Travel = Extract<Command, { type: 'travel' }>;
export type QuestRoute = { first: Travel; later: string[][] };
type Candidate = QuestRoute & { at: string; distance: number };

/** Search one Travel action at a time. Only the first leg is a command. For
 * later legs assume ordinary two-step Travel on the board as it stands now. */
export function questRoute(state: GameView, hero: Hero, legal: Command[], goal: string): QuestRoute | undefined {
 if (goal === hero.location) return;
 const moves = legal.filter((c): c is Travel => c.type === 'travel' && c.hero === hero.id && c.path.length > 0);
 if (!moves.length) return;
 const p = contentFor(BASE_PACK, state);
 const blue = new Set(state.enemies.filter(e => e.color === 'blue').map(e => e.region));
 const leave = canLeaveBlue(p, hero);
 const pass = equipped(p, hero).some(id => card(p, id).travelThroughBlue);
 const edges = new Map<string, string[]>();
 function adjacent(at: string) {
  if (!edges.has(at)) edges.set(at, steps(p, hero, at));
  return edges.get(at)!;
 }

 const seen = new Set([hero.location]);
 let frontier: Candidate[] = moves.map(first => ({ first, later: [], at: first.path.at(-1)!, distance: first.path.length }));
 while (frontier.length) {
  // For equal action counts, save powers, minimize steps, then go farther now.
  frontier.sort((a, b) => Number(!!a.first.power) - Number(!!b.first.power)
   || a.distance - b.distance || b.first.path.length - a.first.path.length
   || (a.later.at(-1)?.length ?? 0) - (b.later.at(-1)?.length ?? 0));
  const next: Candidate[] = [];
  for (const { first, later, at, distance } of frontier) {
   if (seen.has(at)) continue;
   if (at === goal) return { first, later };
   seen.add(at);
   if (blue.has(at) && !leave) continue;
   function extend(path: string[]) {
    const end = path.at(-1)!;
    if (!seen.has(end)) next.push({ first, later: [...later, path], at: end, distance: distance + path.length });
   }
   for (const via of adjacent(at)) {
    extend([via]);
    // Passing through a blue region need not grant permission to leave
    // it when a new action starts there (Feathered Breastplate).
    if (!blue.has(via) || pass) for (const end of adjacent(via)) extend([via, end]);
   }
  }
  frontier = next;
 }
}
