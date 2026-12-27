import { character, faction, listed } from '../rules/common';
import { challengeGroup, completedQuests, questPrize } from '../rules/encounters';
import type { ContentPack, Enemy, Faction, Reward } from '../rules/model';
import { stronger } from '../rules/rewards';
import type { GameView } from '../rules/view';
import { activeEvent, plagued } from '../rules/world';
import { creatureRules } from './card-labels';
import { bossRuleText, regionName } from './event-text';
import type { Challenge } from './invitations';

type Goal = { title: string; detail: string };
type Brief = { kind: 'independent' | 'quest' | 'boss' | 'clue' | 'pvp'; goals: Goal[]; rule?: string };

/** A draw of two cards yields one item. State the choice explicitly before the fight. */
export function prizeText(p: ContentPack, reward: Reward) {
 const special = reward.special?.map(id => p.cards.find(c => c.id === id)?.name ?? id) ?? [];
 return [reward.gold + ' gold', reward.xp + ' XP',
  ...reward.items.map(i => i.draw === 1 ? '1 ' + i.deck + ' item' : 'Pick 1 of ' + i.draw + ' ' + i.deck + ' items'),
  ...(special.length ? [special.join(' or ')] : [])].join(' · ');
}

const foeNames = (p: ContentPack, enemies: Enemy[]) => listed([...new Set(enemies.map(e => e.creature))].map(id => {
 const count = enemies.filter(e => e.creature === id).length;
 return (count > 1 ? count + ' × ' : '') + (p.creatures.find(c => c.id === id)?.name ?? id);
}));

/** What is left at this location after clearing an independent group, including other independent groups. */
export function afterBlue(p: ContentPack, state: GameView, at: string, side: Faction, remaining = state.enemies) {
 const here = remaining.filter(e => e.region === at);
 const blue = here.filter(e => e.color === 'blue');
 if (blue.length) return 'Blue creatures still here · ' + foeNames(p, blue);
 const targets = here.filter(e => e.quest && (e.faction === side || activeEvent(p, state, 'subterfuge')));
 if (!targets.length) return 'No blue creatures left in ' + regionName(at);
 const names = [...new Set(targets.map(e => p.quests.find(q => q.id === e.quest)?.name ?? e.quest!))];
 return 'Separate challenge · ' + foeNames(p, targets) + ' for ' + listed(names);
}

export function remainingObjective(p: ContentPack, enemies: Enemy[]) {
 const regions = [...new Set(enemies.map(e => e.region))];
 return regions.map(at => foeNames(p, enemies.filter(e => e.region === at)) + ' in ' + regionName(at)).join(' · ');
}

/** No private decks, rolls or hidden token positions are involved in a preview. */
export function encounterBrief(p: ContentPack, state: GameView, command: Challenge): Brief {
 const side = faction(p, command.hero);
 const at = command.region ?? state.heroes.find(h => h.id === command.hero)!.location;
 const enemy = state.enemies.find(e => e.id === command.target);
 if (enemy) {
  const group = challengeGroup(state.enemies, enemy);
  const remaining = state.enemies.filter(e => !group.includes(e));
  const creature = p.creatures.find(c => c.id === enemy.creature)!;
  const rule = creature.rule === 'none' ? undefined : creatureRules[creature.rule];
  if (enemy.color === 'blue') {
   const goals = [{ title: 'Blue creature · independent', detail: afterBlue(p, state, at, side, remaining) }];
   const bonuses = (['ears', 'winds', 'cleanse'] as const).flatMap(script => {
    const event = activeEvent(p, state, script);
    return event && (script !== 'winds' || plagued(p, at)) ? [p.events.find(e => e.id === event.id)!.name] : [];
   });
   if (bonuses.length) goals.push({ title: 'Active events', detail: listed(bonuses) });
   return { kind: 'independent', goals, rule };
  }
  const complete = completedQuests(p, { ...state, enemies: remaining }, side);
  const goals = p.quests.filter(q => state.quests.includes(q.id) && group.some(e => e.quest === q.id)).map(q => {
   const left = remaining.filter(e => e.quest === q.id);
   if (left.length) return { title: q.name, detail: 'Still needed · ' + remainingObjective(p, left) };
   if (!complete.includes(q)) return { title: q.name, detail: 'Subterfuge only awards one opposing quest.' };
   return { title: q.name, detail: (side === q.faction ? 'Quest reward' : 'Subterfuge · reduced reward') + ' · ' + prizeText(p, questPrize(q, side)) };
  });
  return { kind: 'quest', goals, rule };
 }
 if (command.target === 'pvp') {
  const goals = state.heroes.filter(h => h.location === at && faction(p, h.id) !== side)
   .map(h => ({ title: character(p, h.id).name, detail: `Level ${h.level} · ${h.health} health · ${h.energy} energy` }));
  return { kind: 'pvp', goals };
 }
 const card = p.events.find(e => e.id === command.target);
 if (card?.boss) {
  const event = card.boss;
  const world = state.world?.find(e => e.id === command.target);
  const reward = stronger(p, state).includes(side) ? event.strong : event.weak;
  const prize = prizeText(p, { ...reward, gold: reward.gold + (world?.gold ?? 0) });
  const extra = (world?.items ?? []).map(id => p.cards.find(c => c.id === id)?.name ?? id);
  if (event.relic) extra.push(card.name);
  return { kind: 'boss', goals: [{ title: 'Event reward', detail: [prize, ...extra].join(' · ') }], rule: bossRuleText(event.combat) };
 }
 const clue = state.kazzak?.find(t => t.region === at);
 if (clue && clue.real !== true) {
  return { kind: 'clue', goals: [{ title: clue.real === false ? 'False clue' : 'Unconfirmed location',
   detail: 'A false clue still costs each participant an action. Only the real Overlord starts a battle.' }] };
 }
 const boss = p.overlords.find(o => o.id === command.target);
 return { kind: 'boss', goals: [{ title: 'Overlord', detail: 'Defeat the Overlord to win the campaign.' }], rule: boss && bossRuleText(boss.combat) };
}
