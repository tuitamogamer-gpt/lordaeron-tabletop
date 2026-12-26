// @vitest-environment jsdom
import { useState } from 'react';
import { cleanup, fireEvent, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import Tabletop from '../src/campaign/Tabletop';
import { BASE_PACK as p, DEFAULT_SETUP } from '../src/data/base';
import { createGame } from '../src/rules/game';
import { legalActions } from '../src/rules/legal';
import type { Command, State } from '../src/rules/model';
import { view } from '../src/rules/view';

const [warrior, mage] = DEFAULT_SETUP.roster;
const media = (wide: boolean) => vi.stubGlobal('matchMedia', (q: string) => ({ matches: wide && q === '(min-width: 1000px)' }));
beforeEach(() => {
 media(true);
 vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} });
 HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open', ''); };
 HTMLDialogElement.prototype.close = function () { this.removeAttribute('open'); };
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });
const one = <T extends Element = HTMLElement,>(selector: string) => document.querySelector<T>(selector)!;
const field = (id: string) => one(`.map-field[data-region="${id}"]`);
const choose = (destination: string) => fireEvent.change(one('[aria-label="Travel destination"]'), { target: { value: destination } });
function Board({ state, send, initial = warrior }: { state: State; send: (c: Command) => void; initial?: string }) {
 const [hero, selectHero] = useState(initial), [selected, setSelected] = useState('brill'), [focused, focus] = useState(false);
 const game = view(state, DEFAULT_SETUP.roster);
 return <Tabletop state={game} h={game.heroes.find(h => h.id === hero)!} legal={legalActions(p, state)}
  controlled={DEFAULT_SETUP.roster} bots={[]} auto={false} botReady={false} botReason="" selectHero={selectHero}
  selected={selected} selectRegion={setSelected} inspect={() => {}} open={() => {}} send={send} botStep={() => {}}
  toggleBots={() => {}} focused={focused} toggleFocus={() => focus(v => !v)} notify={() => {}} />;
}

