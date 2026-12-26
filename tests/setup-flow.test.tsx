// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import CampaignSetup, { setupErrors } from '../src/campaign/CampaignSetup';
import { BASE_PACK as p, DEFAULT_SETUP } from '../src/data/base';
import { character } from '../src/rules/common';

afterEach(cleanup);
const next = () => fireEvent.click(screen.getByRole('button', { name: /^Continue/ }));
const ready = () => { next(); next(); next(); };

describe('compact campaign setup', () => {
 it('moves a single tab stop with the arrow keys in each rules group', () => {
  render(<CampaignSetup onStart={() => {}} onCancel={() => {}}/>);
  const choose = (current: RegExp, key: string, next: RegExp) => {
   const button = screen.getByRole('radio', { name: current });
   expect(button.tabIndex).toBe(0);
   fireEvent.keyDown(button, { key });
   const selected = screen.getByRole('radio', { name: next });
   expect(selected.getAttribute('aria-checked')).toBe('true');
   expect(document.activeElement).toBe(selected);
   expect(button.tabIndex).toBe(-1);
  };
  choose(/^One hero/, 'ArrowRight', /^One faction/);
  choose(/^Horde/, 'ArrowLeft', /^Alliance/);
  choose(/^Final battle/, 'End', /^Defeat the Overlord/);
  choose(/^Defeat the Overlord/, 'Home', /^Final battle/);
 });

 it.each([4, 6])('randomizes a legal party of %i with the chosen hero and leaves the deck seed alone', count => {
  const start = vi.fn();
  render(<CampaignSetup onStart={start} onCancel={() => {}}/>);
  fireEvent.click(screen.getByRole('button', { name: new RegExp(`^${count} characters`) }));
  next();
  const hero = DEFAULT_SETUP.roster[3];
  fireEvent.change(screen.getByRole('combobox', { name: 'Your character' }), { target: { value: hero } });
  next(); next();
  const seed = Number((screen.getByLabelText('Game seed') as HTMLInputElement).value);
  fireEvent.click(screen.getByRole('button', { name: /Characters/ }));
  fireEvent.click(screen.getByRole('button', { name: 'Random party' }));
  next(); next();
  fireEvent.click(screen.getByRole('button', { name: /^Begin campaign/ }));
  const [setup, lead, bots] = start.mock.calls[0];
  expect(setupErrors(setup, count)).toEqual([]);
  expect(lead).toBe(hero);
  expect(setup.roster).toContain(hero);
  expect(bots).toEqual(setup.roster.filter((id: string) => id !== hero));
  expect(setup.seed).toBe(seed);
 });

 it('fills only the open seats and lets the player undo the draft', () => {
  render(<CampaignSetup onStart={() => {}} onCancel={() => {}}/>);
  next();
  const party = () => screen.getAllByRole('option').map(option => (option as HTMLOptionElement).value);
  const pick = (id: string) => fireEvent.click(screen.getByRole('button', { name: new RegExp('^' + character(p, id).name) }));
  pick(DEFAULT_SETUP.roster[2]); pick(DEFAULT_SETUP.roster[4]);
  const partial = party();
  fireEvent.click(screen.getByRole('button', { name: 'Fill empty seats' }));
  expect(party()).toEqual(expect.arrayContaining(partial));
  expect(setupErrors({ ...DEFAULT_SETUP, roster: party() }, 6)).toEqual([]);
  fireEvent.click(screen.getByRole('button', { name: 'Undo random party' }));
  expect(party()).toEqual(partial);
  expect((screen.getByRole('button', { name: /^Continue/ }) as HTMLButtonElement).disabled).toBe(true);
 });

 it('keeps the player in their seat after swapping their hero', () => {
  render(<CampaignSetup onStart={() => {}} onCancel={() => {}}/>);
  next();
  fireEvent.click(screen.getByRole('button', { name: /^Grumbaz Crowsblood/ }));
  fireEvent.click(screen.getByRole('button', { name: /^Dongon Swiftblade/ }));
  const picker = screen.getByRole('combobox', { name: 'Your character' }) as HTMLSelectElement;
  expect(character(p, picker.value).name).toBe('Dongon Swiftblade');
 });

 it('can replace an invalid seed without leaving the shuffle panel', () => {
  render(<CampaignSetup onStart={() => {}} onCancel={() => {}}/>);
  ready();
  fireEvent.click(screen.getByRole('tab', { name: 'Shuffle' }));
  const seed = screen.getByLabelText('Game seed') as HTMLInputElement;
  fireEvent.change(seed, { target: { value: '0' } });
  fireEvent.click(screen.getByRole('button', { name: 'New seed' }));
  expect(Number(seed.value)).toBeGreaterThan(0);
  expect(seed.getAttribute('aria-invalid')).toBe('false');
 });

 it('navigates the review with arrow keys and keeps launch outside the selected panel', () => {
  const start = vi.fn(), { container } = render(<CampaignSetup onStart={start} onCancel={() => {}}/>);
  ready();
  const overview = screen.getByRole('tab', { name: 'Overview' });
  overview.focus();
  fireEvent.keyDown(overview, { key: 'ArrowRight' });
  const quests = screen.getByRole('tab', { name: 'Starting quests' });
  expect(document.activeElement).toBe(quests);
  expect(quests.getAttribute('aria-selected')).toBe('true');
  expect(screen.getByRole('tabpanel').getAttribute('aria-labelledby')).toBe(quests.id);
  expect(screen.getByRole('region', { name: 'Starting quests and creature placement' })).toBeTruthy();
  fireEvent.keyDown(quests, { key: 'End' });
  expect(document.activeElement).toBe(screen.getByRole('tab', { name: 'Shuffle' }));
  fireEvent.keyDown(document.activeElement!, { key: 'Home' });
  expect(document.activeElement).toBe(overview);
  const launch = screen.getByRole('button', { name: /^Begin campaign/ });
  expect(container.querySelector('.setup-footer')?.contains(launch)).toBe(true);
  expect(screen.getByRole('tabpanel').contains(launch)).toBe(false);
  expect(start).not.toHaveBeenCalled();
 });

 it('keeps the shuffle editable after an invalid seed and launches with the corrected setup', () => {
  const start = vi.fn();
  render(<CampaignSetup onStart={start} onCancel={() => {}}/>);
  ready();
  fireEvent.click(screen.getByRole('tab', { name: 'Shuffle' }));
  const seed = screen.getByLabelText('Game seed');
  fireEvent.change(seed, { target: { value: '0' } });
  expect(seed.getAttribute('aria-invalid')).toBe('true');
  const launch = screen.getByRole('button', { name: /^Begin campaign/ }) as HTMLButtonElement;
  expect(launch.disabled).toBe(true);
  fireEvent.change(seed, { target: { value: '42' } });
  expect(seed.getAttribute('aria-invalid')).toBe('false');
  expect(launch.disabled).toBe(false);
  fireEvent.click(launch);
  expect(start).toHaveBeenCalledWith(expect.objectContaining({ seed: 42, roster: DEFAULT_SETUP.roster }), DEFAULT_SETUP.roster[0], DEFAULT_SETUP.roster.slice(1));
 });

 it('preserves a drafted hero when revisiting the same table size', () => {
  render(<CampaignSetup onStart={() => {}} onCancel={() => {}}/>);
  next();
  const removed = character(p, DEFAULT_SETUP.roster[0]);
  fireEvent.click(screen.getByRole('button', { name: new RegExp(`^${removed.name}`) }));
  fireEvent.click(screen.getByRole('button', { name: 'Back' }));
  fireEvent.click(screen.getByRole('button', { name: /^6 characters/ }));
  next();
  expect(screen.getByRole('button', { name: new RegExp(`^${removed.name}`) }).getAttribute('aria-pressed')).toBe('false');
  expect((screen.getByRole('button', { name: /^Continue/ }) as HTMLButtonElement).disabled).toBe(true);
 });

 it('moves focus to the new step heading without changing selected rules', () => {
  const start = vi.fn();
  render(<CampaignSetup onStart={start} onCancel={() => {}}/>);
  fireEvent.click(screen.getByRole('checkbox', { name: /^Deadly PvP/ }));
  next();
  expect(document.activeElement).toBe(screen.getByRole('heading', { name: 'Gather your characters.' }));
  next(); next();
  fireEvent.click(screen.getByRole('button', { name: /^Begin campaign/ }));
  expect(start.mock.calls[0][0].variants).toEqual({ ...DEFAULT_SETUP.variants, overlordOnly: false, deadlyPvp: true });
 });
});
