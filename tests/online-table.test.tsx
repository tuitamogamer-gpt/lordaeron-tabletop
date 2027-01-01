// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { BASE_PACK as p, DEFAULT_SETUP } from '../src/data/base';
import { character, faction } from '../src/rules/common';
import { importSession } from '../src/rules/session';
import { defaultRoster, type ServerMessage, type TableConfig } from '../src/multiplayer/online';
import { invitedRoom, pageBuild } from '../src/multiplayer/useOnline';
import { SAVE_KEY } from '../src/campaign/saves';
import { Hub, type Peer } from '../server/hub';
import { MemoryStore } from '../server/store';
import Campaign from '../src/Campaign';

const four = defaultRoster(DEFAULT_SETUP.roster, 4), horde = four.filter(id => faction(p, id) === 'horde'), alliance = four.filter(id => faction(p, id) === 'alliance'), name = (id: string) => character(p, id).name;
let hub: Hub;
/** The browser's socket, joined straight to a room server in this process. */
class Socket {
 static OPEN = 1; readyState = 0; onopen?: () => void; onmessage?: (e: { data: string }) => void; onclose?: () => void; onerror?: () => void;
 peer: Peer = { send: m => { if (this.readyState === 1) setTimeout(() => { if (this.readyState === 1) this.onmessage?.({ data: JSON.stringify(m) }); }); } };
 constructor(public url: string) { setTimeout(() => { this.readyState = 1; this.onopen?.(); }); }
 send(raw: string) { void hub.receive(this.peer, JSON.parse(raw)); }
 close() { if (this.readyState === 3) return; this.readyState = 3; hub.leave(this.peer); setTimeout(() => this.onclose?.()); }
}
/** Another player, without a browser. */
type Guest = Peer & { got: ServerMessage[]; last<T extends ServerMessage['t']>(t: T): Extract<ServerMessage, { t: T }> | undefined; me: string };
function player(): Guest { const got: ServerMessage[] = [], c = { got, me: '', send: (m: ServerMessage) => { got.push(structuredClone(m)); if (m.t === 'welcome') c.me = m.me; }, last: (t: string) => got.filter(m => m.t === t).at(-1) }; return c as unknown as Guest; }

beforeEach(() => {
 localStorage.clear(); history.replaceState(null, '', '/'); hub = new Hub(new MemoryStore());
 HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open', ''); };
 HTMLDialogElement.prototype.close = function () { this.removeAttribute('open'); };
 vi.stubGlobal('WebSocket', Socket);
 vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} });
 vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, json: async () => ({ ok: true, multiplayer: true }) })));
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

// A socket response mounts the lobby before showModal makes its controls accessible.
const inviteLink = () => screen.findByRole<HTMLInputElement>('textbox', { name: 'Invite link' });

/** The host opens a room from the first screen and reads its code off the invite link. */
async function openRoom() {
 render(<Campaign/>);
 fireEvent.click(screen.getByRole('button', { name: 'Play online' }));
 fireEvent.change(screen.getByPlaceholderText('How the others will see you'), { target: { value: 'Ana' } });
 fireEvent.click(screen.getByRole('button', { name: /Create the room/ }));
 const link = await inviteLink();
 return invitedRoom(new URL(link.value).search)!;
}
const seat = (id: string) => screen.getByRole('button', { name: new RegExp(`^${name(id)}`) });

