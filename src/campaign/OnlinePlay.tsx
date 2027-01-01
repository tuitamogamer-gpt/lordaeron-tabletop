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
import { BackupText } from './SaveManager';
import { HeroPortrait, factionLabel } from './parts';
import { regionName } from './event-text';
import { configErrors, defaultRoster, MODES, playerSeats, sizeOf, startErrors, type Mode, type Proposal, type RoomView, type TableConfig } from '../multiplayer/online';
import { inviteLink, recentRooms, roomCode, savedName } from '../multiplayer/rooms';
import { multiplayerPage, serverAvailability, type Availability, type Online } from '../multiplayer/useOnline';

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

function useServer() {
 const [state, setState] = useState<Availability>('checking'), [attempt, setAttempt] = useState(0);
 const retry = () => { setState('checking'); setAttempt(n => n + 1); };
 useEffect(() => {
  if (multiplayerPage()) { setState('static'); return; }
  const controller = new AbortController();
  const timeout = setTimeout(() => { controller.abort(); setState('unavailable'); }, 6000);
  void serverAvailability(controller.signal).then(next => {
   clearTimeout(timeout);
   if (!controller.signal.aborted) setState(next);
  });
  window.addEventListener('online', retry);
  return () => { clearTimeout(timeout); controller.abort(); window.removeEventListener('online', retry); };
 }, [attempt]);
 return { state, retry, down: state === 'unavailable' || state === 'static' };
}

function ServerStatus({ server }: { server: ReturnType<typeof useServer> }) {
 if (server.down) return <div className="online-notice" role="alert">
  <Icon name="help" size={16}/>
  <span>{server.state === 'static' ? 'This address only hosts the local game. Open the multiplayer server to play online.' : 'Cannot reach the game server. Check your connection and try again.'}</span>
  <button type="button" className="quiet-button" onClick={server.retry}>Retry</button>
 </div>;
 return <span className="online-health" role="status"><i className={`online-dot${server.state === 'ready' ? ' on' : ''}`}/>{server.state === 'ready' ? 'Server available' : 'Checking server…'}</span>;
}

function PreviousRooms({ onJoinCode, disabled }: { onJoinCode: (code: string) => void; disabled: boolean }) {
 const rooms = recentRooms();
 if (!rooms.length) return null;
 return <section className="online-recent" aria-label="Recent rooms">
  <span className="sheet-eyebrow">Rejoin</span>
  <div>{rooms.map(({ id, name, overlord, started }) => {
   const boss = p.overlords.find(o => o.id === overlord);
   return <button key={id} type="button" className="quiet-button" disabled={disabled} onClick={() => onJoinCode(id)}
    aria-label={`Rejoin room ${id}${name ? ' as ' + name : ''}`}>
    <span className="online-code">{id}</span>{name && <span>{name}</span>}
    {boss && <small>{started ? boss.name : 'Lobby'}</small>}<Icon name="right" size={14}/>
   </button>;
  })}</div>
 </section>;
}

/** Joining a table should be possible without scrolling through the host's settings. */
export function OnlineSetup({ net, onJoinCode }: { net: Online; onJoinCode: (code: string) => void }) {
 const [config, setConfig] = useState(defaultTable), [name, setName] = useState(savedName), [code, setCode] = useState('');
 const server = useServer(), errors = configErrors(p, config), busy = net.status !== 'idle', target = roomCode(code);
 const [edited, setEdited] = useState(false);
 const invalid = edited && !!code.trim() && !target;
 const disabled = busy || server.down, canCreate = !disabled && !!name.trim() && !errors.length;
 return <div className="online-setup">
  <div className="online-settings">
   <div className="online-entry">
    <header>
     {!server.down && <ServerStatus server={server}/>}
     <h3>Host a campaign</h3>
     <p>Choose the rules, then share the room link with your friends.</p>
    </header>
    <form className="online-join-code" onSubmit={e => { e.preventDefault(); setEdited(true); if (target && !disabled) onJoinCode(target); }}>
     <label>Room code or invite link<input value={code} maxLength={2048} placeholder="ABC234 or paste a link" autoComplete="off" autoCapitalize="characters" spellCheck={false}
      aria-invalid={invalid} aria-describedby={invalid ? 'invalid-room' : undefined} disabled={busy}
      onChange={e => { setCode(e.target.value); setEdited(e.target.value.trim().length >= 6); }} onBlur={() => setEdited(true)}/></label>
     <button className="quiet-button" disabled={!target || disabled}>Join room<Icon name="right" size={15}/></button>
     {invalid && <small id="invalid-room" role="alert">Use the six characters from the invitation, or paste the full link.</small>}
    </form>
   </div>
   {server.down && <ServerStatus server={server}/>}
   <PreviousRooms disabled={disabled} onJoinCode={onJoinCode}/>
   <TableEditor config={config} onChange={setConfig} disabled={busy}/>
  </div>
  <form className="online-create" onSubmit={e => { e.preventDefault(); if (canCreate) net.create(name.trim(), config); }}>
   {(net.error || errors.length > 0) && <p className="online-notice" role="alert"><Icon name="help" size={16}/>{net.error || errors[0]}</p>}
   <label>Your name<input value={name} maxLength={24} autoComplete="nickname" placeholder="How the others will see you" disabled={busy} onChange={e => setName(e.target.value)}/></label>
   {busy && <button type="button" className="quiet-button" onClick={net.leave}>Cancel</button>}
   <button className="gold-button" disabled={!canCreate}>{busy ? 'Connecting…' : 'Create the room'}<Icon name="arrow"/></button>
  </form>
 </div>;
}

