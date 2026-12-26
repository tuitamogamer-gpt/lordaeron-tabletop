// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { BASE_PACK as p, DEFAULT_SETUP } from '../src/data/base';
import { character } from '../src/rules/common';
import { createGame } from '../src/rules/game';
import { view } from '../src/rules/view';
import CampaignSetup from '../src/campaign/CampaignSetup';
import { Welcome } from '../src/campaign/Welcome';
import Campaign from '../src/Campaign';

beforeEach(() => {
 localStorage.clear();
 // jsdom has no modal dialogs: an open one is one with the attribute.
 HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open', ''); };
 HTMLDialogElement.prototype.close = function () { this.removeAttribute('open'); };
});
afterEach(cleanup);
const next = () => fireEvent.click(screen.getByRole('button', { name: /^Continue/ }));
const step = (label: string) => within(screen.getByRole('navigation', { name: 'Setup steps' })).getByRole('button', { name: new RegExp(label) });
const name = (id: string) => character(p, id).name;

describe('the rail of the New campaign wizard', () => {
 it('says beside each step what it has settled, and for a step not reached what it will ask', () => {
  render(<CampaignSetup onStart={() => {}} onCancel={() => {}}/>);
  expect(step('Table').textContent).toContain('6 characters · AI companions');
  expect(step('Characters').textContent).toContain('3 characters per faction');
  expect(step('Overlord').textContent).toContain('The common enemy');
  expect((step('Overlord') as HTMLButtonElement).disabled).toBe(true);
  // The other table, without companions: the first step follows the choice at once, and so does what the next will ask.
  fireEvent.click(screen.getByRole('button', { name: /^4 characters/ })); fireEvent.click(screen.getByRole('radio', { name: /^Every hero/ }));
  expect(step('Table').textContent).toContain('4 characters · one device');
  expect(step('Characters').textContent).toContain('2 characters per faction');
  next();
  expect(step('Table').className).toContain('done');
  expect(step('Characters').getAttribute('aria-current')).toBe('step');
  expect(step('Characters').textContent).toContain('2 Horde · 2 Alliance');
  next(); fireEvent.click(screen.getByRole('button', { name: /^Nefarian/ }));
  expect(step('Overlord').textContent).toContain('Nefarian');
 });

 it('shows the party as counters beside the Characters step, and follows the draft', () => {
  const { container } = render(<CampaignSetup onStart={() => {}} onCancel={() => {}}/>);
  expect(container.querySelector('.setup-step-party')).toBeNull();
  next();
  const faces = () => [...container.querySelectorAll<HTMLImageElement>('.setup-step-party img')].map(i => i.getAttribute('src'));
  expect(faces()).toEqual(DEFAULT_SETUP.roster.map(id => `/assets/portraits/${id}.webp`));
  expect(container.querySelectorAll('.setup-step-party > .horde img')).toHaveLength(3);
  fireEvent.click(screen.getByRole('button', { name: new RegExp(`^${name(DEFAULT_SETUP.roster[0])}`) }));
  expect(faces()).toHaveLength(5);
  expect(step('Characters').textContent).toContain('2 Horde · 3 Alliance');
 });
});