describe('the first choice: one device or multiplayer', () => {
 it('opens setup from a multiplayer shortcut and joins using only the code from pasted text', async () => {
  const host = player();
  await hub.receive(host, { t: 'create', name: 'Guest host', config: { mode: 'coop2', roster: four, overlord: 'kelthuzad', side: 'horde' } });
  const code = host.last('welcome')!.room.id;
  history.replaceState(null, '', '/?online=1&view=2#here');
  render(<Campaign/>);
  const field = await screen.findByLabelText('Room code or invite link');
  expect(location.search + location.hash).toBe('?view=2#here');
  fireEvent.change(field, { target: { value: '123' } });
  const join = screen.getByRole('button', { name: 'Join room' }) as HTMLButtonElement;
  expect(join.disabled).toBe(true);
  fireEvent.change(field, { target: { value: 'https://different.example/?room=' + code.toLowerCase() } });
  fireEvent.click(join);
  fireEvent.change(await screen.findByLabelText('Your name'), { target: { value: 'Guest Ana' } });
  fireEvent.click(screen.getByRole('button', { name: /Join the room/ }));
  expect(new URL((await inviteLink()).value).origin).toBe(location.origin);
  const member = host.last('room')!.room.members[1];
  expect(member.name).toBe('Guest Ana');
  fireEvent.click(screen.getByRole('button', { name: 'Leave the room' }));
  fireEvent.click(await screen.findByRole('button', { name: 'Play online' }));
  fireEvent.click(await screen.findByRole('button', { name: 'Rejoin room ' + code + ' as Guest Ana' }));
  await inviteLink();
  const resumed = host.last('room')!.room;
  expect(resumed.members).toHaveLength(2);
  expect(resumed.members[1]).toMatchObject({ id: member.id, online: true });
  expect(localStorage.getItem(SAVE_KEY)).toBeNull();
 });
 it('lets the player retry when a server that was not reachable comes back', async () => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(new Response(null, { status: 503 }))
   .mockResolvedValueOnce(Response.json({ ok: true, multiplayer: true })));
  render(<Campaign/>);
  fireEvent.click(screen.getByRole('button', { name: 'Play online' }));
  const retry = await screen.findByRole('button', { name: 'Retry' });
  const input = screen.getByLabelText('Room code or invite link') as HTMLInputElement;
  fireEvent.change(input, { target: { value: 'ABC234' } });
  const submit = screen.getByRole('button', { name: 'Join room' }) as HTMLButtonElement;
  expect(submit.disabled).toBe(true);
  fireEvent.click(retry);
  await screen.findByText('Server available');
  expect(input.value).toBe('ABC234');
  expect(submit.disabled).toBe(false);
 });
 it('offers both, with the single-player setup as it was', () => {
  render(<Campaign/>);
  fireEvent.click(screen.getByRole('button', { name: 'Set up a campaign' }));
  expect(screen.getByRole('radio', { name: /^Single player/ }).getAttribute('aria-checked')).toBe('true');
  expect(screen.getByRole('navigation', { name: 'Setup steps' })).toBeTruthy();
  fireEvent.click(screen.getByRole('radio', { name: /^Multiplayer/ }));
  expect(screen.queryByRole('navigation', { name: 'Setup steps' })).toBeNull();
  // The three ways to play together.
  expect(within(screen.getByRole('radiogroup', { name: 'Game mode' })).getAllByRole('radio').map(b => b.querySelector('strong')?.textContent)).toEqual(['Players vs players', '2 players vs 2 bots', '3 players vs 3 bots']);
 });
 it('gives three players three seats against three bots, and both factions to players against players', () => {
  render(<Campaign/>);
  fireEvent.click(screen.getByRole('button', { name: 'Play online' }));
  const selects = () => screen.getAllByRole('combobox').filter(s => /character/.test(s.getAttribute('aria-label') ?? '')).length;
  expect(selects()).toBe(4);
  fireEvent.click(screen.getByRole('radio', { name: /^3 players vs 3 bots/ }));
  expect(selects()).toBe(6);
  fireEvent.click(screen.getByRole('radio', { name: /^Players vs players/ }));
  expect(screen.getByRole('radiogroup', { name: 'Table size' })).toBeTruthy();
 });
});

