import { useMemo, useRef, useState } from 'react';
import { BASE_PACK as p } from '../data/base';
import type { GameView } from '../rules/view';
import { Icon } from '../components';
import { FactionCrest } from './Art';
import { counterOf } from './scan-assets';

export const CHRONICLE_PAGE = 12;
const KINDS = [
 [/begins faction turn|Setup complete|campaign lap|final PvP battle/i, 'turn', 'flag'],
 [/^Event: |Event card|^The Event deck| resolves /i, 'event', 'scroll'],
 [/ is defeated| are defeated/, 'defeat', 'skull'],
 [/ wins the auction /, 'item', 'coins'],
 [/ wins|completed|completes|ends in a draw/, 'victory', 'trophy'],
 [/ challenges? | enters the final battle/, 'combat', 'swords'],
 [/ travels to | opens a Portal| summons /, 'travel', 'walk'],
 [/ rests/, 'rest', 'tent'],
 [/ visits town| learns /, 'town', 'coins'],
 [/\+\d+ XP|level \d/, 'growth', 'spark'],
 [/ takes | gives | receives |auction/, 'item', 'layers'],
] as const;
type Kind = typeof KINDS[number][1] | 'note';
const FILTERS: { label:string; icon:string; kinds?:Kind[] }[] = [
 { label:'All entries', icon:'book' },
 { label:'Highlights', icon:'spark', kinds:['victory', 'defeat', 'growth', 'event', 'item'] },
 { label:'Battles', icon:'swords', kinds:['combat', 'victory', 'defeat'] },
 { label:'Travel', icon:'walk', kinds:['travel'] },
 { label:'Loot & XP', icon:'coins', kinds:['item', 'growth'] },
 { label:'Events', icon:'scroll', kinds:['event'] },
];
const NAMES = new RegExp('(' + p.characters.map(c => c.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|') + ')');
const LAP = /campaign lap (\d+) begins/;
const countText = (n:number) => n + (n === 1 ? ' entry' : ' entries');

function timeline(log:GameView['log']) {
 // The log is capped. In an Overlord campaign a visible lap marker separates two
 // visits to the same turn number. The newest turn is not necessarily the largest.
 const firstLap = log.find(row => LAP.test(row.text))?.text.match(LAP);
 let lap = firstLap ? Number(firstLap[1]) - 1 : 0;
 const turns = new Map<string, { key:string; label:string; side?:string }>();
 const rows = log.map(row => {
  const nextLap = row.text.match(LAP);
  if (nextLap) lap = Number(nextLap[1]);
  const key = lap ? lap + '-' + row.turn : String(row.turn);
  const turn = turns.get(key) ?? { key, label:'Turn ' + row.turn + (lap ? ' · Lap ' + lap : '') };
  if (/begins (the first|faction turn)/.test(row.text)) {
   if (row.text.includes('The Horde begins')) turn.side = 'horde';
   if (row.text.includes('The Alliance begins')) turn.side = 'alliance';
  }
  turns.set(key, turn);
  const text = p.characters.reduce((value,c) => value.replaceAll(c.id,c.name), row.text);
  const classified = KINDS.find(([pattern]) => pattern.test(text));
  return { id:row.id, turn, text, kind:classified?.[1] ?? 'note' as const, icon:classified?.[2] ?? 'book' };
 }).reverse();
 const heroes = p.characters.filter(c => rows.some(row => row.text.includes(c.name)));
 return { rows, turns:[...turns.values()].reverse(), heroes };
}

export default function Chronicle({log}: {log:GameView['log']}) {
 const [query,setQuery] = useState('');
 const [turn,setTurn] = useState('all');
 const [hero,setHero] = useState('');
 const [filter,setFilter] = useState(FILTERS[0]);
 const [page,setPage] = useState(0);
 const list = useRef<HTMLDivElement>(null);
 const { rows, turns, heroes } = useMemo(() => timeline(log), [log]);
 const chosen = heroes.find(c => c.id === hero);
 const selected = turns.find(t => t.key === turn);
 const needle = query.trim().toLowerCase();
 const matches = rows.filter(r => (!selected || r.turn === selected) && r.text.toLowerCase().includes(needle));
 const byKind = ({kinds}:typeof filter, lines:typeof rows) => kinds ? lines.filter(row => kinds.includes(row.kind)) : lines;
 const byHero = (c:typeof chosen, lines:typeof rows) => c ? lines.filter(row => row.text.includes(c.name)) : lines;
 const forHero = byHero(chosen, matches), forKind = byKind(filter, matches);
 const entries = byKind(filter, forHero);
 const pages = Math.max(1, Math.ceil(entries.length / CHRONICLE_PAGE)), current = Math.min(page,pages - 1);
 const offset = current * CHRONICLE_PAGE;
 const groups = new Map<typeof turns[number], typeof rows>();
 for (const row of entries.slice(offset, offset + CHRONICLE_PAGE)) {
  const group = groups.get(row.turn);
  if (group) group.push(row);
  else groups.set(row.turn,[row]);
 }

 const active = !!(query || selected || chosen || filter.kinds);
 function clear() {
  setQuery(''); setTurn('all'); setHero(''); setFilter(FILTERS[0]); setPage(0);
 }
 function pickTurn(key:string) { setTurn(key); setPage(0); }
 function changePage(next:number) {
  // On phones the pager sits at the bottom of the document.
  if (list.current && list.current.getBoundingClientRect().top < 0) list.current.scrollIntoView({block:'start'});
  setPage(next);
 }
 const highlightHelp = 'Wins, defeats, events, items and experience';
 return <section className="journal-page chronicle-flow">
  <header className="chronicle-heading">
   <div><span className="eyebrow">CHRONICLE OF LORDAERON</span><h2>Your party’s story</h2>
    <small>{countText(log.length)}{turns.length > 0 && ' · ' + turns.length + (turns.length === 1 ? ' turn' : ' turns')}</small>
   </div>
   {turns.length > 1 && <div className="chronicle-recent" role="group" aria-label="Recent turns">
    {turns.slice(0,2).map((t,i) =>
     <button key={t.key} aria-pressed={selected === t} onClick={() => pickTurn(selected === t ? 'all' : t.key)}>
      {t.side ? <FactionCrest faction={t.side}/> : <Icon name="flag"/>}
      <span><small>{i ? 'Previous' : 'Latest'}</small> {t.label}</span>
     </button>)}
   </div>}
  </header>
  <div className="chronicle-tools"><div className="chronicle-search">
   <label><Icon name="search" size={16}/><input aria-label="Search the chronicle" placeholder="Search…" value={query} onChange={e => {setQuery(e.target.value); setPage(0);}}/></label>
   <select aria-label="Filter chronicle by turn" value={selected?.key ?? 'all'} onChange={e => pickTurn(e.target.value)}>
    <option value="all">All turns</option>
    {turns.map(t => <option key={t.key} value={t.key}>{t.label}</option>)}
   </select>
  </div>
   {heroes.length > 0 && <div className="chronicle-heroes" role="group" aria-label="Filter chronicle by hero">
    <div>Heroes <span>Entries</span></div>
    {heroes.map(c => {
     const count = byHero(c, forKind).length;
     return <button key={c.id} title={c.name + ' · ' + countText(count)} aria-label={c.name} aria-pressed={chosen === c}
       onClick={() => {setHero(chosen === c ? '' : c.id); setPage(0);}}>
      <img src={counterOf(c.id)} width="32" height="32" alt="" draggable={false}/>
      <span>{c.name}</span><b>{count}</b>
     </button>;
    })}
   </div>}
   {active && <button className="quiet-button" onClick={clear}>Clear filters</button>}
  </div>
  <div className="chronicle-filters" role="group" aria-label="Filter chronicle by category">
   {FILTERS.map(f => <button key={f.label} aria-pressed={filter === f} title={f.label === 'Highlights' ? highlightHelp : undefined}
     onClick={() => {setFilter(f); setPage(0);}}>
    <Icon name={f.icon} size={15}/>{f.label} <b>{byKind(f, forHero).length}</b>
   </button>)}
  </div>
  <div className="chronicle-entries" ref={list} key={[query,turn,hero,filter.label,current].join('/')}>
   {[...groups].map(([t,group]) => <section className="chronicle-turn" key={t.key} aria-label={t.label}>
    <h3>{t.side && <FactionCrest faction={t.side}/>}<span>{t.label}</span>
     <small>{countText(group.length)}{entries.filter(r => r.turn === t).length > group.length && ' on this page'}</small>
    </h3>
    {group.map(row => <article key={row.id} className={'chronicle-' + row.kind}><Icon name={row.icon} size={16}/>
     <p>{row.text.split(NAMES).map((part,i) => i % 2 ? <b key={i}>{part}</b> : part)}</p>
    </article>)}
   </section>)}
   {!entries.length && <p className="flow-empty">{log.length ? 'No entries match your filters.' : 'Your story begins with your first move.'}</p>}
  </div>
  <nav className="flow-pagination" aria-label="Chronicle pages">
   <button className="quiet-button" disabled={!current} onClick={() => changePage(current - 1)}>Previous</button>
   <span role="status">{entries.length > 0 && (offset + 1) + '–' + Math.min(entries.length,offset + CHRONICLE_PAGE) + ' of '}{countText(entries.length)} · {current + 1} / {pages}</span>
   <button className="quiet-button" disabled={current + 1 === pages} onClick={() => changePage(current + 1)}>Next</button>
  </nav>
 </section>;
}
