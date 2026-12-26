// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import Chronicle, { CHRONICLE_PAGE } from '../src/campaign/Chronicle';
import { BASE_PACK } from '../src/data/base';

afterEach(cleanup);

const [a, b] = BASE_PACK.characters;
const button = (name:string | RegExp) => screen.getByRole('button', {name});
const click = (name:string | RegExp) => fireEvent.click(button(name));
const entries = () => screen.queryAllByRole('article').map(entry => entry.textContent);
const turnSelect = () => screen.getByRole('combobox', {name:'Filter chronicle by turn'});
const history = [
 {id:1, turn:1, text:'The Horde begins faction turn 1.'},
 {id:2, turn:1, text:a.id + ' travels to Brill.'},
 {id:3, turn:1, text:b.name + ' travels to Brill.'},
 {id:4, turn:1, text:a.name + ' and ' + b.name + ' challenge Ghoul in Brill.'},
 {id:5, turn:1, text:a.name + ' is defeated and returns to Brill.'},
 {id:6, turn:2, text:'Event: Auction House.'},
 {id:7, turn:2, text:b.name + ' wins the auction for Trusty Mount with 9 gold.'},
 {id:8, turn:2, text:'The Alliance begins faction turn 2.'},
];

describe('catching up in the chronicle', () => {
 it('uses the actual turn order and keeps repeated turns from distinct laps separate', () => {
  const log = [
   history[0],
   {id:40, turn:30, text:'The Alliance begins faction turn 30.'},
   {id:41, turn:1, text:'Defeat the Overlord: campaign lap 2 begins.'},
   {id:42, turn:1, text:'The Horde begins faction turn 1.'},
  ];
  render(<Chronicle log={log}/>);
  expect(screen.getAllByRole('option').map(option => option.textContent)).toEqual([
   'All turns', 'Turn 1 · Lap 2', 'Turn 30 · Lap 1', 'Turn 1 · Lap 1',
  ]);
  click(/^Previous Turn 30/);
  expect(entries()).toEqual([log[1].text]);
  click(/^Latest Turn 1/);
  expect(entries()).toEqual([log[3].text, log[2].text]);
  fireEvent.change(turnSelect(), {target:{value:'1-1'}});
  expect(entries()).toEqual([log[0].text]);
 });
 it('shows highlights, keeps auctions out of battles, and counts mentions in joint actions for both heroes', () => {
  const before = structuredClone(history);
  render(<Chronicle log={history}/>);
  click('Highlights 3');
  expect(entries()).toEqual([history[6].text,history[5].text,history[4].text]);
  click('Battles 2');
  expect(entries()).toEqual([history[4].text, history[3].text]);
  expect(button(a.name).querySelector('b')?.textContent).toBe('2');
  expect(button(b.name).querySelector('b')?.textContent).toBe('1');
  click(b.name);
  expect(entries()).toEqual([history[3].text]);
  click('Loot & XP 1');
  expect(entries()).toEqual([history[6].text]);
  expect(history).toEqual(before);
 });
 it('combines turn, search, hero and category filters, resetting the page on each change', () => {
  const earlier = Array.from({length:CHRONICLE_PAGE}, (_,i) => ({id:i-CHRONICLE_PAGE,turn:1,text:a.name+' rests.'}));
  render(<Chronicle log={[...earlier,...history]}/>);
  click('Next');
  click(/^Previous Turn 1/);
  expect(button('Previous').hasAttribute('disabled')).toBe(true);
  click(a.name);
  fireEvent.change(screen.getByRole('textbox'), {target:{value:'  BRILL  '}});
  click('Travel 1');
  expect(entries()).toEqual([a.name + ' travels to Brill.']);
  click(/^Latest Turn 2/);
  expect(screen.getByText('No entries match your filters.')).toBeTruthy();
  click('Clear filters');
  expect(entries()).toHaveLength(CHRONICLE_PAGE);
  expect(button(a.name).getAttribute('aria-pressed')).toBe('false');
  expect((turnSelect() as HTMLSelectElement).value).toBe('all');
  expect(screen.getByRole('status').textContent).toContain('of ' + (history.length + earlier.length) + ' entries');
 });
 it('only offers names and turns found in the visible log', () => {
  const {rerender} = render(<Chronicle log={[]}/>);
  expect(screen.queryByRole('group', {name:'Recent turns'})).toBeNull();
  expect(screen.queryByRole('group', {name:'Filter chronicle by hero'})).toBeNull();
  rerender(<Chronicle log={[history[1]]}/>);
  expect(screen.queryByRole('button', {name:b.name})).toBeNull();
  expect(button(a.name)).toBeTruthy();
  expect(screen.getByRole('status').textContent).toContain('of 1 entry');
 });
});
