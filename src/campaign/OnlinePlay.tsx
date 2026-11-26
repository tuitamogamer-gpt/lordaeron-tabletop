/**
 * Playing online: opening a table as its host, joining one from a link, the lobby where seats are taken, and the room's
 * panel during the game. The rules of a room are in multiplayer/online.ts; the server that keeps it is server/hub.ts.
 */
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { BASE_PACK as p, DEFAULT_SETUP } from '../data/base';
import { character, faction, listed } from '../rules/common';
import type { Command, Faction } from '../rules/model';
import { Icon } from '../components';
import { FactionCrest } from './Art';
import { HeroPortrait, factionLabel } from './parts';
import { regionName } from './event-text';
import { configErrors, defaultRoster, MODES, playerSeats, ROOM_CODE, sizeOf, startErrors, type Mode, type Proposal, type RoomView, type TableConfig } from '../multiplayer/online';
import { inviteLink, multiplayerAvailable, savedName, type Online } from '../multiplayer/useOnline';

const SIDES = ['horde', 'alliance'] as const, first = (id: string) => character(p, id).name.split(' ')[0];
const ENDINGS = [{ overlordOnly: false, title: 'Final battle after turn 30', note: 'Standard rules' }, { overlordOnly: true, title: 'Play until the Overlord falls', note: 'Variant · page 37' }] as const;
export const defaultTable = (): TableConfig => ({ mode: 'coop2', roster: defaultRoster(DEFAULT_SETUP.roster, 4), overlord: DEFAULT_SETUP.overlord, side: 'horde', variants: { overlordOnly: false } });
export const modeTitle = (config: Pick<TableConfig, 'mode' | 'roster'>) => MODES.find(m => m.id === config.mode)!.title + (config.mode === 'pvp' ? ` · ${sizeOf(config)} characters` : '');
const memberName = (room: RoomView, id?: string) => room.members.find(m => m.id === id)?.name ?? 'A player';

