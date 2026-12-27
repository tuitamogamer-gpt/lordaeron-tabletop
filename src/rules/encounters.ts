import type { ContentPack, Enemy, Faction, Quest, State } from './model.js';
import { activeEvent } from './world.js';

/** Independent figures fight separately. All quest colours of the same kind and side fight together. */
export function challengeGroup(enemies: Enemy[], target: Enemy) {
 return enemies.filter(e => e.region === target.region && e.creature === target.creature
  && (e.color === 'blue') === (target.color === 'blue') && e.faction === target.faction);
}

/** Public information, in the same order as the reward queue. Subterfuge expires after one stolen quest. */
export function completedQuests(p: ContentPack, s: Pick<State, 'quests' | 'enemies' | 'world'>, side: Faction) {
 let canSteal = !!activeEvent(p, s, 'subterfuge');
 return p.quests.filter(q => {
  if (!s.quests.includes(q.id) || s.enemies.some(e => e.quest === q.id)) return false;
  if (q.faction === side) return true;
  if (!canSteal) return false;
  canSteal = false;
  return true;
 });
}

/** The pool before survivor shares, level adjustments and XP caps. */
export function questPrize(q: Quest, side: Faction) {
 return q.faction === side ? q.reward : { ...q.reward, xp: Math.max(0, q.reward.xp - 1) };
}
