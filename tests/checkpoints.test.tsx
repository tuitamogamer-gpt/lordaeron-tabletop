// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import Checkpoints from '../src/campaign/Checkpoints';
import { BASE_PACK, DEFAULT_SETUP } from '../src/data/base';
import { importSession, newSession } from '../src/rules/session';
import { SAVE_KEY, PREVIOUS_SAVE_KEY, BOTS_KEY } from '../src/campaign/saves';

const key = 'lordaeron-checkpoint-v1-1';
const session = newSession(BASE_PACK, DEFAULT_SETUP);
const bot = session.setup.roster[1];
const current = {session, turn: 1, bots: [bot]};
const entry = (name = 'North pass') => JSON.stringify({...current, name, savedAt: Date.now()});
const group = (n = 1) => within(screen.getByRole('group', {name: 'Checkpoint ' + n}));
const button = (label: string, n = 1) => group(n).getByRole('button', {name: label}) as HTMLButtonElement;
const click = (label: string, n = 1) => fireEvent.click(button(label, n));
const open = () => fireEvent.click(screen.getByText('Checkpoints'));
const props = {current, busy: false, onLoad: vi.fn(), onDownload: vi.fn()};

beforeEach(() => {
 localStorage.clear();
 vi.clearAllMocks();
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

describe('named checkpoints', () => {
 it('previews the saved table, counting only its distinct AI seats without replaying commands', () => {
  const roster = [session.setup.roster[0], bot, ...session.setup.roster.slice(-2)];
  const other = {...session, setup: {...session.setup, roster, overlord: 'nefarian'}, commands: [{type:'bad'}]};
  localStorage.setItem(key, JSON.stringify({...JSON.parse(entry()), session:other, bots:[bot, bot, 'unknown']}));
  render(<Checkpoints {...props}/>); open();
  expect(group().getByText('Nefarian · 1 AI')).toBeTruthy();
  expect(group().getAllByRole('img')).toHaveLength(4);
  expect(group().getByRole('img', {name:'Sofeea Icecall · AI'})).toBeTruthy();
  expect(group().getByRole('img', {name:'Grumbaz Crowsblood · Player'})).toBeTruthy();
  expect(screen.queryByRole('alert')).toBeNull();
  click('Load'); click('Confirm load');
  expect(screen.getByRole('alert').textContent).toContain('could not be verified');
  expect(props.onLoad).not.toHaveBeenCalled();
 });

 it('leaves incomplete or unknown checkpoint rosters available for recovery without loading any portraits', () => {
  const damaged = [{}, {setup:{roster:'broken'}}, {setup:{...session.setup, roster:['unknown', ...session.setup.roster.slice(1)]}}];
  damaged.forEach((bad, index) => localStorage.setItem(`lordaeron-checkpoint-v1-${index + 1}`, JSON.stringify({...JSON.parse(entry()), session:bad})));
  render(<Checkpoints {...props}/>); open();
  expect(screen.queryByRole('img')).toBeNull();
  for (const n of [1, 2, 3]) click('Download', n);
  expect(props.onDownload.mock.calls.map(([raw]) => JSON.parse(raw))).toEqual(damaged);
 });

 it('saves only on request in three independent slots and exports a normal portable game', () => {
  [SAVE_KEY, PREVIOUS_SAVE_KEY, BOTS_KEY].forEach(k => localStorage.setItem(k, 'unchanged'));
  const view = render(<Checkpoints {...props}/>);
  expect(view.container.querySelector('details')!.open).toBe(false);
  open();
  expect(screen.getAllByRole('button', {name: 'Save here'})).toHaveLength(3);
  click('Save here');
  fireEvent.change(group().getByRole('textbox'), {target: {value: '  Before battle  '}});
  expect(localStorage.length).toBe(3);
  click('Save checkpoint');
  expect(group().getByText('Before battle')).toBeTruthy();
  expect(group().getByText(/Turn 1/).querySelector('time')?.dateTime).toBeTruthy();
  const first = localStorage.getItem(key);
  for (const i of [2, 3]) { click('Save here', i); click('Save checkpoint', i); }
  expect(screen.getByText('3 of 3')).toBeTruthy();
  expect(localStorage.getItem(key)).toBe(first);
  expect(localStorage.length).toBe(6);
  [SAVE_KEY, PREVIOUS_SAVE_KEY, BOTS_KEY].forEach(k => expect(localStorage.getItem(k)).toBe('unchanged'));
  view.unmount();
  render(<Checkpoints {...props} current={null}/>); open();
  expect(group().getByText('Before battle')).toBeTruthy();
  expect(button('Replace').disabled).toBe(true);
  click('Download');
  const [raw, name] = props.onDownload.mock.calls[0];
  expect(JSON.parse(raw)).toEqual(session);
  expect(importSession(BASE_PACK, raw).session).toEqual(session);
  expect(name).toMatch(/\.json$/);
 });

 it('replays before loading and filters duplicate, unknown and invalid AI seats', () => {
  const data = JSON.stringify({...JSON.parse(entry()), bots: [bot, bot, 0, 'missing', null]});
  localStorage.setItem(key, data);
  render(<Checkpoints {...props}/>); open();
  click('Load');
  expect(props.onLoad).not.toHaveBeenCalled();
  click('Cancel');
  expect(props.onLoad).not.toHaveBeenCalled();
  click('Load'); click('Confirm load');
  expect(props.onLoad).toHaveBeenCalledWith(importSession(BASE_PACK, JSON.stringify(session)), [bot]);
  expect(localStorage.getItem(key)).toBe(data);
 });

 it('keeps an incompatible game for download instead of replacing the campaign', () => {
  const broken = JSON.stringify({...JSON.parse(entry()), session: {...session, pack: 'other-rules'}});
  localStorage.setItem(key, broken);
  render(<Checkpoints {...props}/>); open();
  click('Load'); click('Confirm load');
  expect(props.onLoad).not.toHaveBeenCalled();
  expect(screen.getByRole('alert').textContent).toContain('could not be verified');
  expect(localStorage.getItem(key)).toBe(broken);
  click('Download');
  expect(JSON.parse(props.onDownload.mock.calls[0][0]).pack).toBe('other-rules');
 });

 it('confirms overwrites and deletions, including unreadable entries', () => {
  localStorage.setItem(key, '{bad');
  render(<Checkpoints {...props}/>); open();
  expect(group().queryByRole('button', {name: 'Load'})).toBeNull();
  click('Download');
  expect(props.onDownload.mock.calls[0][0]).toBe('{bad');
  click('Replace'); click('Cancel');
  expect(localStorage.getItem(key)).toBe('{bad');
  click('Replace');
  fireEvent.change(group().getByRole('textbox'), {target: {value: 'Safe return'}});
  click('Confirm replace');
  const snapshot = localStorage.getItem(key)!;
  expect(JSON.parse(snapshot).name).toBe('Safe return');
  click('Delete'); click('Cancel');
  expect(localStorage.getItem(key)).toBe(snapshot);
  click('Delete'); click('Confirm delete');
  expect(localStorage.getItem(key)).toBeNull();
  expect(button('Save here').disabled).toBe(false);
 });

 it('blocks stale confirmations even before the storage event and refreshes on later events', () => {
  localStorage.setItem(key, entry());
  render(<Checkpoints {...props}/>); open();
  click('Delete');
  const newer = entry('From the other tab');
  localStorage.setItem(key, newer);
  click('Confirm delete');
  expect(localStorage.getItem(key)).toBe(newer);
  expect(group().getByText('From the other tab')).toBeTruthy();
  click('Load');
  localStorage.removeItem(key);
  fireEvent(window, new StorageEvent('storage', {key}));
  expect(group().queryByRole('button', {name: 'Confirm load'})).toBeNull();
  expect(button('Save here').disabled).toBe(false);
  expect(props.onLoad).not.toHaveBeenCalled();
 });

 it('does not queue a stale deletion behind another tab holding the slot lock', async () => {
  const original = entry();
  localStorage.setItem(key, original);
  let held = true;
  const request = vi.fn(async (name: string, options: LockOptions, use: (lock: object | null) => void) => {
   expect(name).toBe(key);
   expect(options.ifAvailable).toBe(true);
   use(held ? null : {});
  });
  vi.stubGlobal('navigator', {locks: {request}});
  render(<Checkpoints {...props}/>); open();
  click('Delete');
  await act(async () => { click('Confirm delete'); });
  expect(screen.getByRole('alert').textContent).toContain('Another tab');
  expect(localStorage.getItem(key)).toBe(original);
  held = false;
  await act(async () => { click('Confirm delete'); });
  expect(localStorage.getItem(key)).toBeNull();
  expect(request).toHaveBeenCalledTimes(2);
 });

 it('shows a storage error without losing the previous slot', () => {
  const original = entry();
  localStorage.setItem(key, original);
  render(<Checkpoints {...props}/>); open();
  click('Replace');
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new DOMException('Full', 'QuotaExceededError'); });
  click('Confirm replace');
  expect(screen.getByRole('alert').textContent).toContain('browser storage');
  expect(localStorage.getItem(key)).toBe(original);
 });

 it('treats denied storage as unavailable, never as an empty slot', () => {
  vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new DOMException('Denied', 'SecurityError'); });
  render(<Checkpoints {...props}/>); open();
  expect(screen.getByRole('alert').textContent).toContain('unavailable');
  expect(screen.queryByRole('button', {name: 'Save here'})).toBeNull();
 });

 it('can keep a local copy during an autosave conflict but cannot load, even mid-confirmation', () => {
  localStorage.setItem(key, entry());
  const view = render(<Checkpoints {...props}/>); open();
  click('Load');
  view.rerender(<Checkpoints {...props} loadDisabled/>);
  expect(button('Confirm load').disabled).toBe(true);
  click('Cancel');
  expect(button('Load').disabled).toBe(true);
  expect(button('Download').disabled).toBe(false);
  expect(button('Save here', 2).disabled).toBe(false);
  view.rerender(<Checkpoints {...props} busy/>);
  expect(button('Save here', 2).disabled).toBe(true);
  expect(button('Delete').disabled).toBe(true);
  expect(button('Load').disabled).toBe(true);
 });
});
