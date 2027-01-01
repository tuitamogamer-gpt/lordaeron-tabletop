// @vitest-environment jsdom
import { StrictMode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import Campaign from '../src/Campaign';
import { BASE_PACK as p, DEFAULT_SETUP } from '../src/data/base';
import { MAX_SESSION_SIZE, newSession } from '../src/rules/session';
import { BOTS_KEY, loadBots, PREVIOUS_BOTS_KEY, PREVIOUS_SAVE_KEY, RECOVERY_SAVE_KEY, SAVE_KEY } from '../src/campaign/saves';

const saved = (seed = 2005) => JSON.stringify(newSession(p, { ...DEFAULT_SETUP, seed }));
const settings = () => fireEvent.click(screen.getByRole('button', { name: 'Settings' }));
const launch = () => {
 for (let step = 0; step < 3; step++) fireEvent.click(screen.getByRole('button', { name: /^Continue/ }));
 fireEvent.click(screen.getByRole('button', { name: /^Begin campaign/ }));
};
async function upload(container: HTMLElement, text: string, size = text.length) {
 const read = vi.fn().mockResolvedValue(text);
 await act(async () => { fireEvent.change(container.querySelector('input[type=file]')!, { target: { files: [{ size, text: read }] } }); });
 return read;
}

beforeEach(() => {
 localStorage.clear();
 window.scrollTo = vi.fn(); HTMLElement.prototype.scrollIntoView = vi.fn();
 vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} });
 HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open', ''); };
 HTMLDialogElement.prototype.close = function () { this.removeAttribute('open'); };
 vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
 vi.stubGlobal('URL', Object.assign(class extends URL {}, { createObjectURL: vi.fn(() => 'blob:backup'), revokeObjectURL: vi.fn() }));
});
afterEach(() => { cleanup(); vi.useRealTimers(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

describe('table appearance', () => {
 it('switches the view without taking a turn or rewriting the game, and remembers the selection', () => {
  const raw = saved(27);
  localStorage.setItem(SAVE_KEY, raw);
  localStorage.setItem(BOTS_KEY, '[]');
  const view = render(<Campaign/>);
  const lineup = screen.getByRole('navigation', { name: 'Characters on the board' });
  expect(within(lineup).getAllByRole('button')).toHaveLength(DEFAULT_SETUP.roster.length);
  const second = within(lineup).getAllByRole('button')[1];
  fireEvent.click(second);
  expect(second.getAttribute('aria-pressed')).toBe('true');
  const menu = screen.getByRole('button', { name: 'Game menu' });
  fireEvent.click(menu);
  expect(menu.getAttribute('aria-expanded')).toBe('true');
  fireEvent.keyDown(document, { key: 'Escape' });
  expect(menu.getAttribute('aria-expanded')).toBe('false');
  settings();
  fireEvent.change(screen.getByLabelText('Table style'), { target: { value: 'classic' } });
  expect(view.container.querySelector('.at-table.classic')).toBeTruthy();
  view.unmount();
  render(<Campaign/>);
  expect(screen.queryByRole('navigation', { name: 'Characters on the board' })).toBeNull();
  settings();
  expect((screen.getByLabelText('Table style') as HTMLSelectElement).value).toBe('classic');
  expect(JSON.parse(localStorage.getItem(SAVE_KEY)!)).toEqual(JSON.parse(raw));
 });
});

describe('campaign save recovery', () => {
 it('returns to the title and resumes the same game without offering a quick replacement', () => {
  const raw = saved(27);
  localStorage.setItem(SAVE_KEY, raw);
  localStorage.setItem(BOTS_KEY, '[]');
  render(<Campaign/>); settings();
  fireEvent.click(screen.getByRole('button', { name:'Title screen' }));
  const resume = screen.getByRole('button', {name:'Resume campaign'});
  const summary = document.getElementById(resume.getAttribute('aria-describedby')!)!;
  expect(summary.textContent).toContain('Turn 1 · Horde · Kel’Thuzad');
  expect(summary.textContent).toContain('Grumbaz · Level 1 · Brill');
  expect(screen.queryByRole('button', { name:'Quick start' })).toBeNull();
  fireEvent.click(screen.getByRole('button', { name:'Set up a campaign' }));
  expect(screen.queryByRole('button', { name:'Quick start' })).toBeNull();
  fireEvent.click(screen.getByRole('button', { name:'Close' }));
  fireEvent.click(screen.getByRole('button', { name:'Resume campaign' }));
  expect(screen.getByRole('region', { name:'Map of Lordaeron' })).toBeTruthy();
  expect(localStorage.getItem(SAVE_KEY)).toBe(raw);
 });
 it('does not clobber another tab even if a storage event has not arrived', () => {
  localStorage.setItem(SAVE_KEY, saved(71));
  localStorage.setItem(BOTS_KEY, '[]');
  render(<Campaign/>); settings();
  localStorage.setItem(SAVE_KEY, saved(99));
  localStorage.setItem(PREVIOUS_SAVE_KEY, saved(33));
  const seats = JSON.stringify([DEFAULT_SETUP.roster[1]]);
  localStorage.setItem(BOTS_KEY, seats);
  fireEvent.click(screen.getAllByRole('checkbox').find(node => node.closest('.bot-seats'))!);
  expect(screen.getByText('Autosave paused')).toBeTruthy();
  expect(localStorage.getItem(SAVE_KEY)).toBe(saved(99));
  expect(localStorage.getItem(PREVIOUS_SAVE_KEY)).toBe(saved(33));
  expect(localStorage.getItem(BOTS_KEY)).toBe(seats);
  fireEvent.click(screen.getByRole('button', {name:'Export game'}));
  expect(JSON.parse((screen.getByRole('textbox', {name:'Game backup'}) as HTMLTextAreaElement).value).setup.seed).toBe(71);
  fireEvent.click(screen.getByRole('button', {name:'Reopen browser save'}));
  fireEvent.click(screen.getByRole('button', {name:'Discard changes and reopen'}));
  expect(screen.getByText('LOCAL GAME')).toBeTruthy();
  expect(localStorage.getItem(BOTS_KEY)).toBe(seats);
  expect(localStorage.getItem(PREVIOUS_SAVE_KEY)).toBe(saved(33));
  settings();
  fireEvent.click(screen.getByRole('button', {name:'Export game'}));
  expect(JSON.parse((screen.getByRole('textbox', {name:'Game backup'}) as HTMLTextAreaElement).value).setup.seed).toBe(99);
 });

 it('detects a seat change in another tab and leaves checkpoint storage independent', () => {
  localStorage.setItem(SAVE_KEY, saved());
  render(<Campaign/>);
  act(() => { window.dispatchEvent(new StorageEvent('storage', {key:'other-key'})); });
  expect(screen.getByText('LOCAL GAME')).toBeTruthy();
  localStorage.setItem(BOTS_KEY, '[]');
  act(() => { window.dispatchEvent(new StorageEvent('storage', {key:BOTS_KEY})); });
  expect(screen.getByRole('button', {name:'SAVE PAUSED'})).toBeTruthy();
  settings();
  expect(screen.getByRole('button',{name:'Import game'}).hasAttribute('disabled')).toBe(true);
  expect(localStorage.getItem(BOTS_KEY)).toBe('[]');
 });

 it('rolls back a failed autosave swap including the previous AI assignments', () => {
  localStorage.setItem(SAVE_KEY, saved(10));
  localStorage.setItem(BOTS_KEY, '[]');
  localStorage.setItem(PREVIOUS_SAVE_KEY, saved(20));
  const previousSeats = JSON.stringify([DEFAULT_SETUP.roster[1]]);
  localStorage.setItem(PREVIOUS_BOTS_KEY, previousSeats);
  render(<Campaign/>); settings();
  const put = Storage.prototype.setItem;
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (this: Storage, key, value) {
   if (key === SAVE_KEY) throw new DOMException('Storage full','QuotaExceededError');
   put.call(this,key,value);
  });
  fireEvent.click(screen.getByRole('button',{name:'Restore previous campaign'}));
  expect(screen.getByText('SAVE UNAVAILABLE')).toBeTruthy();
  expect(localStorage.getItem(SAVE_KEY)).toBe(saved(10));
  expect(localStorage.getItem(BOTS_KEY)).toBe('[]');
  expect(localStorage.getItem(PREVIOUS_SAVE_KEY)).toBe(saved(20));
  expect(localStorage.getItem(PREVIOUS_BOTS_KEY)).toBe(previousSeats);
 });

 it('loads a named checkpoint after import, keeping the replaced game and its seats recoverable', async () => {
  const seats = JSON.stringify([DEFAULT_SETUP.roster[1]]);
  localStorage.setItem(SAVE_KEY,saved(70));
  localStorage.setItem(BOTS_KEY,seats);
  const {container}=render(<Campaign/>); settings();
  fireEvent.click(screen.getByText('Checkpoints'));
  fireEvent.click(screen.getAllByRole('button',{name:'Save here'})[0]);
  fireEvent.change(screen.getByLabelText('Checkpoint name'),{target:{value:'Before battle'}});
  fireEvent.click(screen.getByRole('button',{name:'Save checkpoint'}));
  await upload(container,saved(80)); settings();
  fireEvent.click(screen.getByText('Checkpoints'));
  expect(screen.getByText('Before battle')).toBeTruthy();
  fireEvent.click(screen.getByRole('button',{name:'Load'}));
  fireEvent.click(screen.getByRole('button',{name:'Confirm load'}));
  expect(localStorage.getItem(SAVE_KEY)).toBe(saved(70));
  expect(localStorage.getItem(BOTS_KEY)).toBe(seats);
  expect(localStorage.getItem(PREVIOUS_SAVE_KEY)).toBe(saved(80));
  expect(localStorage.getItem(PREVIOUS_BOTS_KEY)).toBe('[]');
  settings();
  fireEvent.click(screen.getByRole('button',{name:'Restore previous campaign'}));
  expect(localStorage.getItem(SAVE_KEY)).toBe(saved(80));
  expect(localStorage.getItem(BOTS_KEY)).toBe('[]');
  expect(localStorage.getItem(PREVIOUS_BOTS_KEY)).toBe(seats);
 });

 it('cannot start or export a placeholder game after dismissing setup', () => {
  render(<Campaign/>);
  fireEvent.click(screen.getByRole('button', { name: 'Set up a campaign' }));
  fireEvent.click(screen.getByRole('button', { name: 'Close' }));
  expect(screen.queryByRole('button', { name: 'Management' })).toBeNull();
  expect(localStorage.getItem(SAVE_KEY)).toBeNull();
  expect(screen.queryByRole('region', { name: 'Map of Lordaeron' })).toBeNull();
  settings();
  expect(screen.getByRole('button', { name: 'Export game' }).hasAttribute('disabled')).toBe(true);
 });

 it('preserves an unreadable save in one recovery slot across StrictMode and reloads', () => {
  const broken = '{"format":"lordaeron-rules-session",';
  localStorage.setItem(SAVE_KEY, broken);
  const first = render(<StrictMode><Campaign/></StrictMode>);
  expect(screen.getByRole('alert').textContent).toContain('saved game could not be opened');
  expect(localStorage.getItem(SAVE_KEY)).toBe(broken);
  expect(localStorage.getItem(RECOVERY_SAVE_KEY)).toBe(broken);
  first.unmount(); render(<StrictMode><Campaign/></StrictMode>);
  expect(Object.keys(localStorage).filter(key => key.startsWith(RECOVERY_SAVE_KEY))).toEqual([RECOVERY_SAVE_KEY]);
  fireEvent.click(screen.getByRole('button', { name: 'Open save recovery' }));
  fireEvent.click(screen.getByRole('button', { name: 'Download recovery file' }));
  expect((screen.getByRole('textbox', { name: 'Game backup' }) as HTMLTextAreaElement).value).toBe(broken);
  expect(HTMLAnchorElement.prototype.click).toHaveBeenCalledOnce();
 });

 it('makes earlier timestamped recovery files available without deleting them', () => {
  localStorage.setItem(SAVE_KEY, saved());
  localStorage.setItem(`${RECOVERY_SAVE_KEY}-100`, 'older');
  localStorage.setItem(`${RECOVERY_SAVE_KEY}-200`, 'latest');
  render(<Campaign/>); settings();
  fireEvent.click(screen.getByRole('button', { name: 'Download recovery file' }));
  expect((screen.getByRole('textbox', { name: 'Game backup' }) as HTMLTextAreaElement).value).toBe('latest');
  expect(localStorage.getItem(`${RECOVERY_SAVE_KEY}-100`)).toBe('older');
 });

 it('keeps the original autosave if storage cannot preserve its recovery copy', () => {
  const broken = '{broken'; localStorage.setItem(SAVE_KEY, broken);
  const setItem = Storage.prototype.setItem;
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (this: Storage, key, value) {
   if (key === RECOVERY_SAVE_KEY) throw new DOMException('Storage full', 'QuotaExceededError');
   return setItem.call(this, key, value);
  });
  render(<Campaign/>); launch();
  expect(localStorage.getItem(SAVE_KEY)).toBe(broken);
  expect(screen.getByRole('button', { name: 'SAVE UNAVAILABLE' })).toBeTruthy();
  settings();
  expect(screen.getByText(/Autosave is unavailable. Export your game before closing/)).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Export game' }));
  expect(JSON.parse((screen.getByRole('textbox', { name: 'Game backup' }) as HTMLTextAreaElement).value).format).toBe('lordaeron-rules-session');
 });

 it('backs up an imported-over campaign, returns to the board and can restore it', async () => {
  const original = saved(71), replacement = saved(99); localStorage.setItem(SAVE_KEY, original);
  const { container } = render(<Campaign/>);
  fireEvent.click(screen.getByRole('button', { name: 'Rules' })); settings();
  fireEvent.click(screen.getByRole('button', { name: 'Export game' }));
  await upload(container, replacement);
  expect(localStorage.getItem(SAVE_KEY)).toBe(replacement);
  expect(localStorage.getItem(PREVIOUS_SAVE_KEY)).toBe(original);
  expect(screen.getByRole('region', { name: 'Map of Lordaeron' })).toBeTruthy();
  expect(localStorage.getItem(BOTS_KEY)).toBe('[]');
  settings();
  expect(screen.queryByRole('textbox', { name: 'Game backup' })).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Restore previous campaign' }));
  expect(localStorage.getItem(SAVE_KEY)).toBe(original);
  expect(localStorage.getItem(PREVIOUS_SAVE_KEY)).toBe(replacement);
 });

 it.each(['{invalid', 'null', '[]', '42'])('rejects %s without changing the current campaign or its backup', async text => {
  const original = saved(); localStorage.setItem(SAVE_KEY, original); localStorage.setItem(PREVIOUS_SAVE_KEY, saved(17));
  const { container } = render(<Campaign/>); settings();
  await upload(container, text);
  expect(localStorage.getItem(SAVE_KEY)).toBe(original);
  expect(localStorage.getItem(PREVIOUS_SAVE_KEY)).toBe(saved(17));
  expect(screen.getByRole('dialog', { name: 'Your game' })).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Import game' }).hasAttribute('disabled')).toBe(false);
 });

 it('rejects an oversized file before reading it', async () => {
  const original = saved(); localStorage.setItem(SAVE_KEY, original);
  const { container } = render(<Campaign/>); settings();
  const read = await upload(container, original, MAX_SESSION_SIZE + 1);
  expect(read).not.toHaveBeenCalled();
  expect(screen.getByText(/file is too large/)).toBeTruthy();
  expect(localStorage.getItem(SAVE_KEY)).toBe(original);
 });

 it('discards a late file read after a new campaign has been started', async () => {
  localStorage.setItem(SAVE_KEY, saved(99));
  const { container } = render(<Campaign/>); settings();
  let finish!: (value: string) => void;
  const text = new Promise<string>(resolve => { finish = resolve; });
  fireEvent.change(container.querySelector('input[type=file]')!, { target: { files: [{ size: 100, text: () => text }] } });
  expect(screen.getByRole('button', { name: 'Verifying game…' }).hasAttribute('disabled')).toBe(true);
  fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'New campaign' })); launch();
  const newGame = localStorage.getItem(SAVE_KEY);
  await act(async () => { finish(saved(71)); });
  expect(localStorage.getItem(SAVE_KEY)).toBe(newGame);
  expect(screen.queryByText(/Game verified by replaying/)).toBeNull();
 });

 it('uses the restored roster for bot defaults and filters duplicate or unknown seats', () => {
  const roster = ['dongon-swiftblade', 'wennu-bloodsinger', 'shailara-whitherblade', 'artumnis-moondream'];
  expect(loadBots(roster)).toEqual(roster.slice(1));
  localStorage.setItem(BOTS_KEY, JSON.stringify([roster[0], roster[0], 'missing', null, 42]));
  expect(loadBots(roster)).toEqual([roster[0]]);
  localStorage.setItem(BOTS_KEY, '[]'); expect(loadBots(roster)).toEqual([]);
 });
});
