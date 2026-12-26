import { useState } from 'react';
import { Icon } from '../components';
import { BASE_PACK as p } from '../data/base';
import { capacity, card, character } from '../rules/common';
import { bagSize, townOperations } from '../rules/inventory';
import type { Command, Hero, TownOperation } from '../rules/model';
import { CardThumbnail, pretty } from './parts';
import { byTouch } from './pointer';
import { DiscardPicker } from './EventChoices';
import { GameIcon } from './GameIcon';
import { RecoveryPicker } from './RestEditor';
import { MarketPrice, marketPageSize as pageSize } from './MerchantTable';
import { itemFit } from './trade';

const shelves = { buy: 'Buy items', sell: 'Sell items', train: 'Learn powers' };
const verbs = { buy: 'Buy', sell: 'Sell', train: 'Learn' };
const price = (op: TownOperation) => {
 const amount = card(p, op.card).price;
 return op.op === 'sell' ? `+${Math.ceil(amount / 2)}` : `−${amount}`;
};

export default function TownEditor({ hero, merchant, send, busy }: {
 hero: Hero; merchant: string[]; send: (c: Command) => void; busy: boolean;
}) {
 const [operations, setOperations] = useState<TownOperation[]>([]), [recoverAfter, setRecoverAfter] = useState(0);
 const [health, setHealth] = useState(Math.max(0, Math.min(hero.level, capacity(p, hero).health - hero.health)));
 const [shelf, setShelf] = useState<keyof typeof shelves>(merchant.length ? 'buy' : 'train'), [page, setPage] = useState(0);
 const [discards, setDiscards] = useState<Record<string, string>>({}), [error, setError] = useState('');

 // The chosen order matters if a sale changes a stat cap. Calculate the split at that exact point.
 const beforeRecovery = structuredClone(hero), preview = structuredClone(hero), market = { merchant: [...merchant] };
 if (recoverAfter > 0) {
  try { townOperations(p, { merchant: [...merchant] }, beforeRecovery, 0, operations.slice(0, recoverAfter), -1); }
  catch { /* The full preview reports invalid transactions below. */ }
 }
 const cap = capacity(p, beforeRecovery), maxRecovery = Math.max(0, Math.min(hero.level, cap.health - beforeRecovery.health));
 const recoveryHealth = recoverAfter < 0 ? 0 : Math.min(health, maxRecovery);
 let invalid = '';
 try { townOperations(p, market, preview, recoveryHealth, operations, recoverAfter); }
 catch (e) { invalid = (e as Error).message; }
 const add = (op: TownOperation) => {
  try {
   const next = [...operations, op];
   townOperations(p, { merchant: [...merchant] }, structuredClone(hero), recoveryHealth, next, recoverAfter);
   setOperations(next);
   setDiscards({});
   setError('');
  } catch (e) { setError((e as Error).message); }
 };
 const undo = () => {
  setRecoverAfter(Math.min(recoverAfter, operations.length - 1));
  setOperations(operations.slice(0, -1));
  setDiscards({});
  setError('');
 };
 const selling = [...preview.bag, ...preview.slots.flatMap(s => [s.card, ...s.addons].filter((id): id is string => !!id))]
  .filter(id => card(p, id).kind === 'item' && !card(p, id).soulbound);
 const training = p.cards.filter(c => c.kind === 'power' && !c.printed && c.classId === character(p, hero.id).classId &&
  !preview.learned.includes(c.id) && c.level <= hero.level).map(c => c.id);
 const stock = { buy: market.merchant, sell: selling, train: training }[shelf];
 const pages = Math.max(1, Math.ceil(stock.length / pageSize)), visiblePage = Math.min(page, pages - 1);
 const last = operations.at(-1), total = operations.length, noun = total === 1 ? 'transaction' : 'transactions';
 const recovered = preview.health > hero.health || preview.energy > hero.energy;
 const touch = byTouch();
 return <div className="dialog-content compact-town town-flow">
  <div className="town-preparation">
   <div className="transaction-summary" aria-live="polite">
    <strong><GameIcon name="gold" size={21} />{hero.gold !== preview.gold && `${hero.gold} → `}{preview.gold} gold <small>· Bag {bagSize(p, preview.bag)} / 3</small></strong>
    <span>{character(p, hero.id).name} · Health {preview.health} · Energy {preview.energy}</span>
   </div>
   <label className="town-recovery-order">Recovery order
    <select aria-label="Recovery order" disabled={busy} value={recoverAfter} onChange={e => { setRecoverAfter(Number(e.target.value)); setError(''); }}>
     <option value={-1}>Skip recovery</option><option value={0}>Before transactions</option>
     {operations.map((_, i) => <option key={i} value={i + 1}>After transaction {i + 1}</option>)}
    </select>
   </label>
   {recoverAfter < 0 ? <span className="recovery-full">Recovery skipped</span>
    : !maxRecovery && cap.energy <= beforeRecovery.energy ? <span className="recovery-full"><GameIcon name="health" size={20}/>Health and energy are full.</span>
    : <RecoveryPicker hero={beforeRecovery} budget={hero.level} value={recoveryHealth} disabled={busy} onChange={v => { setHealth(v); setError(''); }} />}
  </div>
  <div className="town-shelf-heading">
   <nav className="town-shelves" aria-label="Town services">
    {(Object.keys(shelves) as (keyof typeof shelves)[]).map(id => <button key={id} className="quiet-button" aria-pressed={shelf === id}
     onClick={() => { setShelf(id); setPage(0); setError(''); }}>{shelves[id]}</button>)}
   </nav>
   <span className="town-results" aria-live="polite">{stock.length} {shelf === 'train' ? 'power' : 'item'}{stock.length !== 1 && 's'} · {touch ? 'Tap' : 'Hover over'} a card to read it</span>
  </div>
  <div className={`town-card-grid${shelf === 'buy' ? ' market-row' : ''}`} key={`${shelf}-${visiblePage}`}>
   {stock.slice(visiblePage * pageSize, (visiblePage + 1) * pageSize).map(id => {
    const c = card(p, id), name = pretty(c.name), affordable = shelf === 'sell' || preview.gold >= c.price;
    const fee = shelf === 'sell' ? `+${Math.ceil(c.price / 2)}` : c.price;
    const overflow = shelf === 'buy' && bagSize(p, [...preview.bag, id]) > 3;
    const options = overflow ? [...preview.bag, id].filter(v => !card(p, v).bagExempt) : [];
    const discard = options.includes(discards[id]) ? discards[id] : undefined;
    const disabled = busy || !affordable || (overflow && !discard);
    const fit = shelf === 'buy' ? itemFit(p, preview, id) : undefined;
    const stage = () => add(shelf === 'buy' ? { op: 'buy', card: id, discard } : { op: shelf, card: id });
    // Touch needs the face for inspection. A mouse can also stage sales and powers directly from their faces.
    const direct = shelf !== 'buy' && !touch;
    return <div className="town-card-entry" key={id} role="group" aria-label={name}>
     <CardThumbnail card={c} footer={`${fee} gold`} disabled={direct && disabled} actionLabel={direct ? `${verbs[shelf]} ${name}` : undefined}
      onClick={direct ? stage : undefined} />
     {overflow ? <DiscardPicker label={`Discard to buy ${c.name}`} caption={discard ? `Discard ${pretty(card(p, discard).name)}` : 'Bag full · choose a discard'}
      options={options} value={discard} incoming={id} disabled={busy} onChange={d => d && setDiscards(v => ({ ...v, [id]: d }))} />
      : <span className={`town-fit ${fit?.fit ?? ''}`}>{fit?.text ?? (shelf === 'sell' ? preview.bag.includes(id) ? 'In your bag' : 'Currently equipped' : 'Goes to your spellbook')}</span>}
     <button className="quiet-button" disabled={disabled} aria-label={shelf === 'buy' ? `Add purchase · ${fee} gold` : touch ? `${verbs[shelf]} ${name}` : undefined}
      aria-description={shelf === 'buy' && !affordable ? `${c.price - preview.gold} gold short` : undefined}
      onClick={stage}>{shelf === 'buy' ? <MarketPrice buy gold={preview.gold} price={c.price}/> : `${verbs[shelf]} · ${fee} gold`}</button>
    </div>;
   })}
   {!stock.length && <p className="town-empty-shelf"><Icon name={shelf === 'train' ? 'check' : 'layers'} size={25}/>
    {shelf === 'buy' ? <><strong>The merchant’s shelf is empty</strong><span>Sell an item or learn a new power.</span></>
     : shelf === 'sell' ? <><strong>No items to sell.</strong><span>Soulbound equipment stays with your hero.</span></>
     : <><strong>You’ve learned every available power</strong>{hero.level < 5 && <span>More powers unlock as you gain levels.</span>}</>}
   </p>}
  </div>
  {pages > 1 && <nav className="loadout-pagination" aria-label="Town card pages">
   <button className="quiet-button" disabled={!visiblePage} onClick={() => setPage(visiblePage - 1)}>Previous</button>
   <span>{visiblePage + 1} / {pages}</span>
   <button className="quiet-button" disabled={visiblePage + 1 === pages} onClick={() => setPage(visiblePage + 1)}>Next</button>
  </nav>}
  <footer className="town-transaction-footer">
   <div className="transaction-receipt" aria-live="polite">
    {last ? <details className="transaction-review">
     <summary>{verbs[last.op]} {pretty(card(p, last.card).name)} · {price(last)} gold{last.op === 'buy' && last.discard && ` · Discard ${pretty(card(p, last.discard).name)}`}</summary>
     <ol>{operations.map((op, i) => <li key={i}>{verbs[op.op]} {pretty(card(p, op.card).name)} · {price(op)} gold
      {op.op === 'buy' && op.discard && <small> · discard {pretty(card(p, op.discard).name)}</small>}</li>)}</ol>
    </details> : <><span>No transactions staged</span><small>{recovered ? `Recover ${preview.health - hero.health} health and ${preview.energy - hero.energy} energy.` : 'You’ll spend an action with no benefit.'}</small></>}
   </div>
   {(error || invalid) && <p role="status" className="combat-warning">{error || invalid}</p>}
   <div className="settings-buttons">
    {!!total && <button className="quiet-button" disabled={busy} onClick={undo} aria-label="Remove last entry">Undo last</button>}
    <button className={total || recovered ? 'gold-button' : 'quiet-button'} disabled={!!invalid || busy} aria-label={`Confirm · ${total} ${noun} · 1 action`}
     onClick={() => send({ type: 'town', hero: hero.id, health: recoveryHealth, operations, ...recoverAfter !== 0 ? { recoverAfter } : {} })}>
     {total ? `Confirm ${total} ${noun}` : recovered ? 'Recover only' : 'Visit only'} · 1 action
    </button>
   </div>
  </footer>
 </div>;
}