describe('an online table', () => {
 it('compares the same entry file as the server even when the campaign loads separately', () => {
  const doc = document.implementation.createHTMLDocument();
  doc.head.innerHTML = '<link rel="modulepreload" href="/assets/index-other.js"><script type="module" src="/assets/main-campaign.js"></script>';
  expect(pageBuild(doc)).toBeUndefined();
  doc.head.insertAdjacentHTML('beforeend', '<script type="module" crossorigin src="/assets/index-A_b-C123.js?v=2"></script>');
  expect(pageBuild(doc)).toBe('index-A_b-C123.js');
 });
 it('is opened by the host, joined by a guest with the link, and played by both', async () => {
  const room = await openRoom(), guest = player();
  expect(room).toMatch(/^[A-HJ-NP-Z2-9]{6}$/);
  await hub.receive(guest, { t: 'join', room, name: 'Boris' });
  await screen.findByText('Boris');
  // Each takes a seat; the bots' faction is closed.
  fireEvent.click(seat(horde[0]));
  await hub.receive(guest, { t: 'seats', seats: [horde[1]] });
  expect((seat(alliance[0]) as HTMLButtonElement).disabled).toBe(true);
  const begin = screen.getByRole('button', { name: /Begin the campaign/ }) as HTMLButtonElement;
  await waitFor(() => expect(begin.disabled).toBe(false));
  fireEvent.click(begin);
  await screen.findByText(`ONLINE · ${room}`);
  expect(guest.last('sync')?.setup.roster).toEqual(four);
  // The host's decisions go to the server and come back to everyone: "Pass 2 actions" is two of them, one after the other.
  fireEvent.click(await screen.findByRole('button', { name: /^Pass 2 actions/ }));
  await waitFor(() => expect(guest.got.filter(m => m.t === 'command')).toMatchObject([{ index: 0, command: { type: 'travel', hero: horde[0], path: [] } }, { index: 1, command: { type: 'travel', hero: horde[0], path: [] } }]));
  // The guest's decisions reach the host's table: the host's next one takes its place after them.
  await hub.receive(guest, { t: 'command', index: 2, command: { type: 'rest', hero: horde[1], health: 0 } });
  await hub.receive(guest, { t: 'command', index: 3, command: { type: 'rest', hero: horde[1], health: 0 } });
  const phase = await screen.findByRole('button', { name: /^Management/ }) as HTMLButtonElement;
  await waitFor(() => expect(phase.disabled).toBe(false));
  fireEvent.click(phase);
  await waitFor(() => expect(guest.last('command')).toMatchObject({ index: 4, command: { type: 'endActions' } }));
  // Nothing of the online table is written over the campaign saved on this device.
  expect(localStorage.getItem(SAVE_KEY)).toBeNull();
  fireEvent.click(screen.getByText(`ONLINE · ${room}`));
  const download = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
  fireEvent.click(await screen.findByRole('button', { name: 'Export offline copy' }));
  expect(download).toHaveBeenCalledOnce();
  const backup = (await screen.findByRole('textbox', { name: 'Game backup' }) as HTMLTextAreaElement).value;
  expect(importSession(p, backup).session.commands).toEqual(guest.got.filter(m => m.t === 'command').map(m => m.command));
  expect(Object.keys(JSON.parse(backup)).sort()).toEqual(['commands','contentHash','format','pack','setup','version']);
  expect(backup).not.toContain('Boris');
  expect(localStorage.getItem(SAVE_KEY)).toBeNull();
 });
 it('gives the device back to its own campaign when the player leaves', async () => {
  const room = await openRoom();
  // One player may hold the whole faction.
  fireEvent.click(seat(horde[0])); await waitFor(() => expect(seat(horde[0]).getAttribute('aria-pressed')).toBe('true'));
  fireEvent.click(seat(horde[1])); await waitFor(() => expect(seat(horde[1]).getAttribute('aria-pressed')).toBe('true'));
  fireEvent.click(screen.getByRole('button', { name: /Begin the campaign/ }));
  fireEvent.click(await screen.findByText(`ONLINE · ${room}`));
  fireEvent.click(screen.getByRole('button', { name: 'Leave this table' }));
  expect(await screen.findByRole('heading', { name: 'Lordaeron' })).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Quick start' })).toBeTruthy();
  expect(screen.queryByText(/ONLINE ·/)).toBeNull();
 });
 it('shows a guest what the host sees of the bots: one thinking, then its move with the reason', async () => {
  // The table announces what happens, as it does by default outside the tests.
  localStorage.setItem('lordaeron-pace-v1', 'normal');
  const host = player(), config: TableConfig = { mode: 'pvp', roster: four, overlord: 'kelthuzad', side: 'horde' };
  await hub.receive(host, { t: 'create', name: 'Ana', config });
  const room = host.last('welcome')!.room.id;
  history.replaceState(null, '', `/?room=${room}`);
  render(<Campaign/>);
  fireEvent.change(await screen.findByLabelText('Your name'), { target: { value: 'Boris' } });
  fireEvent.click(screen.getByRole('button', { name: /Join the room/ }));
  await inviteLink();
  // The host plays one Horde character, the guest one of the Alliance; each has a bot beside him. The host's browser plays the bots.
  await hub.receive(host, { t: 'seats', seats: [horde[0]] });
  fireEvent.click(seat(alliance[0]));
  await waitFor(() => expect(host.last('room')!.room.members[1].seats).toEqual([alliance[0]]));
  await hub.receive(host, { t: 'start' });
  await screen.findByText(`ONLINE · ${room}`);
  expect(host.last('room')!.room.driver).toBe(host.me);
  // The opening announcements (the starting quests laid out) are skipped, as a player would with Escape.
  await waitFor(() => expect(document.querySelector('.table-stage')).toBeTruthy());
  fireEvent.keyDown(document.body, { key: 'Escape' });
  await waitFor(() => expect(document.querySelector('.table-stage')).toBeNull());
  // The Horde's bot is about to rest: the guest's table shows it thinking, though the guest's browser plays no bots.
  const rest = { type: 'rest' as const, hero: horde[1], health: 0 }, first = name(horde[1]).split(' ')[0];
  await hub.receive(host, { t: 'think', index: 0, command: rest });
  await waitFor(() => expect(document.body.textContent).toContain(`${first} is thinking`), { timeout: 15000 });
  // The move arrives with the planner's reason: the notice gives way, and the party panel says why the bot did it.
  await hub.receive(host, { t: 'command', index: 0, command: rest, note: 'Gathers strength for the road north.' });
  await waitFor(() => expect(document.body.textContent).not.toContain(`${first} is thinking`), { timeout: 15000 });
  fireEvent.click(screen.getAllByRole('button', { name: /Party controls/ })[0]);
  expect(await screen.findByText('Gathers strength for the road north.')).toBeTruthy();
 }, 60_000);
 it('lets a guest in by the link with nothing but a name', async () => {
  const host = player(), config: TableConfig = { mode: 'pvp', roster: four, overlord: 'kelthuzad', side: 'horde' };
  await hub.receive(host, { t: 'create', name: 'Ana', config });
  const room = host.last('welcome')!.room.id;
  history.replaceState(null, '', `/?room=${room}`);
  render(<Campaign/>);
  fireEvent.change(await screen.findByLabelText('Your name'), { target: { value: 'Boris' } });
  fireEvent.click(screen.getByRole('button', { name: /Join the room/ }));
  // In the lobby every seat is open to players, and the host is there.
  await inviteLink();
  expect(host.last('room')!.room.members.map(m => m.name)).toEqual(['Ana', 'Boris']);
  expect((seat(alliance[0]) as HTMLButtonElement).disabled).toBe(false);
  fireEvent.click(seat(alliance[0]));
  await waitFor(() => expect(host.last('room')!.room.members[1].seats).toEqual([alliance[0]]));
 });
});
