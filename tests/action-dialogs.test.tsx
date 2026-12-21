// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { BASE_PACK as p, DEFAULT_SETUP } from '../src/data/base';
import { card } from '../src/rules/common';
import { createGame } from '../src/rules/game';
import { legalActions } from '../src/rules/legal';
import RestEditor from '../src/campaign/RestEditor';
import { TownEditor } from '../src/campaign/Interactions';
import ClassDeck from '../src/campaign/ClassDeck';

afterEach(cleanup);

describe('action decisions before committing', () => {
 it('prioritizes energy without wasting points that can restore health', () => {
  const state = createGame(p, DEFAULT_SETUP), hero = state.heroes[0], send = vi.fn();
  hero.health = 1; hero.energy = 0;
  render(<RestEditor state={state} hero={hero} legal={legalActions(p, state)} send={send}/>);
  fireEvent.click(screen.getByRole('button', { name: 'Energy first' }));
  const preview = within(screen.getByRole('region', { name: 'Recovery preview' }));
  expect(preview.getByText('1 → 3', { exact: false })).toBeTruthy();
  expect(preview.getByText('0 → 1', { exact: false })).toBeTruthy();
  expect(send).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'Rest · 1 action' }));
  expect(send).toHaveBeenCalledWith({ type: 'rest', hero: hero.id, health: 2 });
 });
 it('requires a fresh discard choice before buying into a full bag', () => {
  const hero = createGame(p, DEFAULT_SETUP).heroes[0], send = vi.fn();
  const items = p.cards.filter(c => c.kind === 'item' && !c.printed && !c.bagExempt && !c.soulbound);
  hero.bag = items.slice(0, 3).map(c => c.id); hero.gold = 100;
  render(<TownEditor hero={hero} merchant={[items[3].id]} busy={false} send={send}/>);
  const purchase = () => screen.getByRole('button', { name: /Add purchase/ }) as HTMLButtonElement;
  expect(purchase().disabled).toBe(true);
  fireEvent.click(screen.getByRole('button', { name: `Discard ${card(p, hero.bag[1]).name}` }));
  expect(purchase().disabled).toBe(false);
  fireEvent.click(purchase());
  fireEvent.click(screen.getByRole('button', { name: 'Remove last entry' }));
  expect(purchase().disabled).toBe(true);
  expect(send).not.toHaveBeenCalled();
 });
 it('can remove a power selected on a different deck page without changing filters', () => {
  const hero = createGame(p, DEFAULT_SETUP).heroes[0], toggle = vi.fn();
  render(<ClassDeck hero={hero} inspect={() => {}} selected={['warrior-rend']} toggle={toggle}/>);
  fireEvent.click(screen.getByRole('button', { name: 'Next class deck page' }));
  expect(screen.queryByRole('button', { name: 'Inspect Rend' })).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Remove Rend' }));
  expect(toggle).toHaveBeenCalledWith('warrior-rend');
 });
});