describe('the steps of the wizard', () => {
 it('draws each table size as the party that will stand on the board', () => {
  render(<CampaignSetup onStart={() => {}} onCancel={() => {}}/>);
  for (const n of [6, 4]) {
   const card = screen.getByRole('button', { name: new RegExp(`^${n} characters`) });
   expect(card.querySelectorAll('.table-size-party img')).toHaveLength(n);
   expect(card.querySelectorAll('.table-size-party > .horde img')).toHaveLength(n / 2);
   expect(card.querySelectorAll('.table-size-party > .alliance img')).toHaveLength(n / 2);
  }
 });

 it('marks the hero the player keeps, follows the choice, and has no mark when the player holds every hero', () => {
  const { container } = render(<CampaignSetup onStart={() => {}} onCancel={() => {}}/>); next();
  const yours = () => [...container.querySelectorAll('.draft-factions button.yours')].map(b => b.querySelector('strong')!.textContent);
  expect(yours()).toEqual([name(DEFAULT_SETUP.roster[0])]);
  expect(container.querySelector('.draft-factions button.yours .draft-you')!.textContent).toBe('You');
  fireEvent.change(screen.getByRole('combobox', { name: 'Your character' }), { target: { value: DEFAULT_SETUP.roster[4] } });
  expect(yours()).toEqual([name(DEFAULT_SETUP.roster[4])]);
  expect(container.querySelector<HTMLImageElement>('.setup-you-face')!.getAttribute('src')).toBe(`/assets/portraits/${DEFAULT_SETUP.roster[4]}.webp`);
  fireEvent.click(screen.getByRole('button', { name: 'Back' })); fireEvent.click(screen.getByRole('radio', { name: /^Every hero/ })); next();
  expect(yours()).toEqual([]);
  expect(screen.queryByRole('combobox', { name: 'Your character' })).toBeNull();
 });

 it('says every character’s class, health and energy in words, whatever the icons show', () => {
  render(<CampaignSetup onStart={() => {}} onCancel={() => {}}/>); next();
  for (const c of p.characters) expect(screen.getByRole('button', { name: new RegExp(`^${c.name}`) }).textContent).toContain(`${c.classId}${c.capacities[0].health} health${c.capacities[0].energy} energy`);
 });

 it.each([4, 6])('explains a full %i-seat draft and names the hero blocking a shared class without a hover', count => {
  render(<CampaignSetup onStart={() => {}} onCancel={() => {}}/>);
  fireEvent.click(screen.getByRole('button', { name: new RegExp(`^${count} characters`) })); next();
  const status = screen.getByRole('status');
  expect(status.textContent).toContain('deselect one in the same faction');
  for (const faction of ['Horde', 'Alliance']) {
   expect(screen.getByRole('region', { name: faction + ' characters' }).getAttribute('aria-describedby')).toBe(status.id);
  }
  const horde = screen.getByRole('button', { name: /^Grumbaz Crowsblood/ });
  const alliance = screen.getByRole('button', { name: /^Shailara Witherblade/ }) as HTMLButtonElement;
  expect(alliance.disabled).toBe(true);
  expect(alliance.textContent).toContain('Class held by Grumbaz');
  // Opening a seat in that faction alone does not free a shared class.
  fireEvent.click(screen.getByRole('button', { name: /^Brandon Lightstone/ }));
  expect(status.textContent).toBe('Choose 1 more Alliance hero.');
  expect(alliance.disabled).toBe(true);
  fireEvent.click(horde);
  expect(status.textContent).toBe('Choose 1 more Horde hero and 1 more Alliance hero.');
  expect(alliance.disabled).toBe(false);
  expect(alliance.textContent).not.toContain('Class held by');
  fireEvent.click(alliance);
  expect(horde.textContent).toContain('Class held by Shailara');
  expect(status.textContent).toBe('Choose 1 more Horde hero.');
  fireEvent.click(screen.getByRole('button', { name: /^Dongon Swiftblade/ }));
  expect(status.textContent).toContain('deselect one in the same faction');
  expect((screen.getByRole('button', { name: /^Continue/ }) as HTMLButtonElement).disabled).toBe(false);
 });

 it('shows each Overlord’s three numbers for the table that was chosen, and the chosen one’s rule under his name', () => {
  render(<CampaignSetup onStart={() => {}} onCancel={() => {}}/>);
  fireEvent.click(screen.getByRole('button', { name: /^4 characters/ })); next(); next();
  for (const o of p.overlords) expect([...screen.getByRole('button', { name: new RegExp(`^${o.name}`) }).querySelectorAll('.boss-stats b')].map(b => b.textContent)).toEqual([`${o.stats[4].threat}+`, String(o.stats[4].attack), String(o.stats[4].health)]);
  fireEvent.click(screen.getByRole('button', { name: /^Nefarian/ }));
  expect(screen.getByText('Nefarian in combat')).toBeTruthy();
 });

 it('lays the whole table out on the last step: the player’s hero, both parties, the Overlord and the rules chosen', () => {
  const { container } = render(<CampaignSetup onStart={() => {}} onCancel={() => {}}/>); next(); next(); next();
  const you = container.querySelector('.setup-summary-you')!;
  expect(you.textContent).toContain(`You play${name(DEFAULT_SETUP.roster[0])}`);
  for (const side of ['horde', 'alliance']) expect([...container.querySelectorAll<HTMLImageElement>(`.setup-summary-side.${side} img`)].map(i => i.alt)).toEqual(DEFAULT_SETUP.roster.filter(id => character(p, id).faction === side).map(name));
  expect(container.querySelectorAll('.setup-summary-faces img.yours')).toHaveLength(1);
  expect(container.querySelector('.setup-summary-boss')!.textContent).toContain(p.overlords.find(o => o.id === DEFAULT_SETUP.overlord)!.name);
  expect([...container.querySelectorAll('.setup-variant-summary > span')].map(s => s.textContent)).toEqual(['Ends: final battle after turn 30', 'PvP: standard']);
  // The rules chosen stay beside the tabs on every tab.
  fireEvent.click(screen.getByRole('tab', { name: 'Shuffle' }));
  expect(container.querySelector('.setup-variant-summary')).toBeTruthy();
 });

 it('names the other rules and the player who holds every hero', () => {
  const { container } = render(<CampaignSetup onStart={() => {}} onCancel={() => {}}/>);
  fireEvent.click(screen.getByRole('radio', { name: /^Every hero/ })); fireEvent.click(screen.getByRole('radio', { name: /^Defeat the Overlord/ })); fireEvent.click(screen.getByRole('checkbox', { name: /^Deadly PvP/ }));
  next(); next(); next();
  expect(container.querySelector('.setup-summary-you')!.textContent).toContain('All 6 heroes');
  expect(container.querySelectorAll('.setup-summary-faces img.yours')).toHaveLength(0);
  expect([...container.querySelectorAll('.setup-variant-summary > span')].map(s => s.textContent)).toEqual(['Ends: when the Overlord falls', 'PvP: Deadly PvP']);
 });
});