describe('Travel on the table', () => {
 it('offers in-range faction quests and pins a destination without committing a move', () => {
  const send = vi.fn();
  render(<Board state={createGame(p, DEFAULT_SETUP)} send={send}/>);
  expect(document.querySelectorAll('.hero-locator')).toHaveLength(1);
  fireEvent.click(one('[data-action=travel]'));
  const shortcuts = one('.quest-destinations');
  expect(shortcuts.textContent).toContain('H06');
  expect(shortcuts.textContent).not.toContain('H09'); // The Ruins of Alterac are too far.
  expect(shortcuts.querySelector('[aria-label^="A"]')).toBeNull();
  const shortcut = one('.quest-destinations [aria-label^="H06"]');
  expect(shortcut.getAttribute('aria-label')).toContain('Challenge next');
  fireEvent.click(shortcut);
  expect(shortcut.getAttribute('aria-pressed')).toBe('true');
  expect(one('.map-route-pin.forced').textContent).toBe('Balnir Farmstead');
  expect(one<HTMLSelectElement>('.travel-place select').value).toBe('balnir');
  expect(one('.travel-place option[value="balnir"]').textContent).toContain('H06 · Challenge next');
  choose('agamand');
  expect(shortcut.getAttribute('aria-pressed')).toBe('false');
  expect(one('.map-route-pin').textContent).toBe('Agamand Mills');
  fireEvent.click(one('.travel-cancel'));
  expect(one('.map-route-pin')).toBeNull();
  expect(send).not.toHaveBeenCalled();
 });
 it('puts reachable quests first in the fullscreen finder and quotes powered travel before confirmation', () => {
  media(false);
  const state = createGame(p, DEFAULT_SETUP), send = vi.fn(), h = state.heroes[1], power = 'mage-teleport';
  h.level = 3;
  h.learned.push(power);
  h.slots[1].card = power;
  render(<Board state={state} send={send} initial={mage}/>);
  fireEvent.click(one('[data-action=travel]'));
  const finder = one<HTMLSelectElement>('.map-jump');
  expect(finder.options).toHaveLength(p.regions.length);
  expect(finder.querySelector('optgroup')?.label).toBe('Quests in range');
  fireEvent.change(finder, { target: { value: 'balnir' } });
  expect(one('.route-warning').textContent).toBe('Challenge next');
  fireEvent.change(finder, { target: { value: 'agamand' } });
  expect(one('.route-warning')).toBeNull();
  fireEvent.change(one('[aria-label="Travel route"]'), { target: { value: '1' } });
  expect(one('.map-route.teleport')).toBeTruthy();
  expect(one('.destination-controls .gold-button').textContent).toContain('2 energy');
  expect(send).not.toHaveBeenCalled();
  fireEvent.click(one('.destination-controls .gold-button'));
  expect(send).toHaveBeenCalledWith({ type: 'travel', hero: mage, power, path: ['stillwater', 'agamand'] });
 });
 it('previews on hover, pins a real route on click, then cancels without committing', () => {
  const send = vi.fn();
  render(<Board state={createGame(p, DEFAULT_SETUP)} send={send}/>);
  fireEvent.pointerEnter(field('agamand'));
  expect(one('.map-route.preview')).toBeTruthy();
  expect(one('.travel-picker')).toBeNull();
  fireEvent.click(field('agamand'));
  expect(one('dialog[open]')).toBeNull();
  expect(one('.travel-place').textContent).toContain('From Brill via Stillwater Pond');
  expect(one('.travel-confirm').textContent).toContain('1 action');
  expect(one('.travel-picker .travel-place small').getAttribute('title')).toBe('Brill → Stillwater Pond → Agamand Mills');
  fireEvent.click(one('.travel-cancel'));
  expect(one('.travel-picker')).toBeNull();
  expect(field('brill').getAttribute('aria-pressed')).toBe('true');
  expect(send).not.toHaveBeenCalled();
 });
 it('locates a journal objective without spending an action or locking Travel to that destination', () => {
  const send = vi.fn();
  render(<Board state={createGame(p, DEFAULT_SETUP)} send={send}/>);
  fireEvent.click(field('agamand'));
  fireEvent.click(one('.rail-quest[aria-label^="Terror in the Fields"]'));
  expect(one('.travel-picker')).toBeNull();
  expect(one('.quest-map-token.active').getAttribute('aria-label')).toContain('Terror in the Fields');
  expect(one('.map-field.quest-target.selected').getAttribute('data-region')).toBe('balnir');
  expect(one('.tracked-quest').textContent).toBe('H06');
  expect(one('.world-view-label.quest-label').textContent).toContain('2 steps · 1 action');
  expect(document.querySelectorAll('.map-route .walking-route')).toHaveLength(2);
  fireEvent.click(one('.rail-quests .quest-payoff button'));
  expect(one<HTMLSelectElement>('.travel-place select').value).toBe('balnir');
  expect(send).not.toHaveBeenCalled();
  fireEvent.click(one('.travel-cancel'));
  fireEvent.click(one('.rail-quest[aria-label^="Terror in the Fields"]'));
  fireEvent.click(one('[data-action=travel]'));
  expect(one<HTMLSelectElement>('.travel-place select').value).toBe('balnir');
  fireEvent.click(field('agamand'));
  expect(one<HTMLSelectElement>('.travel-place select').value).toBe('agamand');
  fireEvent.click(one('.travel-cancel'));
  fireEvent.click(one('.rail-quest[aria-label^="Shadows of War"]'));
  expect(one('.map-field.quest-target.selected').getAttribute('data-region')).toBe('alterac');
  expect(one('.world-view-label.quest-label').textContent).toContain('No route this action');
  expect(one('.map-route')).toBeNull();
  expect(send).not.toHaveBeenCalled();
 });
 it('opens from the dock, marks a forced Challenge, and commits exactly the selected command', () => {
  const state = createGame(p, DEFAULT_SETUP), send = vi.fn();
  state.enemies = [{ id: 'blue', creature: 'murloc', color: 'blue', region: 'agamand' }];
  render(<Board state={state} send={send}/>);
  fireEvent.click(one('[data-action=travel]'));
  expect(one<HTMLButtonElement>('.travel-confirm').disabled).toBe(true);
  fireEvent.click(field('southshore'));
  expect(one<HTMLButtonElement>('.travel-confirm').disabled).toBe(true);
  choose('agamand');
  expect(one('.travel-arrival.forced').textContent).toContain('Challenge next');
  expect(send).not.toHaveBeenCalled();
  fireEvent.click(one('.travel-confirm'));
  expect(send).toHaveBeenCalledTimes(1);
  expect(send).toHaveBeenCalledWith({ type: 'travel', hero: warrior, path: ['stillwater', 'agamand'] });
  expect(one('.travel-picker')).toBeNull();
 });
 it('offers each legal route and reports the energy charge for Teleport', () => {
  const state = createGame(p, DEFAULT_SETUP), send = vi.fn(), h = state.heroes[1], power = 'mage-teleport';
  h.level = 3;
  h.learned.push(power);
  h.slots[1].card = power;
  render(<Board state={state} send={send} initial={mage}/>);
  fireEvent.keyDown(field('agamand'), { key: 'Enter' });
  expect(one('.travel-confirm').textContent).not.toContain('energy');
  fireEvent.change(one('[aria-label="Travel route"]'), { target: { value: '1' } });
  expect(one('.travel-confirm').textContent).toContain('2 energy');
  fireEvent.click(one('.travel-confirm'));
  expect(send).toHaveBeenCalledWith({ type: 'travel', hero: mage, power, path: ['stillwater', 'agamand'] });
 });
 it('keeps token selection, Escape and the detailed map available', () => {
  const send = vi.fn();
  render(<Board state={createGame(p, DEFAULT_SETUP)} send={send}/>);
  fireEvent.click(one('.hero[aria-label^="Sofeea"]'));
  expect(one('.hero.active').getAttribute('aria-label')).toMatch(/^Sofeea/);
  fireEvent.click(field('pestilent'));
  expect(one('.travel-place small').textContent).toContain('Flight from Brill');
  fireEvent.keyDown(window, { key: 'Escape' });
  expect(one('.travel-picker')).toBeNull();
  expect(document.activeElement).toBe(one('[data-action=travel]'));
  fireEvent.click(field('pestilent'));
  fireEvent.click(one('[aria-label="Open fullscreen map"]'));
  expect(one('.map-fullscreen-dialog[open] .map-region-details').textContent).toContain('Pestilent Scar');
  expect(send).not.toHaveBeenCalled();
 });
 it('clears a stale draft on revision changes and keeps the small-screen fullscreen flow', () => {
  const state = createGame(p, DEFAULT_SETUP), send = vi.fn();
  const board = render(<Board state={state} send={send}/>);
  fireEvent.click(field('pestilent'));
  board.rerender(<Board state={{ ...state, revision: 2 }} send={send}/>);
  expect(one('.travel-picker')).toBeNull();
  board.unmount();
  media(false);
  render(<Board state={state} send={send}/>);
  fireEvent.click(one('[data-action=travel]'));
  expect(one('.map-fullscreen-dialog[open]')).toBeTruthy();
  expect(send).not.toHaveBeenCalled();
 });
});