/** A guest arriving by link: a name is all that is asked. */
export function JoinRoom({ net, code, onCancel }: { net: Online; code: string; onCancel: () => void }) {
 const [name, setName] = useState(savedName), server = useServer(), remote = multiplayerPage(code);
 const busy = net.status !== 'idle', canJoin = !busy && !server.down && !!name.trim();
 return <div className="dialog-content online-join">
  <p>You are invited to room <strong className="online-code">{code}</strong>. {remote ? 'Open the multiplayer server to take your seat.' : 'Choose a name the other players will see. You can pick your character in the lobby.'}</p>
  {remote ? <a className="gold-button" href={remote}>Open room {code}</a> : <>
   <ServerStatus server={server}/>
   {net.error && <p className="online-notice" role="alert"><Icon name="help" size={16}/>{net.error}</p>}
   <form className="online-create" onSubmit={e => { e.preventDefault(); if (canJoin) net.join(code, name.trim()); }}>
    <label>Your name<input autoFocus value={name} maxLength={24} autoComplete="nickname" disabled={busy} onChange={e => setName(e.target.value)}/></label>
    <button className="gold-button" disabled={!canJoin}>{busy ? 'Joining…' : 'Join the room'}<Icon name="arrow"/></button>
   </form>
  </>}
  <button type="button" className="quiet-button" onClick={onCancel}>Not now · play on this device</button>
 </div>;
}

export function ConnectionNotice({ net }: { net: Online }) {
 return <div className="online-connection" role="status">
  <Icon name="reset" size={17}/>
  <span>{net.status === 'connecting' ? 'Restoring your seat…' : 'Connection lost. Reconnecting…'}<small>Moves will resume when the table is in sync.</small></span>
  <button type="button" className="quiet-button" onClick={net.resync}>Retry now</button>
 </div>;
}

function SeatStorageNotice() {
 return <p className="online-notice" role="alert">This browser could not save your seat. Keep this tab open to stay in the game.</p>;
}

/** The room's link, with a button that copies it. */
export function InviteLink({ room }: { room: string }) {
 const [copied, setCopied] = useState(false), [manual, setManual] = useState(false), link = inviteLink(room), field = useRef<HTMLInputElement>(null);
 useEffect(() => { if (!copied) return; const t = setTimeout(() => setCopied(false), 2500); return () => clearTimeout(t); }, [copied]);
 // The clipboard of a page served over plain HTTP is closed to scripts: there the link is selected in its field and copied as a
 // keyboard copy would, and if that is refused too it stays selected for the player to copy.
 const copy = async () => {
  setManual(false);
  try { await navigator.clipboard.writeText(link); setCopied(true); return; } catch { /* try the field */ }
  try { field.current?.focus(); field.current?.select(); if (document.execCommand('copy')) { setCopied(true); return; } } catch { /* the link is selected: it can be copied by hand */ }
  setManual(true);
 };
 return <div className="online-invite"><span><small>Invite link · room <b className="online-code">{room}</b></small><input ref={field} readOnly aria-label="Invite link" value={link} onFocus={e => e.currentTarget.select()}/>
  {manual && <span role="status">Copy the selected link or share the six-character room code.</span>}</span>
  <button type="button" className="gold-button" aria-live="polite" onClick={() => { void copy(); }}><Icon name={copied ? 'check' : 'layers'} size={15}/>{copied ? 'Copied' : 'Copy link'}</button></div>;
}

const Presence = ({ online }: { online: boolean }) => <i className={`online-dot${online ? ' on' : ''}`} role="img" aria-label={online ? 'Connected' : 'Away'}/>;