/** The table as the host lays it out: who plays whom, with which characters, against which Overlord. */
export function TableEditor({ config, onChange, disabled = false }: { config: TableConfig; onChange: (next: TableConfig) => void; disabled?: boolean }) {
 const size = sizeOf(config), of = (side: Faction) => config.roster.filter(id => faction(p, id) === side);
 const setMode = (mode: Mode) => { const next = mode === 'coop2' ? 4 : mode === 'coop3' ? 6 : size; onChange({ ...config, mode, roster: next === size ? config.roster : defaultRoster(DEFAULT_SETUP.roster, next) }); };
 const setSize = (n: 4 | 6) => { if (n !== size) onChange({ ...config, roster: defaultRoster(DEFAULT_SETUP.roster, n) }); };
 const swap = (from: string, to: string) => onChange({ ...config, roster: config.roster.map(id => id === from ? to : id) });
 return <div className="online-table-editor">
  <div className="online-modes" role="radiogroup" aria-label="Game mode">{MODES.map(m => <button key={m.id} type="button" role="radio" aria-checked={config.mode === m.id} className={config.mode === m.id ? 'selected' : ''} disabled={disabled} onClick={() => setMode(m.id)}>
   <Icon name={m.id === 'pvp' ? 'swords' : 'users'} size={20}/><span><strong>{m.title}</strong><em>{m.tag}</em><small>{m.note}</small></span></button>)}</div>
  <div className="online-options">
   {config.mode === 'pvp'
    ? <div className="online-pick" role="radiogroup" aria-label="Table size"><span>Table size</span>{([4, 6] as const).map(n => <button key={n} type="button" role="radio" aria-checked={size === n} className={size === n ? 'selected' : ''} disabled={disabled} onClick={() => setSize(n)}>{n} characters · {n / 2} against {n / 2}</button>)}</div>
    : <div className="online-pick" role="radiogroup" aria-label="The players’ faction"><span>Players are the</span>{SIDES.map(v => <button key={v} type="button" role="radio" aria-checked={config.side === v} className={`${v}${config.side === v ? ' selected' : ''}`} disabled={disabled} onClick={() => onChange({ ...config, side: v })}><FactionCrest faction={v}/>{factionLabel(v)}</button>)}</div>}
   <div className="online-roster">{SIDES.map(side => <fieldset key={side} className={side} disabled={disabled}><legend><FactionCrest faction={side}/>{factionLabel(side)}{config.mode !== 'pvp' && <i>{config.side === side ? 'Players' : 'AI'}</i>}</legend>
    {of(side).map((id, i) => <label key={id}><HeroPortrait id={id} small/><select aria-label={`${factionLabel(side)} character ${i + 1}`} value={id} onChange={e => swap(id, e.target.value)}>{p.characters.filter(c => c.faction === side && (c.id === id || !config.roster.includes(c.id))).map(c => <option key={c.id} value={c.id}>{c.name} · {c.classId}</option>)}</select></label>)}</fieldset>)}</div>
   <div className="online-rules">
    <label>Overlord<select aria-label="Overlord" value={config.overlord} disabled={disabled} onChange={e => onChange({ ...config, overlord: e.target.value })}>{p.overlords.map(o => <option key={o.id} value={o.id}>{o.name}</option>)}</select></label>
    <label>The campaign ends<select aria-label="How the campaign ends" value={config.variants?.overlordOnly ? 'overlord' : 'final'} disabled={disabled} onChange={e => onChange({ ...config, variants: { ...config.variants, overlordOnly: e.target.value === 'overlord' } })}>{ENDINGS.map(e => <option key={e.title} value={e.overlordOnly ? 'overlord' : 'final'}>{e.title} · {e.note}</option>)}</select></label>
    <label className="online-check"><input type="checkbox" checked={!!config.variants?.deadlyPvp} disabled={disabled} onChange={e => onChange({ ...config, variants: { ...config.variants, deadlyPvp: e.target.checked } })}/>Deadly PvP <small>optional rule · page 37</small></label>
   </div>
  </div>
 </div>;
}

/** Whether this address can host online tables at all, asked once when the choice is first shown. */
function useServer() { const [ok, setOk] = useState<boolean>(); useEffect(() => { let live = true; void multiplayerAvailable().then(v => { if (live) setOk(v); }); return () => { live = false; }; }, []); return ok; }
const NoServer = () => <p className="online-notice" role="alert"><Icon name="help" size={16}/>Online play needs the game server, and this address serves the single-player game only. Open the game from its multiplayer address to host or join a table.</p>;

/** The host's first step: the table and a name. The room and its link follow. */
export function OnlineSetup({ net, onJoinCode }: { net: Online; onJoinCode: (code: string) => void }) {
 const [config, setConfig] = useState(defaultTable), [name, setName] = useState(savedName), [code, setCode] = useState(''), server = useServer();
 const errors = configErrors(p, config), busy = net.status !== 'idle', tidy = code.trim().toUpperCase();
 return <div className="online-setup">
  <header><span className="sheet-eyebrow">PLAY ONLINE · YOU ARE THE HOST</span><h3>Open a table for your friends.</h3><p>Choose who plays whom, create the room, and share its link. Everyone joins from their own device and takes a seat.</p></header>
  {server === false && <NoServer/>}
  <TableEditor config={config} onChange={setConfig} disabled={busy}/>
  {errors.length > 0 && <p className="online-notice" role="alert"><Icon name="help" size={16}/>{errors[0]}</p>}
  {net.error && <p className="online-notice" role="alert"><Icon name="help" size={16}/>{net.error}</p>}
  <form className="online-join-code" onSubmit={e => { e.preventDefault(); if (ROOM_CODE.test(tidy)) onJoinCode(tidy); }}>
   <label>Invited to a table? Enter its code<input value={code} maxLength={6} placeholder="ABC234" autoCapitalize="characters" spellCheck={false} onChange={e => setCode(e.target.value)}/></label>
   <button className="quiet-button" disabled={!ROOM_CODE.test(tidy)}>Join that room</button>
  </form>
  <form className="online-create" onSubmit={e => { e.preventDefault(); if (name.trim() && !errors.length && !busy) net.create(name.trim(), config); }}>
   <label>Your name<input value={name} maxLength={24} autoComplete="nickname" placeholder="How the others will see you" onChange={e => setName(e.target.value)}/></label>
   <button className="gold-button" disabled={!name.trim() || errors.length > 0 || busy || server === false}>{busy ? 'Opening the room…' : 'Create the room'}<Icon name="arrow"/></button>
  </form>
 </div>;
}

