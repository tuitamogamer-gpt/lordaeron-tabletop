import { describe, expect, it } from 'vitest';
import { decide } from '../src/ai/planner';
import { outcome, outcomeNext } from '../src/campaign/combat-report';
import { encounterBrief } from '../src/campaign/encounter-goals';
import type { Challenge } from '../src/campaign/invitations';
import { BASE_PACK as p, DEFAULT_SETUP } from '../src/data/base';
import { beginBattle } from '../src/rules/combat';
import { addWorld } from '../src/rules/events';
import { apply, createGame } from '../src/rules/game';
import type { Enemy, State } from '../src/rules/model';
import { view } from '../src/rules/view';

const fresh = () => createGame(p, DEFAULT_SETUP);
function challenge(state: State, enemy: Enemy): Challenge {
 state.heroes[0].location = enemy.region;
 return { type: 'challenge', hero: state.heroes[0].id, target: enemy.id, allies: [] };
}
function finish(s: State, killed: Enemy[]) {
 beginBattle(s, 'pve', [s.heroes[0].id], [], 'horde', killed[0].region);
 s.enemies = s.enemies.filter(e => !killed.includes(e));
 Object.assign(s.battle!, { stage: 'over', winner: 'horde', killed });
 return view(s);
}

describe('encounter briefing and result', () => {
 it('separates a mandatory blue fight from the actual quest without spending actions or rolling', () => {
  const s = fresh(), blue = s.enemies.find(e => e.region === 'balnir' && e.color === 'blue')!;
  const c = challenge(s, blue), state = view(s), before = structuredClone(state);
  const info = encounterBrief(p, state, c);
  expect(info.kind).toBe('independent');
  expect(info.goals[0].detail).toContain('Ghoul for Terror in the Fields');
  expect(info.rule).toContain('lose 1 energy');
  expect(decide(p, state, [c])?.estimate).toMatchObject({ risk: 'high', rounds: 2 });
  expect(state).toEqual(before);
  const end = finish(s, [blue]);
  expect(outcome(p, end)!.lines).toContain(info.goals[0].detail);
  expect(outcomeNext(p, end)).not.toContain('quest reward');
 });

 it('names remaining blue groups before any other targets', () => {
  const s = fresh(), blue = s.enemies.find(e => e.region === 'balnir' && e.color === 'blue')!;
  s.enemies.push({ ...blue, id: 'blue-2', creature: 'spider' });
  const c = challenge(s, blue);
  const info = encounterBrief(p, view(s), c);
  expect(info.goals[0].detail).toMatch(/Blue creatures still here · .*Spider/i);
  expect(info.goals[0].detail).not.toContain('Ghoul');
 });

 it('lists the next region for a partial objective and one choice for a multi-card draw', () => {
  const s = fresh(), enemy = s.enemies.find(e => e.region === 'nightmare' && e.quest)!;
  const c = challenge(s, enemy);
  expect(encounterBrief(p, view(s), c).goals[0].detail).toContain('Pick 1 of 2 triangle items');
  s.enemies.push({ ...enemy, id: 'extra', region: 'balnir' });
  const goal = encounterBrief(p, view(s), c).goals[0];
  expect(goal.detail).toContain('Still needed · Crusader in Balnir Farmstead');
  expect(goal.detail).not.toContain('XP');
  expect(outcome(p, finish(s, [enemy]))!.lines.at(-1)).toContain(goal.detail);
 });

 it('shows the same reduced Subterfuge prize in the briefing, outcome and actual grant', () => {
  const s = fresh();
  addWorld(s, 'event-12');
  const enemy = s.enemies.find(e => e.faction === 'alliance' && e.quest)!;
  const quest = p.quests.find(q => q.id === enemy.quest)!;
  s.enemies = s.enemies.filter(e => e.quest !== quest.id || e === enemy);
  const c = challenge(s, enemy), xp = quest.reward.xp - 1;
  const goal = encounterBrief(p, view(s), c).goals[0];
  expect(goal.detail).toContain('Subterfuge');
  expect(goal.detail).toContain(xp + ' XP');
  const won = finish(s, [enemy]);
  expect(outcome(p, won)!.lines.at(-1)).toContain(xp + ' XP');
  const after = apply(p, s, { type: 'closeBattle' });
  expect(after.reward?.resolution?.script[0]).toMatchObject({ op: 'experience', amount: xp });
  expect(after.reward?.replacementFaction).toBe('alliance');
 });

 it('uses the event name for a relic and includes gold accumulated on the boss', () => {
  const s = fresh();
  addWorld(s, 'event-8');
  s.world!.find(e => e.id === 'event-8')!.gold = 3;
  s.heroes[0].location = 'noxious';
  const c: Challenge = { type: 'challenge', hero: s.heroes[0].id, allies: [], target: 'event-8' };
  expect(encounterBrief(p, view(s), c).goals[0].detail).toBe('11 gold · 2 XP · Light of Ages');
 });

 it('does not infer an unexamined clue from the secret token value', () => {
  const s = createGame(p, { ...DEFAULT_SETUP, overlord: 'kazzak' });
  for (const token of s.kazzak!) {
   s.heroes[0].location = token.region;
   const c: Challenge = { type: 'challenge', hero: s.heroes[0].id, allies: [], target: 'kazzak' };
   expect(encounterBrief(p, view(s), c).goals[0].title).toBe('Unconfirmed location');
  }
 });
});
