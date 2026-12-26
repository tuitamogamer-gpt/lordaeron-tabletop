import { useState } from 'react';
import { Icon } from '../components';
import { BASE_PACK as p } from '../data/base';
import { card, character } from '../rules/common';
import type { Hero } from '../rules/model';
import { deckSymbol } from './event-text';
import { GameIcon } from './GameIcon';
import { CardThumbnail, pretty } from './parts';
import { itemFit } from './trade';

export const marketPageSize = 6;

export function MarketPrice({ gold, price, buy = false }: { gold: number; price: number; buy?: boolean }) {
 const balance = gold - price;
 return <span className="market-price" data-short={balance < 0}>
  <strong><GameIcon name="gold" size={19}/>{buy && balance >= 0 && 'Buy · '}{price} gold</strong>
  <small>{balance < 0 ? `${-balance} short` : balance ? `${balance} left` : 'Exact'}</small>
 </span>;
}

export default function MerchantTable({ hero, stock, decks, page, onPage, inspect, onVisit, unavailable }: {
 hero: Hero; stock: string[]; decks: Record<string, number>; page: number; onPage: (page: number) => void;
 inspect: (id: string) => void; onVisit: () => void; unavailable?: string;
}) {
 const [inspected, setInspected] = useState<string>();
 const pages = Math.max(1, Math.ceil(stock.length / marketPageSize));
 const current = Math.min(page, pages - 1), start = current * marketPageSize;
 const affordable = stock.filter(id => card(p, id).price <= hero.gold).length;
 return <>
  <div className="workspace-intro market-heading">
   <div>
    <h3>Arms for the road ahead.</h3>
    <p>Inspect any card for free. Buy and sell in a friendly town.</p>
   </div>
   <div className="merchant-status">
    <div className="market-purse">
     <GameIcon name="gold" size={29}/>
     <strong>{hero.gold} gold · {character(p, hero.id).name}</strong>
     <small>{stock.length ? `${affordable} of ${stock.length} affordable` : 'No items for sale'}</small>
    </div>
    <button className="gold-button" disabled={!!unavailable} onClick={onVisit}>Visit merchant · 1 action <Icon name="arrow" size={15}/></button>
   </div>
   {unavailable && <p className="shop-availability">{unavailable}</p>}
  </div>
  {pages > 1 && <nav className="loadout-pagination" aria-label="Merchant pages">
   <button className="quiet-button" disabled={!current} onClick={() => onPage(current - 1)}>Previous</button>
   <span aria-live="polite">{start + 1}–{Math.min(start + marketPageSize, stock.length)} of {stock.length}</span>
   <button className="quiet-button" disabled={current + 1 === pages} onClick={() => onPage(current + 1)}>Next</button>
  </nav>}
  {stock.length ? <ol className="merchant-stock market-row" aria-label="Merchant stock" start={start + 1} key={current}>
   {stock.slice(start, start + marketPageSize).map(id => {
    const c = card(p, id), fit = itemFit(p, hero, id);
    return <li className="market-item" key={id} onFocusCapture={event => {
     // The inspector restores focus to its opener. Don't immediately cover the row with the same preview.
     if (inspected === id && !event.currentTarget.closest('dialog')?.contains(event.relatedTarget)) event.stopPropagation();
    }}>
     <CardThumbnail card={c} selected={id === inspected} footer={`${pretty(c.name)} · ${c.price} gold`}
      onClick={() => { setInspected(id); inspect(id); }}/>
     <MarketPrice price={c.price} gold={hero.gold}/>
     <span className={`town-fit ${fit.fit}`}>{fit.text}</span>
    </li>;
   })}
  </ol> : <p className="market-empty">The merchant has no stock. The turn track adds new items.</p>}
  <div className="item-deck-counts">{Object.entries(decks).map(([type, n]) =>
   <span key={type}><b>{deckSymbol[type] ?? '★'}</b>{type} deck<strong>{n}</strong></span>)}</div>
 </>;
}
