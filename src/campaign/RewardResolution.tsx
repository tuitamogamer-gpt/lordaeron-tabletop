import { useState } from 'react';
import { Check, ShoppingBag } from 'lucide-react';
import { BASE_PACK as p } from '../data/base';
import { character, card } from '../rules/common';
import type { Command } from '../rules/model';
import { bagSize } from '../rules/inventory';
import type { GameView } from '../rules/view';
import { CardThumbnail, HeroPortrait } from './parts';
import { DiscardPicker } from './EventChoices';
import { fitWorth, itemFit } from './trade';
import { sideName, takenQuest, theSide } from './taken-quest';

/**
 * A quest reward is the party's to hand out: each item drawn goes to whichever surviving participant the player names, his own
 * character or the ally beside him (multiplayer/ownership.ts). Beside every name stands what the item is worth to that
 * character, and the one who can wear it now is offered first.
 */
export default function RewardResolution({state,legal,send,inspect,bots=[]}:{state:GameView;legal:Command[];send:(c:Command)=>void;inspect:(id:string)=>void;/** Characters played by the AI: named as such among the recipients. */bots?:string[]}) {
 const r=state.reward!,flow=r.resolution,q=p.quests.find(q=>q.id===r.quest);
 const commands=legal.filter((c):c is Extract<Command,{type:'reward'}>=>c.type==='reward');
 const [choice,setChoice]=useState(r.offered[0]??''),[recipient,setRecipient]=useState(''),[discard,setDiscard]=useState('');
 const selected=r.offered.includes(choice)?choice:r.offered[0];
 const recipients=[...new Set(commands.filter(c=>c.card===selected).map(c=>c.hero))];
 const fits=Object.fromEntries(recipients.map(id=>[id,itemFit(p,state.heroes.find(h=>h.id===id)!,selected)]));
 // Until the player names someone: whoever can make the most of the item, his own character before an AI ally.
 const suggested=[...recipients].sort((a,b)=>fitWorth(fits[b])-fitWorth(fits[a])||Number(bots.includes(a))-Number(bots.includes(b)))[0];
 const to=recipients.includes(recipient)?recipient:suggested;
 const options=commands.filter(c=>c.card===selected&&c.hero===to);
 // A full bag requires an explicit decision, including when the incoming item itself can be declined.
 const command=options.find(c=>(c.discard??'')===discard);
 const outgoing=options.flatMap(c=>c.discard?[c.discard]:[]);
 const claimed=flow?.receipts.filter(v=>v.kind==='item'||v.kind==='skip')??[];
 const doneLoot=!r.offered.length&&!r.items.length&&!r.special.length&&!r.extraItems?.length&&!r.relic;
 const pendingTalent=state.heroes.some(h=>h.talentChoices.length>0);
 // Whose reward this is. A party with one of the player's own characters is "your party"; another is named by its faction,
 // and so is every party that completed its enemy's quest, where the reward and the next quest belong to different factions.
 const taken=takenQuest(state),yours=!taken&&r.eligible.some(id=>!bots.includes(id)),party=yours?'your party':`${theSide(r.faction)}’s party`;
 return <section className="reward-resolution" aria-label="Reward resolution">
  {q&&<div className={`reward-quest-banner ${q.faction}`}><span>{taken?`${sideName(taken.owner)} quest · completed by ${theSide(taken.by)}`.toUpperCase():"QUEST COMPLETE"}</span><h3>{q.name}</h3><small>Level {q.level} · {q.faction}</small></div>}
  <ol className="reward-steps"><li className="done"><b>1</b><span>XP & gold<small>Applied to {party}</small></span></li><li className={doneLoot?'done':'current'}><b>2</b><span>Claim rewards<small>{doneLoot?'Resolved':r.offered.length===1?'One card available':r.offered.length?`${r.offered.length} cards to choose from`:'Claim the relic'}</small></span></li>{r.replacement&&<li className={doneLoot?'current':''}><b>3</b><span>Next quest<small>{legal.some(c=>c.type==='skip-quest')?'No quests left to draw':taken?`The ${sideName(taken.owner)} chooses a deck`:'Choose a difficulty'}</small></span></li>}</ol>
  {legal.some(c=>c.type==='skip-quest')&&<p>The green, yellow and red quest decks for this faction are empty. Your rewards are complete; continue the campaign without drawing another quest.</p>}
  {flow&&<div className="reward-party-receipt" aria-label="Party gains">{flow.grants.map(g=>{
   const h=state.heroes.find(v=>v.id===g.hero)!;
   const xp=flow.receipts.find(v=>v.kind==='xp'&&v.hero===g.hero)?.amount??0;
   const next=p.xp[h.level], previous=p.xp[h.level-1];
   return <div key={g.hero}>
    <HeroPortrait id={g.hero} small/>
    <span><strong>{character(p,g.hero).name}</strong>
     <small>+{xp} XP · +{g.gold} gold{!r.eligible.includes(g.hero)?' · defeated, XP only':''}</small>
     <span className="loot-progress"><i aria-hidden><i style={{width:(next?Math.min(100,100*(h.xp-previous)/(next-previous)):100)+'%'}}/></i>
      {next?`${next-h.xp} XP to level ${h.level+1}`:'Max level'}
     </span>
    </span>
   </div>;
  })}</div>}
  {r.offered.length>0&&<>
   <div className="reward-choice-heading">
    <h3>{r.offered.length>1?'Choose one reward':'Claim the reward'}</h3>
    <p>{r.offeredDeck==='special'?'Choose a named reward.':r.offered.length>1?'Keep one item. The others return to their deck.':''}
     {recipients.length>1?' Choose who receives it.':''}</p>
   </div>
   <div className="reward-claim-layout">
    <div className="reward-previews" role="group" aria-label="Reward cards">
     {r.offered.map(id=><div key={id} className="loot-card" data-selected={id===selected||undefined}>
      <CardThumbnail card={card(p,id)} selected={id===selected} pressed={id===selected}
       actionLabel={`Select reward ${card(p,id).name}`}
       onClick={()=>{if(id!==selected){setChoice(id);setRecipient('');setDiscard('');}}}
       footer={id===selected?'Selected':'Choose this item'} />
      <span aria-hidden="true">{id===selected&&<Check size={13}/>}{card(p,id).name}</span>
     </div>)}
    </div>
    {commands.length>0?<div className="reward-claim-form">
     <div className="reward-recipients" role="radiogroup" aria-label="Reward recipient" onKeyDown={e=>{
      if(e.altKey||e.ctrlKey||e.metaKey)return;
      const step=e.key==='ArrowDown'||e.key==='ArrowRight'?1:e.key==='ArrowUp'||e.key==='ArrowLeft'?-1:0;
      if(!step&&e.key!=='Home'&&e.key!=='End')return;
      e.preventDefault();e.stopPropagation();
      const buttons=e.currentTarget.querySelectorAll<HTMLButtonElement>('[role=radio]');
      const next=e.key==='Home'?0:e.key==='End'?buttons.length-1:(recipients.indexOf(to)+step+buttons.length)%buttons.length;
      buttons[next]?.focus();
      buttons[next]?.click();
     }}>
      <span>Give to</span>
      {recipients.map(id=>{
       const hero=state.heroes.find(h=>h.id===id)!,fit=fits[id];
       const size=bagSize(p,hero.bag), space=card(p,selected).bagExempt?0:1;
       const full=size+space>3;
       return <button key={id} type="button" role="radio" aria-checked={id===to} tabIndex={id===to?0:-1} className={id===to?'selected':''}
        onClick={()=>{if(id!==to){setRecipient(id);setDiscard('');}}}>
        <HeroPortrait id={id} small/>
        <span><strong>{character(p,id).name}{bots.includes(id)&&<i>AI ally</i>}</strong>
         <small className={`item-fit ${fit.fit}`}>{fit.text}</small></span>
        <span className="reward-recipient-state" data-full={full||undefined}>
         <b>Level {hero.level}</b>
         {full?'Bag full':!space?'No slot needed':`Bag ${size} → ${size+space} / 3`}
        </span>
       </button>;
      })}
     </div>
     {outgoing.length>0&&<>
      <DiscardPicker label="Discard for reward" caption="Bag full · Choose one item for the merchant"
       options={outgoing} value={command?.discard} incoming={selected}
       none={options.some(c=>!c.discard)?'Keep all items':undefined} onChange={id=>setDiscard(id??'')}/>
      {command?.discard&&<p className="loot-merchant" role="status"><ShoppingBag size={15} aria-hidden/>
       {card(p,command.discard).name} goes to the merchant.</p>}
     </>}
     <button type="button" className="quiet-button" onClick={()=>inspect(selected)}>Read full rules</button>
     <button type="button" className="gold-button" disabled={!command} onClick={()=>command&&send(command)}>
      {!command&&outgoing.length?'Choose a discard':command?.discard===selected?
       'Decline '+card(p,selected).name:`Give ${card(p,selected).name} to ${to?character(p,to).name.split(' ')[0]:''}`}
     </button>
    </div>:<p>{pendingTalent?'Choose the pending level-up talents before claiming items.':'The characters who came through this fight are played by another player or the AI.'}</p>}
   </div>
  </>}
  {claimed.length>0&&<div className="loot-receipt" aria-label="Resolution history">
   {claimed.map((v,i)=><div key={i}><Check size={15} aria-hidden/>{v.text}</div>)}
  </div>}
 </section>;
}