describe('the welcome page', () => {
 it('distinguishes later laps and a finished campaign in the resume preview', () => {
  const state = view(createGame(p, {...DEFAULT_SETUP, overlord:'nefarian'}));
  const hero = state.heroes.at(-1)!;
  const props = {onSetup:vi.fn(), onRules:vi.fn(), onSaves:vi.fn(), onResume:vi.fn()};
  const page = render(<Welcome {...props} resume={{state:{...state, lap:2, turn:8, faction:'alliance'}, hero}}/>);
  expect(screen.getByText('Turn 8 · Lap 2 · Alliance · Nefarian')).toBeTruthy();
  expect(screen.getByText(/^Artumnis · Level 1/)).toBeTruthy();
  page.rerender(<Welcome {...props} resume={{state:{...state, phase:'finished', winner:'horde'}, hero}}/>);
  expect(screen.getByText('Turn 1 · Horde won · Nefarian')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', {name:'Resume campaign'}));
  expect(props.onResume).toHaveBeenCalledTimes(1);
 });

 it('starts the standard table with the selected hero and assigns only the other seats to AI', () => {
  const start = vi.fn();
  render(<Welcome onSetup={vi.fn()} onRules={vi.fn()} onSaves={vi.fn()} onStart={start}/>);
  const previous = screen.getByRole('button', { name: 'Previous hero' });
  fireEvent.click(previous);
  const lead = DEFAULT_SETUP.roster.at(-1)!;
  expect(screen.getByText(name(lead))).toBeTruthy();
  fireEvent.keyDown(previous, { key:'ArrowRight' });
  expect(screen.getByText(name(DEFAULT_SETUP.roster[0]))).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Next hero' }));
  fireEvent.click(screen.getByRole('button', { name: 'Quick start' }));
  const [setup, hero, bots] = start.mock.calls[0];
  expect(setup.variants.overlordOnly).toBe(false);
  expect(setup.seed).toBeGreaterThan(0);
  expect(hero).toBe(DEFAULT_SETUP.roster[1]);
  expect(bots).toEqual(DEFAULT_SETUP.roster.filter(id => id !== hero));
 });
 it('says what setting up asks, names the Overlords of the box and shows everyone in it', () => {
  const { container } = render(<Welcome onSetup={() => {}} onRules={() => {}} onSaves={() => {}}/>);
  fireEvent.click(screen.getByRole('button', { name: 'How to play' }));
  expect(within(screen.getByRole('list', { name: 'Setting up a campaign' })).getAllByRole('listitem').map(li => li.querySelector('strong')!.textContent)).toEqual(['Set the table', 'Gather your party', 'Choose the Overlord']);
  expect(screen.getByText(/^Lord Kazzak, Nefarian or Kel’Thuzad: the first faction to defeat him wins\.$/)).toBeTruthy();
  for (const side of ['horde', 'alliance']) expect(container.querySelectorAll(`.welcome-cast > .${side} img`)).toHaveLength(p.characters.filter(c => c.faction === side).length);
  expect(container.querySelector('.welcome-count')!.textContent).toBe('16 characters · 9 classes · 3 Overlords · 30 turns');
 });

 it('begins the setup, opens the rules and opens the saved games', () => {
  const setup = vi.fn(), rules = vi.fn(), saves = vi.fn();
  render(<Welcome onSetup={setup} onRules={rules} onSaves={saves}/>);
  fireEvent.click(screen.getByRole('button', { name: /^Set up a campaign/ }));
  fireEvent.click(screen.getByRole('button', { name: 'How to play' }));
  fireEvent.click(screen.getByRole('button', { name: 'Read the rules' })); fireEvent.click(screen.getByRole('button', { name: 'Open a saved game' }));
  expect([setup, rules, saves].map(f => f.mock.calls.length)).toEqual([1, 1, 1]);
 });

 it('opens on the title screen with campaign, save and guide shortcuts', () => {
  render(<Campaign/>);
  expect(screen.getByRole('heading', { name: 'Lordaeron' })).toBeTruthy();
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(screen.queryByRole('button', { name: 'Management' })).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: /^Set up a campaign/ }));
  expect(screen.getByRole('dialog', { name: 'New campaign' })).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Close' }));
  fireEvent.click(screen.getByRole('button', { name: 'Open a saved game' }));
  expect(screen.getByRole('dialog', { name: 'Your game' })).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Close' }));
  fireEvent.click(screen.getByRole('button', { name: 'How to play' }));
  fireEvent.click(screen.getByRole('button', { name: 'Read the rules' }));
  expect(screen.queryByRole('navigation', { name: 'Play' })).toBeNull();
 });
});