/** A guest arriving by link: a name is all that is asked. */
export function JoinRoom({ net, code, onCancel }: { net: Online; code: string; onCancel: () => void }) {
 const [name, setName] = useState(savedName), busy = net.status !== 'idle', server = useServer();
 return <div className="dialog-content online-join">
  <p>You are invited to room <strong className="online-code">{code}</strong>. Enter the name the others will see; you choose your character in the room.</p>
  {server === false && <NoServer/>}
  {net.error && <p className="online-notice" role="alert"><Icon name="help" size={16}/>{net.error}</p>}
  <form className="online-create" onSubmit={e => { e.preventDefault(); if (name.trim() && !busy) net.join(code, name.trim()); }}>
   <label>Your name<input autoFocus value={name} maxLength={24} autoComplete="nickname" onChange={e => setName(e.target.value)}/></label>
   <button className="gold-button" disabled={!name.trim() || busy || server === false}>{busy ? 'Joining…' : 'Join the room'}<Icon name="arrow"/></button>
  </form>
  <button type="button" className="quiet-button" onClick={onCancel}>Not now · play on this device</button>
 </div>;
}

/** The room's link, with a button that copies it. */
export function InviteLink({ room }: { room: string }) {
 const [copied, setCopied] = useState(false), link = inviteLink(room), field = useRef<HTMLInputElement>(null);
 useEffect(() => { if (!copied) return; const t = setTimeout(() => setCopied(false), 2500); return () => clearTimeout(t); }, [copied]);
 // The clipboard of a page served over plain HTTP is closed to scripts: there the link is selected in its field and copied as a
 // keyboard copy would, and if that is refused too it stays selected for the player to copy.
 const copy = async () => {
  try { await navigator.clipboard.writeText(link); setCopied(true); return; } catch { /* try the field */ }
  try { field.current?.focus(); field.current?.select(); if (document.execCommand('copy')) setCopied(true); } catch { /* the link is selected: it can be copied by hand */ }
 };
 return <div className="online-invite"><span><small>Invite link · room <b className="online-code">{room}</b></small><input ref={field} readOnly aria-label="Invite link" value={link} onFocus={e => e.currentTarget.select()}/></span>
  <button type="button" className="gold-button" onClick={() => { void copy(); }}><Icon name={copied ? 'check' : 'layers'} size={15}/>{copied ? 'Copied' : 'Copy link'}</button></div>;
}

const Presence = ({ online }: { online: boolean }) => <i className={`online-dot${online ? ' on' : ''}`} role="img" aria-label={online ? 'Connected' : 'Away'}/>;

