// @vitest-environment jsdom
import { cleanup, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BASE_PACK as p, DEFAULT_SETUP } from '../src/data/base';
import { BOARD, LEGACY_BOARD, segmentInRegion } from '../src/data/board-geometry';
import CampaignMap from '../src/campaign/Map';
import { journeyLegs, type Journey } from '../src/campaign/MapJourney';
import { lie } from '../src/campaign/lying-board';
import { questMarkers } from '../src/campaign/map-state';
import { boardTokenPositions } from '../src/campaign/token-layout';
import { apply, createGame } from '../src/rules/game';
import { view } from '../src/rules/view';

const hero = DEFAULT_SETUP.roster[0], starting = createGame(p, DEFAULT_SETUP);
const path = ['stillwater', 'agamand'], steps = ['brill', ...path];
const after = apply(p, starting, { type: 'travel', hero, path });

describe('played paths', () => {
 it('joins actual seats on the flat and raised map, including crowded Brill', () => {
  const between = apply(p, starting, { type: 'travel', hero, path: path.slice(0, 1) });
  const places = [starting, between, after].map(s => boardTokenPositions(p, view(s), questMarkers(p, view(s)))[`h:${hero}`]);
  for (const lying of [false, true]) {
   const legs = journeyLegs(after.heroes, hero, steps, BOARD, lying);
   const shown = lying ? places.map(lie) : places;
   expect(legs.map(v => v.start.screen)).toEqual(shown.slice(0, 2));
   expect(legs.map(v => v.end.screen)).toEqual(shown.slice(1));
   expect(legs.every(v => !v.flight)).toBe(true);
  }
 });
 it('keeps the walking counter in its two polygons even at narrow passes, on both board revisions', () => {
  for (const board of [BOARD, LEGACY_BOARD]) for (const [a, neighbors] of Object.entries(board.neighbors)) {
   for (const b of neighbors) {
    const [leg] = journeyLegs(starting.heroes, hero, [a, b], board, false);
    const via = leg.path.slice(1).split(' L').map(s => s.split(',').map(Number) as [number, number]);
    expect(via.length).toBeGreaterThanOrEqual(3);
    for (let i = 1; i < via.length; i++) {
     expect([a, b].some(r => segmentInRegion(via[i - 1], via[i], board.byId[r].points)), `${a} → ${b}`).toBe(true);
    }
   }
  }
 });
 it('uses a flight arc for a non-adjacent flight, then a walking leg', () => {
  const [flight, walk] = journeyLegs(starting.heroes, hero, ['brill', 'north-tide', 'sepulcher'], BOARD, true);
  expect(flight.path).toContain(' Q');
  expect(flight.end.screen).toEqual(walk.start.screen);
  expect(walk.path).not.toContain(' Q');
 });
});

