// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import Campaign from '../src/Campaign';
import { audio } from '../src/campaign/audio';
import { BOTS_KEY } from '../src/campaign/saves';
import { BASE_PACK as p, DEFAULT_SETUP } from '../src/data/base';
import { character, faction, hero } from '../src/rules/common';
import { apply, createGame } from '../src/rules/game';
import { legalActions } from '../src/rules/legal';
import type { Command, State } from '../src/rules/model';
import { newSession } from '../src/rules/session';

/**
 * One action at a time, by whichever of his characters the player chooses (25 Nov 2026). The report: "When no bot plays in my
 * team and I decide for all my characters, the actions have to be separable. I move one region and want to bring another
 * character to the same region so that we can challenge together, and it does not let me: it waits until I finish both
 * actions. It has to go one action at a time, and then I can change my characters: who goes where and does what."
 *
 * The rules always allowed it. The table offered the next character only once the one in hand had spent both actions.
 */
const planner = vi.hoisted(() => ({ plan: vi.fn(), counsel: vi.fn(), dispose: vi.fn() }));
vi.mock('../src/ai/client', () => ({ PlannerClient: class { plan = planner.plan; counsel = planner.counsel; dispose = planner.dispose; } }));
beforeEach(() => {
 localStorage.clear(); planner.plan.mockReset(); planner.counsel.mockReset(); planner.dispose.mockReset();
 window.scrollTo = vi.fn(); HTMLElement.prototype.scrollIntoView = vi.fn();
 vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} unobserve() {} });
 HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open', ''); };
 HTMLDialogElement.prototype.close = function () { this.removeAttribute('open'); };
 vi.spyOn(audio, 'play').mockResolvedValue(undefined); vi.spyOn(audio, 'stinger').mockImplementation(() => {}); vi.spyOn(audio, 'cue').mockImplementation(() => {});
});
afterEach(() => { cleanup(); vi.useRealTimers(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

const ROSTER = DEFAULT_SETUP.roster, HORDE = ROSTER.filter(id => character(p, id).faction === 'horde'), ALLIANCE = ROSTER.filter(id => character(p, id).faction === 'alliance');
const [FIRST, SECOND, THIRD] = HORDE, first = (id: string) => character(p, id).name.split(' ')[0];
/** A quest creature of the Horde one region from where its characters start, and the one Travel action that reaches it. */
function nearby() {
 const s = createGame(p, DEFAULT_SETUP);
 const step = legalActions(p, s).find((c): c is Extract<Command, { type: 'travel' }> => c.type === 'travel' && c.hero === FIRST && c.path.length === 1 && s.enemies.some(e => e.region === c.path[0] && e.faction === 'horde' && e.color !== 'blue'))!;
 return { s, region: step.path[0] };
}
const walk = (who: string, region: string): Command => ({ type: 'travel', hero: who, path: [region] });
/** The campaign opened with these commands played, the Horde the player's and the Alliance the bots'. */
async function open(commands: Command[], bots = ALLIANCE) {
 localStorage.setItem('lordaeron-base-save-v7', JSON.stringify({ ...newSession(p, DEFAULT_SETUP), commands }));
 localStorage.setItem(BOTS_KEY, JSON.stringify(bots)); localStorage.setItem('lordaeron-pace-v1', 'off'); localStorage.setItem('lordaeron-bots-auto-v1', 'off');
 await act(async () => { render(<Campaign />); });
}
const seats = () => [...document.querySelectorAll('.party-seat')].map(b => `${b.getAttribute('aria-label')}${b.getAttribute('aria-pressed') === 'true' ? ' *' : ''}`);
const seat = (id: string) => screen.getByRole('button', { name: new RegExp(`^${first(id)}: in `) });
const action = (name: string) => within(screen.getByRole('navigation', { name: /^Character actions/ })).getByRole('button', { name: new RegExp(`^${name}`) }) as HTMLButtonElement;

describe('the rules: the characters of the faction on turn act in any order, one action at a time', () => {
 it('one walks a region, another follows with its first action, and they challenge together with their second', () => {
  const { s, region } = nearby();
  let next: State = apply(p, s, walk(FIRST, region));
  expect(hero(next, FIRST)).toMatchObject({ location: region, actions: 1 });
  // The second character acts before the first has spent its second action.
  next = apply(p, next, walk(SECOND, region));
  expect(hero(next, SECOND)).toMatchObject({ location: region, actions: 1 });
  const together = legalActions(p, next).filter((c): c is Extract<Command, { type: 'challenge' }> => c.type === 'challenge' && c.hero === SECOND && c.allies.includes(FIRST));
  expect(together.length).toBeGreaterThan(0);
  const fought = apply(p, next, together[0]);
  expect(fought.phase).toBe('combat');
  expect(fought.battle!.participants.slice().sort()).toEqual([FIRST, SECOND].sort());
 });
});

describe('the player’s characters of the faction on turn, beside the actions', () => {
 it('stand there from the first action, each with where it is and what it has left', async () => {
  await open([]);
  const brill = p.regions.find(r => r.id === hero(createGame(p, DEFAULT_SETUP), FIRST).location)!.name;
  expect(screen.getByRole('navigation', { name: 'Your characters this turn: choose who acts next' })).toBeTruthy();
  expect(seats()).toEqual([`${first(FIRST)}: in ${brill}, 2 of 2 actions remaining *`, `${first(SECOND)}: in ${brill}, 2 of 2 actions remaining`, `${first(THIRD)}: in ${brill}, 2 of 2 actions remaining`]);
  // The place it took the room of is said in it.
  expect(document.querySelector('.party-switch-now')?.textContent).toBe(`${first(FIRST)} · ${brill}N`);
  expect(document.querySelector('.current-location')).toBeNull();
 });

 it('let another character act while the one in hand still has an action', async () => {
  const { region } = nearby(), there = p.regions.find(r => r.id === region)!.name;
  await open([walk(FIRST, region)]);
  // The first character has one action left. It used to stay in hand until that was spent too: nothing offered the others.
  expect(seats()[0]).toBe(`${first(FIRST)}: in ${there}, 1 of 2 actions remaining *`);
  await act(async () => { fireEvent.click(seat(SECOND)); });
  expect(seats().map(v => v.endsWith('*'))).toEqual([false, true, false]);
  expect(document.querySelector('.party-switch-now')?.textContent).toContain(`${first(SECOND)} · `);
  // Its own actions are on offer: it can walk, and nothing waits for the first character.
  expect(action('Travel').disabled).toBe(false);
  expect(seats()[1]).toContain('2 of 2 actions remaining');
 });

 it('bring the second character to the first: the Challenge then offers the first as an ally', async () => {
  const { region } = nearby();
  await open([walk(FIRST, region), walk(SECOND, region)]);
  await act(async () => { fireEvent.click(seat(SECOND)); });
  expect(action('Challenge').disabled).toBe(false);
  await act(async () => { fireEvent.click(action('Challenge')); });
  const invite = within(screen.getByRole('dialog')).getByRole('button', { name: `Invite ${first(FIRST)}` }) as HTMLButtonElement;
  expect(invite.disabled).toBe(false);
  expect(invite.textContent).toContain('can join · 1 action left');
  await act(async () => { fireEvent.click(invite); });
  expect(invite.getAttribute('aria-pressed')).toBe('true');
 });

 it('N goes to the next of them that still has an action, and passes over one that has none', async () => {
  const { region } = nearby(), pass = (id: string): Command => ({ type: 'travel', hero: id, path: [] });
  await open([walk(FIRST, region), pass(SECOND), pass(SECOND)]);
  expect(seats().map(v => v.endsWith('*'))).toEqual([true, false, false]);
  expect(seats()[1]).toContain('0 of 2 actions remaining');
  await act(async () => { fireEvent.keyDown(document.body, { key: 'n' }); });
  // The second character has spent both: the third is next.
  expect(seats().map(v => v.endsWith('*'))).toEqual([false, false, true]);
  await act(async () => { fireEvent.keyDown(document.body, { key: 'n' }); });
  expect(seats().map(v => v.endsWith('*'))).toEqual([true, false, false]);
  // A character with nothing left can still be looked at.
  await act(async () => { fireEvent.click(seat(SECOND)); });
  expect(seats().map(v => v.endsWith('*'))).toEqual([false, true, false]);
  expect(seat(SECOND).className).toContain('spent');
 });

 it('are not shown to a player with one character: the place says where that character is, as before', async () => {
  await open([], ROSTER.filter(id => id !== FIRST));
  expect(document.querySelector('.party-switch')).toBeNull();
  expect(document.querySelector('.current-location')?.textContent).toContain('2 of 2 actions remaining');
 });

 it('are the characters of whichever faction is on turn, for a player who plays both', async () => {
  const s = createGame(p, DEFAULT_SETUP), commands: Command[] = [];
  // Every character of the Horde passes; the turn goes to the Alliance.
  let now: State = s;
  for (let i = 0; i < 60 && now.faction === 'horde'; i++) { const legal = legalActions(p, now), c = legal.find(c => c.type === 'travel' && !c.path.length) ?? legal.find(c => c.type === 'endManagement') ?? legal.find(c => c.type === 'event-choice' && c.choice.mode === 'skip') ?? legal[0]; now = apply(p, now, c); commands.push(c); }
  expect(now.faction).toBe('alliance'); expect(now.phase).toBe('actions');
  await open(commands, []);
  expect(seats().map(v => v.split(':')[0])).toEqual(ALLIANCE.map(first));
  for (const id of ALLIANCE) expect(faction(p, id)).toBe('alliance');
 });
});
