// @vitest-environment jsdom
import { useState } from 'react';
import { beforeEach,afterEach,describe,it,expect,vi } from 'vitest';
import { act,cleanup,fireEvent,render,screen,within } from '@testing-library/react';
import Campaign from '../src/Campaign';
import CampaignSetup, { setupErrors } from '../src/campaign/CampaignSetup';
import CharacterSheet, { startingHero } from '../src/campaign/CharacterSheet';
import Tabletop from '../src/campaign/Tabletop';
import { BASE_PACK as p,DEFAULT_SETUP } from '../src/data/base';
import { createGame } from '../src/rules/game';
import { legalActions } from '../src/rules/legal';
import { view } from '../src/rules/view';
import { card,character } from '../src/rules/common';
import { newSession } from '../src/rules/session';
import type { State } from '../src/rules/model';
beforeEach(()=>{
 localStorage.clear();
 vi.stubGlobal('ResizeObserver',class{observe(){}disconnect(){}});
 HTMLElement.prototype.scrollIntoView=vi.fn();window.scrollTo=vi.fn();
 HTMLDialogElement.prototype.showModal=function(){this.setAttribute('open','');};
});
afterEach(()=>{cleanup();vi.unstubAllGlobals();});
const next=()=>fireEvent.click(screen.getByRole('button',{name:/^Continue/}));
describe('guided campaign setup',()=>{
 it('opens for a fresh browser and does not save a placeholder campaign',()=>{
  render(<Campaign/>);
  expect(screen.getByRole('button',{name:'Quick start'})).toBeTruthy();
  fireEvent.click(screen.getByRole('button',{name:'Set up a campaign'}));
  expect(screen.getByRole('dialog',{name:'New campaign'})).toBeTruthy();
  expect(localStorage.getItem('lordaeron-base-save-v7')).toBeNull();
  expect(screen.queryByRole('region',{name:'Map of Lordaeron'})).toBeNull();
 });
 it('continues an existing save without forcing setup',()=>{
  const raw=JSON.stringify(newSession(p,DEFAULT_SETUP));localStorage.setItem('lordaeron-base-save-v7',raw);
  render(<Campaign/>);expect(screen.queryByRole('dialog')).toBeNull();expect(screen.getByRole('region',{name:'Map of Lordaeron'})).toBeTruthy();
 });
 it.each([4,6] as const)('previews the %i-character rules and starts only after the last step',count=>{
  const start=vi.fn();render(<CampaignSetup onStart={start} onCancel={()=>{}}/>);
  fireEvent.click(screen.getByRole('button',{name:new RegExp(`^${count} characters`)}));next();next();next();
  expect(start).not.toHaveBeenCalled();expect(screen.getByText(new RegExp(`${count/2+1} grey \\+ 1 green quest per faction`))).toBeTruthy();
  expect(screen.getByText(/3 white triangle \+ 2 blue square \+ 1 purple circle/)).toBeTruthy();
  fireEvent.click(screen.getByRole('button',{name:/^Begin campaign/}));
  const [setup]=start.mock.calls[0],state=createGame(p,setup);
  expect(state.heroes).toHaveLength(count);expect(state.quests).toHaveLength((count/2+2)*2);expect(state.merchant).toHaveLength(6);expect(state.faction).toBe('horde');
  expect(state.heroes.every(h=>h.gold===5&&h.xp===0&&h.level===1&&h.location===(character(p,h.id).faction==='horde'?'brill':'southshore'))).toBe(true);
 });
 it('requires balanced factions and prevents drafting a repeated class',()=>{
  render(<CampaignSetup onStart={()=>{}} onCancel={()=>{}}/>);next();
  const grumbaz=screen.getByRole('button',{name:/^Grumbaz Crowsblood/});fireEvent.click(grumbaz);
  expect((screen.getByRole('button',{name:/^Continue/}) as HTMLButtonElement).disabled).toBe(true);
  const allianceWarrior=p.characters.find(c=>c.faction==='alliance'&&c.classId==='warrior')!;
  expect(setupErrors({...DEFAULT_SETUP,roster:[...DEFAULT_SETUP.roster.slice(0,5),allianceWarrior.id]},6).length).toBeGreaterThan(0);
  fireEvent.click(grumbaz);expect((screen.getByRole('button',{name:/^Continue/}) as HTMLButtonElement).disabled).toBe(false);
 });
 it('excludes the five Kel’Thuzad events for another Overlord and rejects invalid seeds',()=>{
  render(<CampaignSetup onStart={()=>{}} onCancel={()=>{}}/>);next();next();fireEvent.click(screen.getByRole('button',{name:/^Nefarian/}));next();
  expect(screen.getByText(/47 shuffled events/)).toBeTruthy();
  fireEvent.change(screen.getByLabelText('Game seed'),{target:{value:'0'}});
  expect((screen.getByRole('button',{name:/^Begin campaign/}) as HTMLButtonElement).disabled).toBe(true);
  fireEvent.change(screen.getByLabelText('Game seed'),{target:{value:'99'}});
  expect((screen.getByRole('button',{name:/^Begin campaign/}) as HTMLButtonElement).disabled).toBe(false);
 });
});
function Table({initial=createGame(p,DEFAULT_SETUP),send=vi.fn(),bots=[],takeControl,toggleBots=()=>{}}:{initial?:State;send?:(c:unknown)=>void;bots?:string[];takeControl?:(id:string)=>void;toggleBots?:()=>void}){
 const [id,setId]=useState(initial.heroes[0].id),[selected,setSelected]=useState('brill');
 return <Tabletop state={view(initial,initial.heroes.map(h=>h.id))} h={initial.heroes.find(h=>h.id===id)!} legal={legalActions(p,initial)} controlled={initial.heroes.map(h=>h.id).filter(id=>!bots.includes(id))} bots={bots} auto={false} botReady={false} botReason="" selectHero={setId} selected={selected} selectRegion={setSelected} inspect={()=>{}} open={()=>{}} send={send} botStep={()=>{}} toggleBots={toggleBots} focused={false} toggleFocus={()=>{}} notify={()=>{}} takeControl={takeControl}/>;
}
describe('on-demand game panels',()=>{
 it('tells the player when the active faction is played entirely by the AI and offers to run it',()=>{
  const initial=createGame(p,DEFAULT_SETUP),horde=initial.heroes.filter(h=>character(p,h.id).faction==='horde').map(h=>h.id),toggleBots=vi.fn();
  render(<Table initial={initial} bots={horde} toggleBots={toggleBots}/>);
  const notice=screen.getByRole('region',{name:'Next campaign step'});
  expect(notice.textContent).toContain('Horde’s turn belongs to the AI');
  fireEvent.click(within(notice).getByRole('button',{name:/Play AI turn/}));expect(toggleBots).toHaveBeenCalledOnce();
  cleanup();render(<Table initial={initial}/>);
  expect(screen.queryByRole('region',{name:'Next campaign step'})).toBeNull();
 });
 it('lists the selected character’s faction quests in the rail and opens a quest from it',()=>{
  const initial=createGame(p,DEFAULT_SETUP),horde=initial.quests.filter(id=>p.quests.find(q=>q.id===id)!.faction==='horde');
  render(<Table initial={initial}/>);
  const journal=screen.getByRole('region',{name:'Horde quest journal'});
  expect(within(journal).getAllByRole('listitem')).toHaveLength(horde.length);
  const q=p.quests.find(q=>q.id===horde[0])!;
  expect(within(journal).getByRole('button',{name:`${q.name}: show on map`})).toBeTruthy();
  fireEvent.click(within(journal).getByRole('button',{name:`Open ${q.name}`}));
  expect(screen.getByRole('dialog',{name:q.name})).toBeTruthy();
 });
 it('previews a journal objective without displacing the selected region or spending an action',()=>{
  const initial=createGame(p,DEFAULT_SETUP),send=vi.fn();
  const {container}=render(<Table initial={initial} send={send}/>);
  const current=()=>container.querySelector('.map-field.selected')?.getAttribute('data-region');
  const previous=current(),entry=container.querySelector<HTMLButtonElement>('.rail-quest')!;
  act(()=>entry.focus());
  expect(container.querySelector('.quest-peek')).toBeTruthy();
  expect(current()).toBe(previous);
  act(()=>entry.blur());
  expect(container.querySelector('.quest-peek')).toBeNull();
  expect(send).not.toHaveBeenCalled();
 });
 it('deals both factions in order, changes layout and locates the chosen card without committing a move',()=>{
  const initial=createGame(p,DEFAULT_SETUP),send=vi.fn(),{container}=render(<Table initial={initial} send={send}/>);
  fireEvent.click(screen.getByRole('button',{name:'All quests'}));
  for(const side of ['horde','alliance']){
   const cards=container.querySelectorAll(`.quest-hand.${side} .read-quest`);
   const expected=initial.quests.map(id=>p.quests.find(q=>q.id===id)!).filter(q=>q.faction===side);
   expect(Array.from(cards,c=>c.getAttribute('aria-label'))).toEqual(expected.map(q=>`Quest details: ${q.name}`));
  }
  const panel=screen.getByRole('dialog',{name:'Quests'});
  fireEvent.click(within(panel).getByRole('button',{name:'List'}));
  expect(panel.querySelectorAll('.table-quest')).toHaveLength(initial.quests.length);
  fireEvent.click(within(panel).getByRole('button',{name:'Cards'}));
  fireEvent.click(panel.querySelector('.quest-hand.horde .find-quest')!);
  expect(panel.isConnected).toBe(false);
  expect(container.querySelector('.rail-quest[aria-pressed=true]')).toBeTruthy();
  expect(container.querySelector('.map-field.selected.quest-target')).toBeTruthy();
  expect(send).not.toHaveBeenCalled();
 });
 it('keeps both action tokens on the table and turns over only those spent',()=>{
  const initial=createGame(p,DEFAULT_SETUP);
  const {container,rerender}=render(<Table initial={initial}/>);
  for(const left of [2,1,0]){
   initial.heroes[0].actions=left;
   rerender(<Table initial={initial}/>);
   expect(container.querySelectorAll('.turn-disc')).toHaveLength(2);
   expect(container.querySelectorAll('.turn-disc[data-spent=true]')).toHaveLength(2-left);
  }
 });
 it('offers a direct handover from AI to the player for the selected character',()=>{
  const initial=createGame(p,DEFAULT_SETUP),takeControl=vi.fn(),id=initial.heroes[0].id;render(<Table initial={initial} bots={[id]} takeControl={takeControl}/>);
  fireEvent.click(screen.getByRole('button',{name:/^Characters/}));const dialog=screen.getByRole('dialog',{name:'Characters'});
  expect(within(dialog).getByText(`${character(p,id).name} is controlled by AI.`)).toBeTruthy();
  fireEvent.click(within(dialog).getByRole('button',{name:`Play as ${character(p,id).name.split(' ')[0]}`}));expect(takeControl).toHaveBeenCalledWith(id);
 });
 it('defines each available action in the fixed command dock and explains unavailable actions',()=>{
  render(<Table/>);const actions=screen.getByRole('navigation',{name:'Character actions · each costs 1 action'});
  expect(within(actions).getByRole('button',{name:/^Travel/}).getAttribute('title')).toContain('Select a region, review the route');
  expect(within(actions).getByText('Recover health & energy')).toBeTruthy();expect(within(actions).getByText('Learn class powers')).toBeTruthy();expect(within(actions).getByText('Shop, rest or train')).toBeTruthy();expect(within(actions).getByText('Fight a local target')).toBeTruthy();
  expect(within(actions).getByRole('button',{name:/^Challenge/}).getAttribute('title')).toContain('no eligible target');
 });
 it('keeps sheets and shops out of the map until opened, and switches within the dialog',()=>{
  render(<Table/>);expect(screen.queryByRole('dialog')).toBeNull();expect(screen.queryByText('Powers & equipment')).toBeNull();
  fireEvent.click(screen.getByRole('button',{name:/^Characters/}));
  let dialog=screen.getByRole('dialog',{name:'Characters'});expect(within(dialog).getByText('Powers & equipment')).toBeTruthy();
  fireEvent.click(within(dialog).getByRole('button',{name:/^Merchant/}));
  dialog=screen.getByRole('dialog',{name:'Merchant'});expect(within(dialog).getByText('Arms for the road ahead.')).toBeTruthy();
  fireEvent.click(within(dialog).getByRole('button',{name:/^Merchant/}));expect(screen.queryByRole('dialog')).toBeNull();
 });
 it('allows inspection but no shopping outside a town, and never draws events on inspection',()=>{
  const s=createGame(p,DEFAULT_SETUP),send=vi.fn();s.heroes[0].location='stillwater';render(<Table initial={s} send={send}/>);
  fireEvent.click(screen.getByRole('button',{name:/^Merchant/}));let d=screen.getByRole('dialog');
  expect((within(d).getByRole('button',{name:/Visit merchant/}) as HTMLButtonElement).disabled).toBe(true);
  fireEvent.click(within(d).getByRole('button',{name:/^Encounter deck/}));d=screen.getByRole('dialog');
  expect(within(d).getByText('cards remain')).toBeTruthy();expect(within(d).queryByRole('button',{name:/^Draw/})).toBeNull();expect(send).not.toHaveBeenCalled();
 });
 it('can inspect opponents and dismiss panels with Escape without game mutations',()=>{
  const send=vi.fn();render(<Table send={send}/>);fireEvent.click(screen.getByRole('button',{name:/^Characters/}));
  const dialog=screen.getByRole('dialog');fireEvent.click(within(dialog).getByRole('button',{name:/^Brandon/}));
  expect(within(dialog).getByRole('article',{name:'Brandon Lightstone character sheet'})).toBeTruthy();
  fireEvent(dialog,new Event('cancel',{bubbles:true,cancelable:true}));expect(screen.queryByRole('dialog')).toBeNull();expect(send).not.toHaveBeenCalled();
 });
 it('yields to a mandatory event when AI advances the game while a panel is open',()=>{
  const s=createGame(p,DEFAULT_SETUP),r=render(<Table initial={s}/>);fireEvent.click(screen.getByRole('button',{name:/^Characters/}));
  expect(screen.getByRole('dialog')).toBeTruthy();const nextState=structuredClone(s);nextState.phase='event';r.rerender(<Table initial={nextState}/>);
  expect(screen.queryByRole('dialog')).toBeNull();
 });
});
describe('complete character sheets',()=>{
 it.each(p.characters.map(c=>[c.id,c.name]))('renders all printed slots and racial rules for %s',id=>{
  const h=startingHero(id),d=character(p,id),r=render(<CharacterSheet hero={h} inspect={()=>{}}/>);
  expect(r.container.querySelectorAll('.character-slot')).toHaveLength(7);
  for(const slot of d.slots)if(slot.printed)expect(screen.getByRole('button',{name:`Inspect ${card(p,slot.printed).name}`})).toBeTruthy();
  const racial=r.container.querySelector('.racial-inscription .card-thumbnail');
  expect(racial).toBeTruthy();
  fireEvent.focus(racial!);
  const tooltip=screen.getByRole('tooltip'),face=within(tooltip).getByRole('img');
  expect(face.getAttribute('alt')).toContain(card(p,d.racial!).name);
  expect(face.getAttribute('alt')!.length).toBeGreaterThan(10);
  expect(tooltip.querySelector('.folio-rules, foreignObject')).toBeNull();
  expect(r.container.querySelectorAll('.sheet-levels>div')).toHaveLength(5);
 });
 it('shows the spellbook, three bag slots, four talent slots, and the Hood’s eighth slot',()=>{
  const h=startingHero(DEFAULT_SETUP.roster[0]);h.auctionItems=['auction-hood-of-shadow'];h.slots.push({addons:[]});
  const r=render(<CharacterSheet hero={h} inspect={()=>{}}/>);expect(r.container.querySelectorAll('.character-slot')).toHaveLength(8);
  fireEvent.click(screen.getByRole('button',{name:/^Spellbook/}));expect(r.container.querySelectorAll('.spell-entry')).toHaveLength(0);expect(screen.getByText(/Your spellbook is empty/)).toBeTruthy();
  fireEvent.click(screen.getByRole('button',{name:/^Class deck/}));expect(r.container.querySelectorAll('.deck-card-entry')).toHaveLength(6);
  fireEvent.click(screen.getByRole('button',{name:/^Bag/}));expect(r.container.querySelectorAll('.bag-empty')).toHaveLength(3);
  expect(screen.getByRole('button',{name:'Inspect Hood of Shadow'})).toBeTruthy();fireEvent.click(screen.getByRole('button',{name:/^Talents/}));expect(r.container.querySelectorAll('.talent-slots>section')).toHaveLength(4);
 });
});
