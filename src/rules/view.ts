import type { State } from './model.js';
/** No RNG state, deck order or opponents' sealed auction bids crosses this boundary. */
export type GameView = Omit<State, 'rng' | 'questDecks' | 'itemDecks' | 'eventDeck' | 'auction' | 'kazzak'> & {
 kazzak?: (Omit<NonNullable<State['kazzak']>[number],'real'> & {real?:boolean})[];
 deckCounts: { quests: Record<string, Record<string, number>>; items: Record<string, number>; events: number };
 auction?: { event: string; item: string; submitted: string[]; ownBids: Record<string, number> };
};
export function view(s: State, controlled: string[] = []): GameView {
 const { rng: _rng, questDecks, itemDecks, eventDeck, auction, kazzak, ...publicState } = structuredClone(s);
 const sides=controlled.map(id=>s.factions?.[id]);
 const visibleKazzak=kazzak?.map(({real,...token})=>({...token,...(token.revealed||token.known.some(f=>sides.includes(f))?{real}:{})}));
 return { ...publicState, ...(visibleKazzak?{kazzak:visibleKazzak}:{}),
 deckCounts: { quests: Object.fromEntries(Object.entries(questDecks).map(([f, decks]) => [f, Object.fromEntries(Object.entries(decks).map(([d, cards]) => [d, cards.length]))])), items: Object.fromEntries(Object.entries(itemDecks).map(([d, cards]) => [d, cards.length])), events: eventDeck.length }, ...(auction ? { auction: { event: auction.event, item: auction.item, submitted: Object.keys(auction.bids), ownBids: Object.fromEntries(Object.entries(auction.bids).filter(([id]) => controlled.includes(id))) } } : {}) };
}
/**
 * What a faction can work out about Lord Kazzak beyond the tokens it has looked at. Five tokens begin on the board and one of
 * them is his true position; a false position that is challenged is discarded. When every other token still on the board is
 * known to the faction as false, the last one is Kazzak, though nobody has turned it over. `tokens` are those the faction sees:
 * `real` is undefined where it has not looked.
 */
export function kazzakByElimination<T extends { real?: boolean }>(tokens: T[]): T[] {
 const open = tokens.filter(t => t.real !== false);
 return open.length === 1 && open[0].real === undefined ? tokens.map(t => t === open[0] ? { ...t, real: true } : t) : tokens;
}
