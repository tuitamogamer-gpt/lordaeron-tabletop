// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { BASE_PACK as p, DEFAULT_SETUP } from '../src/data/base';
import { createGame } from '../src/rules/game';
import MerchantTable from '../src/campaign/MerchantTable';
import TownEditor from '../src/campaign/TownEditor';
import { pretty } from '../src/campaign/parts';

afterEach(cleanup);
const items = p.cards.filter(c => c.kind === 'item' && !c.printed && !c.soulbound && c.price > 0).sort((a, b) => a.price - b.price);
const cheap = items[0];
const costly = items.find(c => c.price > cheap.price)!;
const stock = [costly.id, cheap.id];

it('keeps the dealt order and inspects a card even when the hero cannot shop', () => {
 const hero = createGame(p, DEFAULT_SETUP).heroes[0], inspect = vi.fn(), visit = vi.fn();
 hero.gold = cheap.price;
 render(<MerchantTable hero={hero} stock={stock} decks={{}} page={0} onPage={vi.fn()}
  inspect={inspect} onVisit={visit} unavailable="Outside town"/>);
 const row = within(screen.getByRole('list', { name: 'Merchant stock' }));
 const [first, second] = row.getAllByRole('listitem');
 expect(within(first).getByText(`${costly.price - cheap.price} short`)).toBeTruthy();
 expect(within(second).getByText('Exact')).toBeTruthy();
 expect(screen.getByText('1 of 2 affordable')).toBeTruthy();
 fireEvent.click(within(first).getByRole('button', { name: `Inspect ${pretty(costly.name)}` }));
 expect(inspect).toHaveBeenCalledWith(costly.id);
 fireEvent.click(screen.getByRole('button', { name: /Visit merchant/ }));
 expect(visit).not.toHaveBeenCalled();
});

it('updates affordability on a staged purchase and restores it on undo without changing the hero', () => {
 const hero = createGame(p, DEFAULT_SETUP).heroes[0], send = vi.fn();
 hero.gold = costly.price;
 render(<TownEditor hero={hero} merchant={stock} send={send} busy={false}/>);
 const purchase = (price: number) => screen.getByRole('button', { name: `Add purchase · ${price} gold` }) as HTMLButtonElement;
 expect(purchase(costly.price).disabled).toBe(false);
 fireEvent.click(purchase(cheap.price));
 expect(purchase(costly.price).disabled).toBe(true);
 expect(within(purchase(costly.price)).getByText(`${cheap.price} short`)).toBeTruthy();
 fireEvent.click(screen.getByRole('button', { name: 'Remove last entry' }));
 expect(purchase(costly.price).disabled).toBe(false);
 expect(within(purchase(costly.price)).getByText('Exact')).toBeTruthy();
 expect(hero.gold).toBe(costly.price);
 expect(send).not.toHaveBeenCalled();
});