/** Before the game: everyone who has the link takes a seat, and the host begins. */
export function Lobby({ net, room, onLeave }: { net: Online; room: RoomView; onLeave: () => void }) {
 const host = room.host === net.me, me = room.members.find(m => m.id === net.me), open = playerSeats(p, room.config), errors = startErrors(p, room.config, room.members);
 const connected = net.status === 'open';
 const boss = p.overlords.find(o => o.id === room.config.overlord);
 const holder = (seat: string) => room.members.find(m => m.seats.includes(seat));
 const take = (seat: string) => { const mine = me?.seats ?? []; net.send({ t: 'seats', seats: mine.includes(seat) ? mine.filter(id => id !== seat) : mine.length && faction(p, mine[0]) !== faction(p, seat) ? [seat] : [...mine, seat] }); };
 return <div className="online-lobby">
  {!connected && <ConnectionNotice net={net}/>}
  {!net.seatSaved && <SeatStorageNotice/>}
  <InviteLink room={room.id}/>
  {net.error && <p className="online-notice" role="alert"><Icon name="help" size={16}/>{net.error}</p>}
  <section className="online-seats" aria-label="Seats"><h4>{modeTitle(room.config)} <small>Take a seat · click your seat again to leave it</small></h4>
   <p className="online-objective"><strong>{boss?.name}</strong> · {room.config.variants?.overlordOnly ? ENDINGS[1].title : ENDINGS[0].title}{room.config.variants?.deadlyPvp && ' · Deadly PvP'}</p>
   <div>{SIDES.map(side => <div key={side} className={`online-side ${side}`}><h5><FactionCrest faction={side}/>{factionLabel(side)}</h5>
    {room.config.roster.filter(id => faction(p, id) === side).map(id => { const c = character(p, id), who = holder(id), mine = who?.id === net.me, closed = !open.includes(id);
     return <button key={id} type="button" className={`online-seat${mine ? ' mine' : ''}${who ? ' taken' : ''}${closed ? ' closed' : ''}`} disabled={!connected || closed || !!who && !mine} aria-pressed={mine} onClick={() => take(id)}>
      <HeroPortrait id={id} small/><span><strong>{c.name}</strong><small>{c.classId} · {c.race}</small></span>
      <b title={who?.name}>{closed ? 'AI' : mine ? 'You' : who ? who.name : room.config.mode === 'pvp' ? 'Open · AI if nobody sits' : 'Open'}</b></button>; })}</div>)}</div></section>
  <section className="online-members" aria-label="Players in the room"><h4>In the room</h4><ul>{room.members.map(m => <li key={m.id}><Presence online={m.online}/><strong>{m.name}{m.id === net.me && ' (you)'}</strong><small>{m.id === room.host ? 'Host · ' : ''}{m.seats.length ? listed(m.seats.map(first)) : 'no seat yet'}</small>
   {!m.online && <small>Away</small>}
   {host && m.id !== net.me && <button type="button" className="quiet-button" disabled={!connected} aria-label={`Remove ${m.name}`} onClick={() => net.send({ t: 'kick', member: m.id })}>Remove</button>}</li>)}</ul></section>
  {host && <details className="online-change"><summary>Change the table</summary><TableEditor config={room.config} disabled={!connected} onChange={config => net.send({ t: 'configure', config })}/></details>}
  <footer className="online-lobby-actions">
   {host ? <><button type="button" className="gold-button" disabled={!connected || errors.length > 0} onClick={() => net.send({ t: 'start' })}>Begin the campaign<Icon name="arrow"/></button><p role="status">{errors[0] ?? (room.bots.length ? `The AI plays ${listed(room.bots.map(first))}.` : 'Every character has a player.')}</p></>
    : <p role="status"><Icon name="users" size={15}/>{me?.seats.length ? `Waiting for ${memberName(room, room.host)} to begin the campaign.` : 'Take a seat. The host begins when everyone is ready.'}</p>}
   <button type="button" className="quiet-button" onClick={onLeave}>Leave the room</button>
  </footer>
 </div>;
}

/** The room during the game: who is here, the link, and what the host can do for a player who is away. */
export function RoomPanel({ net, room, onLeave, onExport, exported }: {
 net: Online; room: RoomView; onLeave: () => void; onExport: () => void; exported: string;
}) {
 const host = room.host === net.me;
 return <section className="online-room-panel" aria-label="Online room">
  <h4><Icon name="users" size={16}/>Online table · {modeTitle(room.config)}</h4>
  {net.status !== 'open' && <ConnectionNotice net={net}/>}
  <InviteLink room={room.id}/>
  <ul className="online-members-list">{room.members.map(m => { const stand = room.standins.includes(m.id);
   return <li key={m.id}><Presence online={m.online}/><strong>{m.name}{m.id === net.me && ' (you)'}</strong><small>{m.id === room.host ? 'Host · ' : ''}{m.seats.length ? listed(m.seats.map(first)) : 'watching'}{stand ? ' · AI plays for now' : ''}{room.driver === m.id && room.bots.length > 0 ? ' · runs the AI' : ''}</small>
    {!m.online && <small>Away</small>}
    {host && !m.online && m.seats.length > 0 && <button type="button" className="quiet-button" disabled={net.status !== 'open'} onClick={() => net.send({ t: 'standin', member: m.id, on: !stand })}>{stand ? 'Wait for the player' : 'Let the AI play'}</button>}</li>; })}
   {room.bots.length > 0 && <li><i className="online-dot ai"/><strong>AI</strong><small>{listed(room.bots.map(first))}</small></li>}</ul>
  {net.seatSaved ? <p className="muted">The server saves every move. Return on this browser with the same link or choose your room in Play online.</p> : <SeatStorageNotice/>}
  <div className="online-room-actions">
   {host && <button type="button" className="quiet-button" onClick={onExport}><Icon name="download" size={16}/>Export offline copy</button>}
   <button type="button" className="quiet-button" onClick={onLeave}>Leave this table</button>
  </div>
  {host && <p className="muted">An offline copy contains confirmed moves only. Import it as a local game. Room access and player seats stay on the server.</p>}
  {host && <BackupText value={exported}/>}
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
