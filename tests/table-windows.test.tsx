// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import Campaign from '../src/Campaign';
import { audio } from '../src/campaign/audio';
import Combat from '../src/campaign/Combat';
import { bookkeepingStep } from '../src/campaign/combat-flow';
import { divisionWords, hitDivision, limitNote } from '../src/campaign/hit-choices';
import { BOTS_KEY } from '../src/campaign/saves';
import WorldDecision from '../src/campaign/WorldDecision';
import { BASE_PACK as p, DEFAULT_SETUP } from '../src/data/base';
import { beginBattle, chooseAttacker } from '../src/rules/combat';
import { faction } from '../src/rules/common';
import { apply, createGame } from '../src/rules/game';
import { combinations, hitDivisions, legalActions } from '../src/rules/legal';
import type { Color, Command, State } from '../src/rules/model';
import { newSession } from '../src/rules/session';
import { view } from '../src/rules/view';

/**
 * Windows that stand between the player and the table (25 Nov 2026). The report: "For the player it matters that every extra
 * window of an Event can be minimized, so that the map is seen. And the same for the dice: it labels them strangely where
 * attrition is concerned, I just click through. Against Nefarian, when hits go from damage to attrition, it writes out some dice."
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

type Tokens = Extract<Command, { type: 'tokens' }>;
/** The warrior has rolled against Nefarian and is about to place his hits; a hit is 7 or more. */
function against(rolled: [Color, number][]) {
 const s = createGame(p, { ...DEFAULT_SETUP, overlord: 'nefarian' }), id = s.heroes[0].id;
 beginBattle(s, 'pve', [id], [], 'horde', s.heroes[0].location); chooseAttacker(p, s, id);
 s.battle!.boss = s.overlord.id; s.battle!.enemies = [];
 const a = s.battle!.active!; a.threat = 7; a.attrition = 0; a.armor = 0;
 a.dice = rolled.map(([color, value], id) => ({ id, color, value, removed: false, spotted: false, rerolled: false }));
 s.battle!.stage = 'tokens';
 return s;
}
const placings = (s: State) => legalActions(p, s).filter((c): c is Tokens => c.type === 'tokens');
const boxes = (s: State, c: Command) => { const next = apply(p, s, c); return JSON.stringify(next.battle!.boxes[faction(p, s.heroes[0].id)]); };
/** The roll of the report's picture: three ranged hits and one melee hit, and a single 8 among them. */
const REPORTED: [Color, number][] = [['red', 5], ['blue', 2], ['blue', 7], ['red', 1], ['red', 3], ['red', 7], ['green', 8], ['green', 8], ['green', 8], ['blue', 8], ['blue', 7]];