describe('a live journey', () => {
 beforeEach(() => {
  vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} });
 });
 afterEach(() => { cleanup(); vi.unstubAllGlobals(); });
 const map = (journey?: Journey, state = after) => <CampaignMap state={view(state)} heroId={hero}
  standing={journey && { [hero]: journey.steps[journey.at] }} journey={journey} selected="agamand" legal={[]} focused={false}
  onToggleFocus={() => {}} onSelect={() => {}} onMove={() => {}} />;

 it('traces one leg per step, without playing again on render, undo, or restore', () => {
  vi.stubGlobal('CSS', { supports: () => true });
  const { container, rerender } = render(map({ hero, steps, at: 0 }));
  const token = container.querySelector<SVGGElement>('.portrait-map-token.hero.active')!;
  const cancel = vi.fn(), animate = vi.fn(() => ({ cancel }));
  Object.defineProperty(token, 'animate', { value: animate });
  const stop = vi.fn(), lift = vi.fn(() => ({ cancel: stop })), shadow = vi.fn(() => ({ cancel: stop }));
  Object.defineProperty(token.querySelector('.portrait-token-piece')!, 'animate', { value: lift });
  Object.defineProperty(token.querySelector('.portrait-token-ground')!, 'animate', { value: shadow });
  const current = () => container.querySelector('[data-leg=current]');
  expect(current()).toBeNull();
  rerender(map({ hero, steps, at: 1 }));
  expect(current()?.getAttribute('data-to')).toBe('stillwater');
  expect(container.querySelectorAll('.journey-ink')).toHaveLength(1);
  const trace = current()?.querySelector('.journey-ink')?.getAttribute('d');
  expect(animate).toHaveBeenCalledWith(expect.arrayContaining([
   expect.objectContaining({ offsetPath: `path("${trace}")`, offsetDistance: '0%' }),
   expect.objectContaining({ offsetPath: `path("${trace}")`, offsetDistance: '100%' }),
  ]), expect.any(Object));
  expect(lift).toHaveBeenCalledWith(expect.arrayContaining([
   expect.objectContaining({ transform: expect.stringContaining('translateY(-') }),
  ]), expect.any(Number));
  expect(shadow).toHaveBeenCalledTimes(1);
  rerender(map({ hero, steps, at: 1 }));
  expect(animate).toHaveBeenCalledTimes(1);
  expect(lift).toHaveBeenCalledTimes(1);
  expect(shadow).toHaveBeenCalledTimes(1);
  rerender(map({ hero, steps, at: 2 }));
  expect(current()?.getAttribute('data-to')).toBe('agamand');
  expect(container.querySelectorAll('.journey-ink')).toHaveLength(2);
  rerender(map(undefined, starting));
  expect(container.querySelector('.map-journey')).toBeNull();
  expect(cancel).toHaveBeenCalledTimes(2);
  expect(stop).toHaveBeenCalledTimes(4);
  rerender(map());
  expect(animate).toHaveBeenCalledTimes(2);
 });
 it('shows the actual destination immediately for reduced motion', () => {
  vi.stubGlobal('matchMedia', () => ({ matches: true }));
  const { container } = render(map({ hero, steps, at: 0 }));
  expect(container.querySelector('.map-journey')).toBeNull();
  expect(container.querySelector('.portrait-map-token.hero.active')?.getAttribute('aria-label')).toContain('Agamand Mills');
 });
 it('suppresses stale journeys', () => {
  const stale = render(map({ hero, steps, at: 1 }, starting));
  expect(stale.container.querySelector('.map-journey')).toBeNull();
  expect(stale.container.querySelector('.portrait-map-token.hero.active')?.getAttribute('aria-label')).toContain('Brill');
 });
 it('only marks a blue stop when the travelling hero is forced to fight', () => {
  const paladin = DEFAULT_SETUP.roster[3];
  const state = createGame(p, DEFAULT_SETUP);
  state.faction = 'alliance';
  state.enemies = [{ id: 'blue', creature: 'murloc', color: 'blue', region: 'fields' }];
  const move = () => map({ hero: paladin, steps: ['southshore', 'fields'], at: 0 },
   apply(p, state, { type: 'travel', hero: paladin, path: ['fields'] }));
  const { container, rerender } = render(move());
  expect(container.querySelector('.journey-goal.blocked')).toBeTruthy();
  const h = state.heroes.find(h => h.id === paladin)!;
  h.level = 3;
  h.learned.push('paladin-blessing-of-freedom');
  h.slots[1].card = 'paladin-blessing-of-freedom';
  rerender(move());
  expect(container.querySelector('.journey-goal')).toBeTruthy();
  expect(container.querySelector('.journey-goal.blocked')).toBeNull();
 });
 it('disappears and reforms across each paid Teleport step, including a blue intermediate region', () => {
  vi.stubGlobal('CSS', { supports: () => true });
  const state = createGame(p, DEFAULT_SETUP), mage = state.heroes[1], power = 'mage-teleport';
  mage.level = 3;
  mage.learned.push(power);
  mage.slots[1].card = power;
  state.enemies = [{ id: 'blue', creature: 'murloc', color: 'blue', region: 'stillwater' }];
  const next = apply(p, state, { type: 'travel', hero: mage.id, power, path });
  const journey = { hero: mage.id, steps, power, at: 0 };
  const { container, rerender } = render(map(journey, next));
  const animate = vi.fn(() => ({ cancel: vi.fn() }));
  Object.defineProperty(container.querySelector('[data-travelling]')!, 'animate', { value: animate });
  rerender(map({ ...journey, at: 1 }, next));
  expect(container.querySelector('.journey-label')?.textContent).toContain('Teleport 1/2');
  expect(container.querySelector('.journey-vanish')).toBeTruthy();
  expect(container.querySelector('.journey-goal.blocked')).toBeNull();
  expect(animate).toHaveBeenCalledWith(expect.arrayContaining([
   expect.objectContaining({ offsetDistance: '0%', opacity: 0 }),
   expect.objectContaining({ offsetDistance: '100%', opacity: 0 }),
   expect.objectContaining({ offsetDistance: '100%', opacity: 1 }),
  ]), expect.any(Object));
 });
});
