// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import Campaign from '../src/Campaign';
import { audio } from '../src/campaign/audio';
import CampaignSetup from '../src/campaign/CampaignSetup';
import { BOTS_KEY, loadBots } from '../src/campaign/saves';
import { BASE_PACK as p, DEFAULT_SETUP } from '../src/data/base';
import { character } from '../src/rules/common';
import type { Command } from '../src/rules/model';
import { newSession } from '../src/rules/session';

/**
 * A whole faction for the player (21 Nov 2026). The request: "add an option at the start of the game for the player to control
 * all the characters of one faction." The wizard asked one thing, AI companions or not: one hero with five bots, or all six
 * heroes with none. Between them is the game most people play alone: one side of the war, against the other.
 */
const planner = vi.hoisted(() => ({ plan: vi.fn(), counsel: vi.fn(), dispose: vi.fn() }));
vi.mock('../src/ai/client', () => ({ PlannerClient: class { plan = planner.plan; counsel = planner.counsel; dispose = planner.dispose; } }));

const ROSTER = DEFAULT_SETUP.roster, HORDE = ROSTER.filter(id => character(p, id).faction === 'horde'), ALLIANCE = ROSTER.filter(id => character(p, id).faction === 'alliance');
beforeEach(() => {
 localStorage.clear(); planner.plan.mockReset(); planner.counsel.mockReset(); planner.dispose.mockReset();
 window.scrollTo = vi.fn(); HTMLElement.prototype.scrollIntoView = vi.fn();
 vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} });
 HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open', ''); };
 HTMLDialogElement.prototype.close = function () { this.removeAttribute('open'); };
 vi.spyOn(audio, 'play').mockResolvedValue(undefined); vi.spyOn(audio, 'stinger').mockImplementation(() => {}); vi.spyOn(audio, 'cue').mockImplementation(() => {});
});
afterEach(() => { cleanup(); vi.useRealTimers(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

const next = () => fireEvent.click(screen.getByRole('button', { name: /^Continue/ }));
const begin = () => fireEvent.click(screen.getByRole('button', { name: /^Begin campaign/ }));
const control = () => screen.getByRole('radiogroup', { name: 'Who controls the heroes' });
const choose = (title: RegExp) => fireEvent.click(within(control()).getByRole('radio', { name: title }));
const side = (name: string) => fireEvent.click(within(screen.getByRole('radiogroup', { name: 'Your faction' })).getByRole('radio', { name }));
const step = (label: string) => within(screen.getByRole('navigation', { name: 'Setup steps' })).getByRole('button', { name: new RegExp(label) });
const note = () => document.querySelector('.setup-control-note')!.textContent;

describe('who controls the heroes', () => {
 it('is one of three: one hero, one faction, every hero', () => {
  render(<CampaignSetup onStart={() => {}} onCancel={() => {}}/>);
  const options = within(control()).getAllByRole('radio');
  expect(options.map(o => o.textContent)).toEqual(['One heroAI companions', 'One factionAI opponents', 'Every heroNo AI']);
  // One hero with AI companions is how a campaign has always begun.
  expect(options.map(o => o.getAttribute('aria-checked'))).toEqual(['true', 'false', 'false']);
  expect(note()).toBe('You control one hero. AI plays your 2 companions and the opposing faction.');
  expect(screen.queryByRole('radiogroup', { name: 'Your faction' })).toBeNull();
  // The switch it replaces is gone.
  expect(screen.queryByRole('checkbox', { name: /AI companions/ })).toBeNull();
 });

 it('shows on each choice which of the party would be the player’s', () => {
  render(<CampaignSetup onStart={() => {}} onCancel={() => {}}/>);
  const ai = (title: RegExp) => [...within(control()).getByRole('radio', { name: title }).querySelectorAll('img.ai')].map(img => img.getAttribute('src'));
  const faces = (ids: string[]) => ids.map(id => `/assets/portraits/${id}.webp`);
  expect(within(control()).getByRole('radio', { name: /^One hero/ }).querySelectorAll('img')).toHaveLength(6);
  expect(ai(/^One hero/)).toEqual(faces(ROSTER.slice(1)));
  expect(ai(/^One faction/)).toEqual(faces(ALLIANCE));
  expect(ai(/^Every hero/)).toEqual([]);
  // The other faction, and the smaller table.
  choose(/^One faction/); side('Alliance');
  expect(ai(/^One faction/)).toEqual(faces(HORDE));
  fireEvent.click(screen.getByRole('button', { name: /^4 characters/ }));
  expect(ai(/^One faction/)).toHaveLength(2);
  expect(ai(/^One hero/)).toHaveLength(3);
 });

 it('with one faction, asks which: the Horde first, the Alliance at a click', () => {
  render(<CampaignSetup onStart={() => {}} onCancel={() => {}}/>);
  choose(/^One faction/);
  expect(within(control()).getAllByRole('radio').map(o => o.getAttribute('aria-checked'))).toEqual(['false', 'true', 'false']);
  expect(note()).toBe('You control all 3 heroes of the Horde. AI plays the Alliance.');
  const sides = within(screen.getByRole('radiogroup', { name: 'Your faction' })).getAllByRole('radio');
  expect(sides.map(o => [o.textContent, o.getAttribute('aria-checked')])).toEqual([['Horde', 'true'], ['Alliance', 'false']]);
  expect(step('Table').textContent).toContain('6 characters · you lead the Horde');
  side('Alliance');
  expect(note()).toBe('You control all 3 heroes of the Alliance. AI plays the Horde.');
  expect(step('Table').textContent).toContain('6 characters · you lead the Alliance');
  // On the smaller table a faction is two heroes, and a lone hero has one companion.
  fireEvent.click(screen.getByRole('button', { name: /^4 characters/ }));
  expect(note()).toBe('You control all 2 heroes of the Alliance. AI plays the Horde.');
  choose(/^One hero/);
  expect(note()).toBe('You control one hero. AI plays your companion and the opposing faction.');
  expect(screen.queryByRole('radiogroup', { name: 'Your faction' })).toBeNull();
  choose(/^Every hero/);
  expect(note()).toBe('You play all 4 heroes of both factions on this device. No AI.');
  expect(step('Table').textContent).toContain('4 characters · one device');
 });
});

describe('a faction of one’s own, through the wizard', () => {
 it('marks every hero of that faction as the player’s where the characters are chosen', () => {
  const { container } = render(<CampaignSetup onStart={() => {}} onCancel={() => {}}/>);
  choose(/^One faction/); next();
  const yours = () => [...container.querySelectorAll('.draft-factions button.yours')].map(b => b.querySelector('strong')!.textContent);
  expect(yours()).toEqual(HORDE.map(id => character(p, id).name).sort((a, b) => p.characters.findIndex(c => c.name === a) - p.characters.findIndex(c => c.name === b)));
  expect(container.querySelectorAll('.draft-you')).toHaveLength(3);
  // There is no one character to name: the faction is named instead, and can still be changed here.
  expect(screen.queryByRole('combobox', { name: 'Your character' })).toBeNull();
  const picker = screen.getByRole('combobox', { name: 'Your faction' }) as HTMLSelectElement;
  expect(picker.value).toBe('horde');
  expect(container.querySelector('.setup-you-crest .faction-crest')!.className).toContain('horde');
  fireEvent.change(picker, { target: { value: 'alliance' } });
  expect(yours().sort()).toEqual(ALLIANCE.map(id => character(p, id).name).sort());
  expect(container.querySelector('.setup-you-crest .faction-crest')!.className).toContain('alliance');
  // A hero swapped in is the player's as soon as he is chosen.
  const out = character(p, ALLIANCE[0]), swap = p.characters.find(c => c.faction === 'alliance' && !ROSTER.includes(c.id) && !ROSTER.some(id => id !== out.id && character(p, id).classId === c.classId))!;
  fireEvent.click(screen.getByRole('button', { name: new RegExp(`^${out.name}`) })); fireEvent.click(screen.getByRole('button', { name: new RegExp(`^${swap.name}`) }));
  expect(yours()).toContain(swap.name);
  expect(yours()).not.toContain(out.name);
 });

 it('says on the last page whose the factions are', () => {
  const { container } = render(<CampaignSetup onStart={() => {}} onCancel={() => {}}/>);
  choose(/^One faction/); side('Alliance'); next(); next(); next();
  const you = container.querySelector('.setup-summary-you')!;
  expect(you.textContent).toBe('You playThe AllianceAll 3 heroes · AI plays the Horde');
  expect(you.querySelector('.faction-crest')!.className).toContain('alliance');
  expect([...container.querySelectorAll('.setup-summary-faces img.yours')].map(img => img.getAttribute('alt'))).toEqual(ALLIANCE.map(id => character(p, id).name));
  // The Horde moves first: with the Alliance, the first turn is the AI's.
  expect(container.querySelector('.setup-stage-heading p')!.textContent).toBe('The first turn belongs to Horde, played by the AI; yours follows. Review your table, then begin when you’re ready.');
 });

 it('says "your first turn" when the player’s faction moves first', () => {
  const { container } = render(<CampaignSetup onStart={() => {}} onCancel={() => {}}/>);
  choose(/^One faction/); next(); next(); next();
  expect(container.querySelector('.setup-summary-you')!.textContent).toBe('You playThe HordeAll 3 heroes · AI plays the Alliance');
  expect(container.querySelector('.setup-stage-heading p')!.textContent).toBe('Your first turn belongs to Horde. Review your table, then begin when you’re ready.');
 });

 it('follows the actual hero and control mode when explaining who plays the opening turn', () => {
  const { container } = render(<CampaignSetup onStart={() => {}} onCancel={() => {}}/>);
  const opening = () => container.querySelector('.setup-stage-heading p')!.textContent;
  next();
  fireEvent.change(screen.getByRole('combobox', { name: 'Your character' }), { target: { value: ALLIANCE[0] } });
  next(); next();
  expect(opening()).toContain('played by the AI');
  fireEvent.click(step('Characters'));
  fireEvent.change(screen.getByRole('combobox', { name: 'Your character' }), { target: { value: HORDE[0] } });
  next(); next();
  expect(opening()).toContain('Your first turn belongs to Horde');
  fireEvent.click(step('Table'));
  choose(/^One faction/); side('Alliance'); choose(/^Every hero/);
  next(); next(); next();
  expect(opening()).toContain('Your first turn belongs to Horde');
 });

 it('begins the campaign with the opposing faction for the AI, and the table open on the faction’s first hero', () => {
  const cases: [string, () => void, string, string[]][] = [
   ['the Horde', () => { choose(/^One faction/); }, HORDE[0], ALLIANCE],
   ['the Alliance', () => { choose(/^One faction/); side('Alliance'); }, ALLIANCE[0], HORDE],
   ['one hero', () => {}, ROSTER[0], ROSTER.slice(1)],
   ['every hero', () => { choose(/^Every hero/); }, ROSTER[0], []],
  ];
  for (const [, set, human, bots] of cases) {
   const start = vi.fn(); render(<CampaignSetup onStart={start} onCancel={() => {}}/>);
   set(); next(); next(); next(); begin();
   expect(start).toHaveBeenCalledWith(expect.objectContaining({ roster: ROSTER }), human, bots);
   cleanup();
  }
 });

 it('on the smaller table, hands the AI the two heroes of the other faction', () => {
  const start = vi.fn(); render(<CampaignSetup onStart={start} onCancel={() => {}}/>);
  fireEvent.click(screen.getByRole('button', { name: /^4 characters/ })); choose(/^One faction/); side('Alliance'); next(); next(); next(); begin();
  const [setup, human, bots] = start.mock.calls[0];
  expect(setup.roster).toHaveLength(4);
  expect(character(p, human).faction).toBe('alliance');
  expect(bots).toEqual(setup.roster.filter((id: string) => character(p, id).faction === 'horde'));
  expect(bots).toHaveLength(2);
 });
});

describe('at the table, with a faction of one’s own', () => {
 const open = async () => { vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] }); await act(async () => { render(<Campaign />); }); };
 const wait = async (ms: number) => { for (let t = 0; t < ms; t += 100) await act(async () => { await vi.advanceTimersByTimeAsync(100); }); };
 const launch = async (set: () => void) => {
  // The table as a player has it: without the staged pace, and with the bots playing by themselves.
  localStorage.setItem('lordaeron-pace-v1', 'off'); localStorage.setItem('lordaeron-bots-auto-v1', 'on');
  planner.plan.mockResolvedValue(undefined); planner.counsel.mockResolvedValue([]);
  await open();
  fireEvent.click(screen.getByRole('button', { name: 'Set up a campaign' }));
  set(); next(); next(); next();
  await act(async () => { begin(); });
  await wait(600);
 };

 it('the AI plays the opposing faction and nothing else', async () => {
  await launch(() => { choose(/^One faction/); });
  expect(JSON.parse(localStorage.getItem(BOTS_KEY)!)).toEqual(ALLIANCE);
  expect(loadBots(ROSTER)).toEqual(ALLIANCE);
  // The Horde moves first and is the player's: the planner is not asked for a move, and no ally waits to agree a plan.
  expect(planner.plan).not.toHaveBeenCalled();
  expect(planner.counsel).not.toHaveBeenCalled();
  expect(screen.queryByRole('dialog', { name: 'Party plan' })).toBeNull();
  expect(screen.queryByRole('button', { name: /Party plan/ })).toBeNull();
 });

 it('with the Alliance, the Horde’s first turn is the AI’s', async () => {
  await launch(() => { choose(/^One faction/); side('Alliance'); });
  expect(JSON.parse(localStorage.getItem(BOTS_KEY)!)).toEqual(HORDE);
  await wait(1500);
  expect(planner.plan).toHaveBeenCalled();
  // What it is asked for is a move of a Horde hero; the player's faction agrees no plan with anyone.
  const [, legal, , options] = planner.plan.mock.calls.at(-1)!;
  expect(legal.length).toBeGreaterThan(0);
  for (const c of legal) if ('hero' in c) expect(HORDE).toContain(c.hero);
  expect(options.orders ?? {}).toEqual({});
  // The planner is told which heroes it does not steer: the whole Alliance.
  expect([...options.independent].sort()).toEqual([...ALLIANCE].sort());
  expect(screen.queryByRole('dialog', { name: 'Party plan' })).toBeNull();
 });

 it('one hero still begins with five bots, and every hero with none', async () => {
  await launch(() => {});
  expect(JSON.parse(localStorage.getItem(BOTS_KEY)!)).toEqual(ROSTER.slice(1));
  cleanup(); localStorage.clear();
  await launch(() => { choose(/^Every hero/); });
  expect(JSON.parse(localStorage.getItem(BOTS_KEY)!)).toEqual([]);
 });
});