describe('hits that Nefarian turns into attrition', () => {
 it('are offered as the ways to divide them, not as the choices of dice', () => {
  const s = against(REPORTED), offered = placings(s);
  // Four hits and one 8: three hits are given up. There were four buttons, one for each choice of three dice, and choosing
  // one blue 7 or the other did the same thing.
  expect(offered.map(c => c.toAttrition)).toEqual([[2, 5, 10], [2, 9, 10]]);
  expect(offered.map(c => divisionWords(hitDivision(s.battle!.active, c)!))).toEqual([
   { label: '1 ranged hit strikes', detail: '2 ranged + 1 melee hits become attrition' },
   { label: '1 melee hit strikes', detail: '3 ranged hits become attrition' },
  ]);
  expect(new Set(offered.map(c => boxes(s, c))).size).toBe(2);
 });

 it('leave out nothing the rules allow: every choice of dice ends as one of the offered divisions', () => {
  const rolls: [Color, number][][] = [REPORTED, [['blue', 8], ['red', 7], ['red', 7], ['blue', 7]], [['red', 8], ['red', 8], ['blue', 7], ['blue', 7], ['red', 7]], [['blue', 7], ['red', 7]], [['red', 8], ['blue', 7]]];
  for (const rolled of rolls) {
   const s = against(rolled), a = s.battle!.active!, offered = placings(s), ends = new Set(offered.map(c => boxes(s, c)));
   const hits = a.dice.filter(d => d.color !== 'green' && d.value >= a.threat), eights = a.dice.filter(d => d.color !== 'green' && d.value === 8).length;
   expect(ends.size).toBe(offered.length);
   for (const dice of combinations(hits.map(d => d.id), hits.length - eights, 500)) expect(ends.has(boxes(s, { type: 'tokens', toAttrition: dice }))).toBe(true);
  }
 });

 it('give up the lowest dice of each kind, and count a die by the box its hit goes to', () => {
  const hit = (id: number, color: Color, value: number, hitBox?: 'damage' | 'defense') => ({ id, color, value, ...(hitBox ? { hitBox } : {}) });
  expect(hitDivisions([hit(0, 'blue', 8), hit(1, 'blue', 7), hit(2, 'red', 7)], 2)).toEqual([[1, 2], [0, 1]]);
  // A blue die whose hit a power sends to the Defense box is a melee hit.
  expect(hitDivisions([hit(0, 'blue', 7, 'defense'), hit(1, 'red', 8), hit(2, 'blue', 7)], 1)).toEqual([[0], [2]]);
  expect(hitDivisions([hit(0, 'blue', 7), hit(1, 'blue', 7)], 2)).toEqual([[0, 1]]);
 });

 it('with one way to divide them need no choice: the step goes on by itself, and still says why', () => {
  // No 8: every hit becomes attrition.
  const s = against([['blue', 7], ['red', 7], ['blue', 2]]), offered = placings(s);
  expect(offered).toEqual([{ type: 'tokens', toAttrition: [0, 1] }]);
  expect(bookkeepingStep(view(s), offered, legalActions(p, s), false)).toEqual(offered[0]);
  const d = hitDivision(s.battle!.active, offered[0])!;
  expect(divisionWords(d)).toEqual({ label: 'No hit strikes', detail: '1 ranged + 1 melee hits become attrition' });
  expect(limitNote(d, 'Nefarian', false)).toBe('Nefarian lets through one ranged or melee hit for each red or blue die showing 8: 0 of these 2. The other 2 become attrition, which strikes with the melee hits.');
  // Two blue hits and one 8: the same two dice either way.
  expect(placings(against([['blue', 8], ['blue', 7]])).map(c => c.toAttrition)).toEqual([[1]]);
 });

 it('are not divided at all when the 8s cover them, or against another opponent', () => {
  expect(placings(against([['blue', 8], ['red', 8], ['green', 7]]))).toEqual([{ type: 'tokens' }]);
  const s = against(REPORTED); s.battle!.boss = undefined;
  expect(placings(s)).toEqual([{ type: 'tokens' }]);
  expect(hitDivision(s.battle!.active, { type: 'tokens' })).toBeUndefined();
 });

 it('are named on the combat room’s buttons by what strikes, with the reason above them', () => {
  const s = against(REPORTED), send = vi.fn();
  render(<Combat state={view(s)} legal={legalActions(p, s)} send={send} busy={false} botReady={false} botStep={vi.fn()} auto={false} toggleBots={vi.fn()} />);
  const room = screen.getByRole('dialog', { name: 'Combat' });
  // "Bank successful hits · To attrition: #2, #5, #9", four times over.
  expect(room.textContent).not.toMatch(/To attrition: #|Bank successful hits/);
  expect(room.querySelector('.combat-phase-note p')?.textContent).toBe('Nefarian lets through one ranged or melee hit for each red or blue die showing 8: 1 of these 4. The other 3 become attrition, which strikes with the melee hits. Choose which hit strikes.');
  const buttons = [...room.querySelectorAll('button.combat-hit-division')];
  expect(buttons.map(b => b.textContent)).toEqual(['1 ranged hit strikes2 ranged + 1 melee hits become attrition', '1 melee hit strikes3 ranged hits become attrition']);
  // A chip for each hit that strikes, in its die's colour.
  expect(buttons.map(b => [...b.querySelectorAll('.hit-division-chips i')].map(i => i.className))).toEqual([['combat-die-chip blue'], ['combat-die-chip red']]);
  fireEvent.click(buttons[1]);
  expect(send).toHaveBeenCalledWith({ type: 'tokens', toAttrition: [2, 9, 10] });
  // No die is told to the player by the number it has inside the program.
  for (const die of room.querySelectorAll('.combat-d8')) expect(die.getAttribute('title')).not.toContain('#');
 });
});

const DIALOG_STEPS = ['professions', 'merchants', 'retrain', 'sell', 'horizons'];
/** A campaign in which everybody passes, up to the first Event that asks its question in a dialog. */
function untilAsked(seed = 3) {
 const setup = { ...DEFAULT_SETUP, seed }; let s = createGame(p, setup); const commands: Command[] = [];
 for (let i = 0; i < 3000; i++) {
  if (s.phase === 'event' && DIALOG_STEPS.includes(s.eventFlow?.steps[0]?.kind ?? '')) return { s, setup, commands };
  const legal = legalActions(p, s), c = legal.find(c => c.type === 'travel' && !c.path.length) ?? legal.find(c => c.type === 'endManagement') ?? legal.find(c => c.type === 'event-choice' && c.choice.mode === 'skip') ?? legal[0];
  if (!c) break; s = apply(p, s, c); commands.push(c);
 }
 throw new Error('no Event asked in a dialog');
}

describe('a decision asked in a dialog', () => {
 const dialog = (s: State, onMinimize?: () => void) => render(<WorldDecision state={view(s)} legal={legalActions(p, s)} send={vi.fn()} inspect={vi.fn()} botStep={() => {}} botReady={false} auto={false} toggleBots={() => {}} onMinimize={onMinimize} />);

 it('has a button that puts it away, and Escape does the same', () => {
  const { s } = untilAsked(), away = vi.fn();
  dialog(s, away);
  fireEvent.click(screen.getByRole('button', { name: 'Look at the table: put this decision away' }));
  expect(away).toHaveBeenCalledTimes(1);
  fireEvent.keyDown(document.body, { key: 'Escape' });
  expect(away).toHaveBeenCalledTimes(2);
  // A card opened over the dialog closes first: Escape is then the card's.
  const card = document.createElement('dialog'); card.setAttribute('open', ''); document.body.append(card);
  fireEvent.keyDown(document.body, { key: 'Escape' });
  expect(away).toHaveBeenCalledTimes(2);
  card.remove();
 });

 it('has no such button where nothing can put it away', () => {
  dialog(untilAsked().s);
  expect(screen.queryByRole('button', { name: /^Look at the table/ })).toBeNull();
 });

 it('in the campaign: is put away under a docked button, shows the table, and comes back', async () => {
  const { s, setup, commands } = untilAsked(), title = p.events.find(e => e.id === s.eventFlow!.event)!.name;
  localStorage.setItem('lordaeron-base-save-v7', JSON.stringify({ ...newSession(p, setup), commands }));
  localStorage.setItem(BOTS_KEY, '[]'); localStorage.setItem('lordaeron-pace-v1', 'off'); localStorage.setItem('lordaeron-bots-auto-v1', 'off');
  await act(async () => { render(<Campaign />); });
  const asked = () => screen.queryByRole('dialog', { name: title });
  expect(asked()).not.toBeNull();
  expect(document.querySelector('.world-docked')).toBeNull();
  await act(async () => { fireEvent.click(within(asked()!).getByRole('button', { name: /^Look at the table/ })); });
  // The dialog and the veil over the board are gone; the decision waits under its name.
  expect(asked()).toBeNull();
  expect(document.querySelector('.decision-overlay')).toBeNull();
  const docked = document.querySelector('.world-docked')!;
  expect(docked.textContent).toBe(`Back to the decision${title}`);
  expect(document.querySelector('.territorial-map')).not.toBeNull();
  await act(async () => { fireEvent.click(docked); });
  expect(asked()).not.toBeNull();
  expect(document.querySelector('.world-docked')).toBeNull();
 });

 it('in the campaign: the next decision opens its own dialog, though the one before it was put away', async () => {
  const { s, setup, commands } = untilAsked(), title = p.events.find(e => e.id === s.eventFlow!.event)!.name, first = s.eventFlow!.steps[0].hero;
  expect(s.eventFlow!.steps.length).toBeGreaterThan(1);
  localStorage.setItem('lordaeron-base-save-v7', JSON.stringify({ ...newSession(p, setup), commands }));
  localStorage.setItem(BOTS_KEY, '[]'); localStorage.setItem('lordaeron-pace-v1', 'off'); localStorage.setItem('lordaeron-bots-auto-v1', 'off');
  await act(async () => { render(<Campaign />); });
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: /^Look at the table/ })); });
  await act(async () => { fireEvent.click(document.querySelector('.world-docked')!); });
  // Answered with nothing taken: the next character of the Event is asked.
  const skip = legalActions(p, s).find(c => c.type === 'event-choice' && c.hero === first && c.choice.mode === 'skip')!;
  expect(skip).toBeDefined();
  await act(async () => { fireEvent.keyDown(document.body, { key: 'Escape' }); });
  expect(screen.queryByRole('dialog', { name: title })).toBeNull();
  await act(async () => { fireEvent.click(document.querySelector('.world-docked')!); });
  const answer = within(screen.getByRole('dialog', { name: title })).getAllByRole('button').find(b => /nothing|Keep every/i.test(b.textContent ?? ''))!;
  await act(async () => { fireEvent.click(answer); });
  expect(screen.queryByRole('dialog', { name: title })).not.toBeNull();
  expect(document.querySelector('.world-docked')).toBeNull();
 });
});
