import { describe, expect, it } from 'vitest';
import { questRoute } from '../src/campaign/quest-route';
import { BASE_PACK as p, DEFAULT_SETUP } from '../src/data/base';
import { apply, createGame } from '../src/rules/game';
import { legalActions } from '../src/rules/legal';
import { view } from '../src/rules/view';

const game = () => createGame(p, DEFAULT_SETUP);

describe('Quest routes', () => {
 it('previews an actual move and ordinary future legs, then replans from the new position', () => {
  const state = game(), legal = legalActions(p, state), board = view(state);
  const original = structuredClone({ board, legal });
  const route = questRoute(board, board.heroes[0], legal, 'alterac')!;
  expect(legal).toContain(route.first);
  expect(route.first.path).toEqual(['caer', 'sorrow']);
  expect(route.later).toEqual([['chillwind', 'sohrans'], ['alterac']]);
  expect({ board, legal }).toEqual(original);

  const moved = apply(p, state, route.first);
  const next = questRoute(view(moved), moved.heroes[0], legalActions(p, moved), 'alterac')!;
  expect([next.first.path, ...next.later]).toEqual(route.later);
 });

 it('never starts from a pass, another hero’s move, or an objective already here', () => {
  const state = game(), board = view(state), hero = board.heroes[0], legal = legalActions(p, state);
  expect(questRoute(board, hero, legal, hero.location)).toBeUndefined();
  const unavailable = legal.filter(c => c.type !== 'travel' || c.hero !== hero.id || !c.path.length);
  expect(questRoute(board, hero, unavailable, 'alterac')).toBeUndefined();
 });

 it('uses friendly flights on later legs and never enters the opposing home', () => {
  const state = game(), hero = state.heroes[0];
  hero.location = 'agamand';
  const board = view(state), legal = legalActions(p, state);
  const route = questRoute(board, hero, legal, 'tyrs')!;
  expect(route.first.path).toEqual(['stillwater', 'brill']);
  expect(route.later).toEqual([['pestilent', 'tyrs']]);
  expect(questRoute(board, hero, legal, 'southshore')).toBeUndefined();
 });

 it('uses a power to save actions and conserves it when ordinary Travel is just as fast', () => {
  const state = game(), hero = state.heroes[0];
  hero.auctionItems.push('auction-trusty-mount');
  const board = view(state), legal = legalActions(p, state).reverse();
  const route = questRoute(board, hero, legal, 'alterac')!;
  expect(route.first.power).toBe('auction-trusty-mount');
  expect(route.later).toEqual([['sohrans', 'alterac']]);
  expect(questRoute(board, hero, legal, 'durnholde')!.first.power).toBeUndefined();
  const direct = questRoute(board, hero, legal, 'balnir')!;
  expect(direct.first.power).toBeUndefined();
  expect(direct.later).toEqual([]);
 });

 it('can end at a blue group but detours around it on the way to another objective', () => {
  const state = game(), hero = state.heroes[0], legal = legalActions(p, state), board = view(state);
  expect(questRoute(board, hero, legal, 'balnir')!.first.path.at(-1)).toBe('balnir');
  const detour = questRoute(board, hero, legal, 'bulwark')!;
  expect([detour.first.path, ...detour.later].flat()).not.toContain('balnir');
  expect(detour.later.at(-1)!.at(-1)).toBe('bulwark');
 });

 it('distinguishes passing through blue from starting the next action there and respects older maps', () => {
  const state = game(), hero = state.heroes[0];
  state.enemies = [{ id: 'blue', color: 'blue', creature: 'murloc', region: 'sohrans' }];
  const plan = () => questRoute(view(state), hero, legalActions(p, state), 'alterac');
  // The only entrance on the current map is occupied.
  expect(plan()).toBeUndefined();
  hero.level = 4;
  hero.slots[6].card = 'special-feathered-breastplate';
  expect(plan()!.later).toEqual([['chillwind'], ['sohrans', 'alterac']]);
  delete hero.slots[6].card;
  state.variants = { ...state.variants, rules: 3 };
  expect(plan()!.later.flat().slice(-2)).toEqual(['corrahn', 'alterac']);
 });
});