/** Before the game: everyone who has the link takes a seat, and the host begins. */
export function Lobby({ net, room, onLeave }: { net: Online; room: RoomView; onLeave: () => void }) {
 const host = room.host === net.me, me = room.members.find(m => m.id === net.me), open = playerSeats(p, room.config), errors = startErrors(p, room.config, room.members);
 const holder = (seat: string) => room.members.find(m => m.seats.includes(seat));
 const take = (seat: string) => { const mine = me?.seats ?? []; net.send({ t: 'seats', seats: mine.includes(seat) ? mine.filter(id => id !== seat) : mine.length && faction(p, mine[0]) !== faction(p, seat) ? [seat] : [...mine, seat] }); };
 return <div className="online-lobby">
  <InviteLink room={room.id}/>
  {net.error && <p className="online-notice" role="alert"><Icon name="help" size={16}/>{net.error}</p>}
  <section className="online-seats" aria-label="Seats"><h4>{modeTitle(room.config)} <small>Take a seat · click your seat again to leave it</small></h4>
   <div>{SIDES.map(side => <div key={side} className={`online-side ${side}`}><h5><FactionCrest faction={side}/>{factionLabel(side)}</h5>
    {room.config.roster.filter(id => faction(p, id) === side).map(id => { const c = character(p, id), who = holder(id), mine = who?.id === net.me, closed = !open.includes(id);
     return <button key={id} type="button" className={`online-seat${mine ? ' mine' : ''}${who ? ' taken' : ''}${closed ? ' closed' : ''}`} disabled={closed || !!who && !mine} aria-pressed={mine} onClick={() => take(id)}>
      <HeroPortrait id={id} small/><span><strong>{c.name}</strong><small>{c.classId} · {c.race}</small></span>
      <b>{closed ? 'AI' : mine ? 'You' : who ? who.name : room.config.mode === 'pvp' ? 'Open · AI if nobody sits' : 'Open'}</b></button>; })}</div>)}</div></section>
  <section className="online-members" aria-label="Players in the room"><h4>In the room</h4><ul>{room.members.map(m => <li key={m.id}><Presence online={m.online}/><strong>{m.name}{m.id === net.me && ' (you)'}</strong><small>{m.id === room.host ? 'Host · ' : ''}{m.seats.length ? listed(m.seats.map(first)) : 'no seat yet'}</small>
   {host && m.id !== net.me && <button type="button" className="quiet-button" onClick={() => net.send({ t: 'kick', member: m.id })}>Remove</button>}</li>)}</ul></section>
  {host && <details className="online-change"><summary>Change the table</summary><TableEditor config={room.config} onChange={config => net.send({ t: 'configure', config })}/></details>}
  <footer className="online-lobby-actions">
   {host ? <><button type="button" className="gold-button" disabled={errors.length > 0} onClick={() => net.send({ t: 'start' })}>Begin the campaign<Icon name="arrow"/></button><p role="status">{errors[0] ?? (room.bots.length ? `The AI plays ${listed(room.bots.map(first))}.` : 'Every character has a player.')}</p></>
    : <p role="status"><Icon name="users" size={15}/>{me?.seats.length ? `Waiting for ${memberName(room, room.host)} to begin the campaign.` : 'Take a seat. The host begins when everyone is ready.'}</p>}
   <button type="button" className="quiet-button" onClick={onLeave}>Leave the room</button>
  </footer>
 </div>;
}

/** The room during the game: who is here, the link, and what the host can do for a player who is away. */
export function RoomPanel({ net, room, onLeave }: { net: Online; room: RoomView; onLeave: () => void }) {
 const host = room.host === net.me;
 return <section className="online-room-panel" aria-label="Online room">
  <h4><Icon name="users" size={16}/>Online table · {modeTitle(room.config)}{net.status === 'reconnecting' && <em>Reconnecting…</em>}</h4>
  <InviteLink room={room.id}/>
  <ul className="online-members-list">{room.members.map(m => { const stand = room.standins.includes(m.id);
   return <li key={m.id}><Presence online={m.online}/><strong>{m.name}{m.id === net.me && ' (you)'}</strong><small>{m.id === room.host ? 'Host · ' : ''}{m.seats.length ? listed(m.seats.map(first)) : 'watching'}{stand ? ' · AI plays for now' : ''}{room.driver === m.id && room.bots.length > 0 ? ' · runs the AI' : ''}</small>
    {host && !m.online && m.seats.length > 0 && <button type="button" className="quiet-button" onClick={() => net.send({ t: 'standin', member: m.id, on: !stand })}>{stand ? 'Wait for the player' : 'Let the AI play'}</button>}</li>; })}
   {room.bots.length > 0 && <li><i className="online-dot ai"/><strong>AI</strong><small>{listed(room.bots.map(first))}</small></li>}</ul>
  <p className="muted">The server keeps the campaign: close the tab and come back with the same link on this device, and you are in your seat again.</p>
  <button type="button" className="quiet-button" onClick={onLeave}>Leave this table</button>
 </section>;
}