describe('playing several characters of one’s own', () => {
 const pass = (hero: string): Command => ({ type: 'travel', hero, path: [] });
 /** The Horde is the player's and on turn; the characters named have passed both their actions. */
 const seat = (spent: string[], bots = ALLIANCE) => {
  localStorage.setItem('lordaeron-base-save-v7', JSON.stringify({ ...newSession(p, DEFAULT_SETUP), commands: spent.flatMap(id => [pass(id), pass(id)]) }));
  localStorage.setItem(BOTS_KEY, JSON.stringify(bots)); localStorage.setItem('lordaeron-pace-v1', 'off');
 };
 const guidance = () => screen.getByRole('region', { name: 'Next campaign step' });
 const first = (id: string) => character(p, id).name.split(' ')[0];

 it('offers the next one as soon as one has used both actions', async () => {
  seat([HORDE[0]]);
  await act(async () => { render(<Campaign />); });
  expect(guidance().textContent).toContain(`${first(HORDE[0])} has finished both actions`);
  expect(guidance().textContent).toContain(`${first(HORDE[1])} and ${first(HORDE[2])} still have actions.`);
  // One click, where the panel used to send the player to Party controls to find his next character.
  expect(within(guidance()).queryByRole('button', { name: /Party controls/ })).toBeNull();
  await act(async () => { fireEvent.click(within(guidance()).getByRole('button', { name: `Play ${first(HORDE[1])}` })); });
  expect(screen.queryByRole('region', { name: 'Next campaign step' })).toBeNull();
  // The seats beside the actions (tests/party-switch.test.tsx) show that character in hand, with both its actions.
  expect(document.querySelector('.table-action-footer .party-seat[aria-pressed="true"]')!.getAttribute('aria-label')).toMatch(new RegExp(`^${first(HORDE[1])}: in .+, 2 of 2 actions remaining$`));
 });

 it('names the last one alone, and then the equipment', async () => {
  seat([HORDE[0], HORDE[1]]);
  await act(async () => { render(<Campaign />); });
  expect(guidance().textContent).toContain(`${first(HORDE[2])} still has actions.`);
  expect(within(guidance()).getByRole('button', { name: `Play ${first(HORDE[2])}` })).toBeTruthy();
  cleanup(); localStorage.clear(); seat(HORDE);
  await act(async () => { render(<Campaign />); });
  expect(guidance().textContent).toContain('Your party is ready for equipment management.');
  expect(within(guidance()).getByRole('button', { name: /Manage equipment/ })).toBeTruthy();
 });

 it('leaves one hero among AI allies as it was: the allies are not his to play', async () => {
  seat([HORDE[0]], ROSTER.slice(1));
  await act(async () => { render(<Campaign />); });
  expect(within(guidance()).queryByRole('button', { name: /^Play / })).toBeNull();
  expect(guidance().textContent).not.toContain('still have actions');
 });
});
