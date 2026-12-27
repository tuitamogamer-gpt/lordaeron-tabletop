import { describe, expect, it } from 'vitest';
import { decide } from '../src/ai/planner';
import { travelOutlook, travelRiskLabel } from '../src/campaign/travel-outlook';
import { BASE_PACK as p, DEFAULT_SETUP } from '../src/data/base';
import { apply, createGame } from '../src/rules/game';
import { legalActions } from '../src/rules/legal';
import type { Command, State } from '../src/rules/model';
import { view } from '../src/rules/view';

const fresh = () => createGame(p, DEFAULT_SETUP);
type Travel = Extract<Command, { type: 'travel' }>;
function travel(s: State, to = 'balnir', hero = s.heroes[0].id, power?: string) {
 return legalActions(p, s).find((c): c is Travel => c.type === 'travel' && c.hero === hero && c.power === power && c.path.at(-1) === to)!;
}

describe('the arrival preview', () => {
 it('predicts the first legal fight from public information, without altering the campaign', () => {
  const s = fresh(), move = travel(s), before = structuredClone(s), visible = view(s), copy = structuredClone(visible);
  const forecast = travelOutlook(visible, move)!;
  expect(forecast.actions).toBe(1);
  expect(forecast.fights.map(f => f.name)).toEqual(['Gnoll']);
  expect(travelRiskLabel(forecast)).toBe('High solo risk');
  expect(visible).toEqual(copy);
  expect(s).toEqual(before);
  const after = apply(p, s, move);
  const challenge = legalActions(p, after).find(c => c.type === 'challenge' && c.hero === move.hero)!;
  const estimate = decide(p, view(after), [challenge])!.estimate!;
  expect(forecast.fights[0]).toMatchObject({ solo: estimate.risk, wounds: estimate.wounds });
 });

 it('counts only available allies at the destination and uses the chosen powered route', () => {
  const s = fresh(), [warrior, mage, other, opponent] = s.heroes;
  warrior.location = other.location = opponent.location = 'balnir';
  other.actions = 0;
  opponent.actions = 1;
  const power = 'mage-teleport';
  mage.level = 3;
  mage.learned.push(power);
  mage.slots[1].card = power;
  const move = travel(s, 'balnir', mage.id, power);
  const forecast = travelOutlook(view(s), move)!;
  expect(forecast.allies).toEqual(['Grumbaz']);
  const after = apply(p, s, move);
  const choices = legalActions(p, after).filter(c => c.type === 'challenge' && c.hero === move.hero);
  expect(choices).toHaveLength(2);
  for (const c of choices) {
   if (c.type !== 'challenge') throw new Error('Expected a challenge');
   const estimate = decide(p, view(after), [c])!.estimate!;
   expect(forecast.fights[0][c.allies.length ? 'party' : 'solo']).toBe(estimate.risk);
   if (!c.allies.length) expect(forecast.fights[0].wounds).toBe(estimate.wounds);
  }
 });

 it('shows the last action without promising a challenge, and skips invalid routes', () => {
  const s = fresh(), move = travel(s);
  expect(travelOutlook(view(s), { ...move, path: ['balnir'] })).toBeUndefined();
  expect(travelOutlook(view(s), { ...move, path: [] })).toBeUndefined();
  s.heroes[0].actions = 1;
  const forecast = travelOutlook(view(s), move)!;
  expect(forecast).toEqual({ actions: 0, fights: [], allies: [] });
  expect(travelRiskLabel(forecast)).toBe('Last action');
 });

 it('gives no clue to a hidden Overlord and respects faction knowledge after a peek', () => {
  const s = createGame(p, { ...DEFAULT_SETUP, overlord: 'kazzak' });
  const move = travel(s);
  s.enemies = s.enemies.filter(e => e.region !== 'balnir');
  const token = s.kazzak!.find(t => t.real)!;
  token.region = 'balnir';
  token.known = ['alliance'];
  expect(travelOutlook(view(s, [move.hero]), move)).toBeUndefined();
  token.known.push('horde');
  expect(travelOutlook(view(s, [move.hero]), move)?.fights[0].id).toBe('kazzak');
 });
});