/** What a command asks of another player, in a sentence. */
function proposalText(c: Command, by: string, mine: string[]): ReactNode {
 const you = (ids: string[]) => listed(ids.filter(id => mine.includes(id)).map(first));
 if (c.type === 'trade') return <><strong>{by}</strong> offers a trade between <strong>{first(c.hero)}</strong> and <strong>{first(c.to)}</strong>: {first(c.hero)} gives {[...c.items.map(id => p.cards.find(v => v.id === id)?.name ?? id), ...(c.gold ? [`${c.gold} gold`] : [])].join(', ') || 'nothing'} and receives {[...c.receiveItems.map(id => p.cards.find(v => v.id === id)?.name ?? id), ...(c.receiveGold ? [`${c.receiveGold} gold`] : [])].join(', ') || 'nothing'}.</>;
 if (c.type === 'portal') return <><strong>{by}</strong> opens a portal with <strong>{first(c.hero)}</strong> and asks <strong>{you(c.allies)}</strong> to step through.</>;
 if (c.type === 'summon') return <><strong>{by}</strong> wants <strong>{first(c.hero)}</strong> to summon <strong>{first(c.target)}</strong> to their side.</>;
 if (c.type === 'challenge') return <><strong>{by}</strong> asks <strong>{you(c.allies)}</strong> to join <strong>{first(c.hero)}</strong>’s challenge{c.region ? ` in ${regionName(c.region)}` : ''}.</>;
 if (c.type === 'reward') return <><strong>{by}</strong> hands <strong>{p.cards.find(v => v.id === c.card)?.name ?? 'an item'}</strong> to <strong>{first(c.hero)}</strong>{c.discard ? `, who would discard ${p.cards.find(v => v.id === c.discard)?.name ?? 'an item'} for it` : ''}.</>;
 if (c.type === 'claim-relic') return <><strong>{by}</strong> wants <strong>{first(c.hero)}</strong> to take the relic.</>;
 return <><strong>{by}</strong> asks for your agreement.</>;
}
/** Another player's request about one of this player's characters: a trade, a portal, a summons. (A challenge has its own dialog.) */
export function ProposalAsk({ room, proposal, mine, onAnswer }: { room: RoomView; proposal: Proposal; mine: string[]; onAnswer: (accept: boolean) => void }) {
 return <div className="dialog-content online-proposal"><p>{proposalText(proposal.command, memberName(room, proposal.by), mine)}</p>
  <div className="invite-actions"><button type="button" className="gold-button" onClick={() => onAnswer(true)}>Agree<Icon name="check" size={15}/></button><button type="button" className="quiet-button" onClick={() => onAnswer(false)}>Decline</button></div></div>;
}
/** The asker waits: who has not answered yet, and a way to take the request back. */
export function ProposalWait({ room, proposal, onCancel }: { room: RoomView; proposal: Proposal; onCancel: () => void }) {
 const waiting = proposal.required.filter(id => !proposal.approvals.includes(id)).map(id => memberName(room, id));
 return <div className="online-waiting asking" role="status"><Icon name="users" size={16}/><span>Waiting for {listed(waiting)} to answer<small>{proposal.command.type === 'trade' ? 'A trade offer' : proposal.command.type === 'challenge' ? 'A call to a joint challenge' : proposal.command.type === 'reward' ? 'An item for their character' : 'A request'}</small></span><button type="button" className="quiet-button" onClick={onCancel}>Take it back</button></div>;
}
