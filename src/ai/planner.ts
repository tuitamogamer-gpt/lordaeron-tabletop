import { capacity, card, contentFor, faction } from '../rules/common.js';
import type { Command, ContentPack, Hero, Pool } from '../rules/model.js';
import type { GameView } from '../rules/view.js';
import { availableCards } from '../rules/effects.js';
import { buildBias, cardValue, loadouts, scoreLoadout, usableItem } from './loadout.js';
import { bagSize, equipped } from '../rules/inventory.js';
import { apply } from '../rules/game.js';
import { abilityCommands } from '../rules/legal.js';
import { publicState } from './public-state.js';
import { createStrategy, nefarianComing, nefarianSteps, NEFARIAN_REST, WORTH_WALKING, type Objective, type Plan } from './strategy.js';
import { energyWorth, partnerNames, preparing, stanceRisk, targetKey, type Orders } from './orders.js';
import { abilityScore, healthValue, tacticalScore } from './tactics.js';
export type Difficulty = 'cautious' | 'balanced' | 'aggressive';
/** An objective in the words of the table: a quest by its name, a creature or a boss as it is called. */
export const named=(o:Objective)=>o.war||o.escort||o.bounty?o.label:o.clue?'a clue to Kazzak':o.boss?o.label:o.quest?`the quest “${o.label}”`:`the ${o.label}`;
export interface Decision { command: Command; score: number; reason: string; alternatives: number; considered: { command: Command; score: number; reason: string }[]; }
const equipmentCaches=new WeakMap<ContentPack,Map<string,number>>();
/** Pure policy module: receives public information + legal moves, never the hidden server State. */
function pool(p: ContentPack, h: Hero): Pool {
 const result = { red: 0, blue: 0, green: 0 };
 for (const id of availableCards(p, h)) for (const a of card(p, id).abilities) if (a.timing === 'pool' && h.energy >= (card(p,id).type==='active'||card(p,id).kind==='talent'||card(p,id).kind==='racial'?0:card(p,id).energy)) for (const e of a.effects) if (e.op === 'dice') result[e.color] += e.amount;
 return { red: Math.min(7, result.red), blue: Math.min(7, result.blue), green: Math.min(7, result.green) };
}
function distance(p: ContentPack, from: string, to: string, f: string): number {
 const queue: [string, number][] = [[from, 0]], seen = new Set([from]);
 while (queue.length) { const [at, n] = queue.shift()!; if (at === to) return n; const r = p.regions.find(r => r.id === at)!;
  const adjacent = [...r.neighbors, ...((r.flight === f || r.flight === 'both') ? p.regions.filter(r => r.flight === f || r.flight === 'both').map(r => r.id) : [])];
  for (const id of adjacent) if (!seen.has(id) && (!p.regions.find(r => r.id === id)?.home || p.regions.find(r => r.id === id)?.home === f)) { seen.add(id); queue.push([id, n + 1]); }
 } return 100;
}
/** Gold a purchase should leave for the next one, and the least worth of a purchase for which a character walks to town. */
const GOLD_RESERVE = 20, SHOP_WORTH = 4;
/**
 * Against Kel’Thuzad a faction arms itself with everything it has (21. 11. 2026.): he takes six ranged hits back every round he
 * survives and two health for every low die, so the fight is won by what the party carries into it. Measured over eight AI
 * campaigns, the six characters ended with some 85 gold unspent between them. A purchase there leaves a smaller reserve, a
 * smaller improvement is worth the walk to town, and an auction is bid to the item's full worth.
 */
const LICH_RESERVE = 6, LICH_SHOP_WORTH = 2.5;
/** What stopping where one of Kazzak's tokens lies is worth on the way to something else: more than the region of progress it can cost. */
const CLUE_STOP = 1.5;
/** The score of a move that is never worth making, such as a transfer that improves nobody's equipment. */
const NEVER = -1000;
/** The score of passing: the floor under every action. What is worth less than doing nothing is not done. */
const PASS = -1.3;
/** The score of an action that would change nothing (a rest with nothing to recover, a town visit that buys nothing): below passing. */
const IDLE = -45;
/** The average level of a faction at which each quest deck suits it best: the deck nearest to the faction's own average is drawn. */
export const QUEST_DECK_LEVEL: Record<string, number> = { grey: 1, green: 2, yellow: 3, red: 4.6 };
/** What reaching an ally held by blue creatures adds to the move: enough to come before whatever else the turn could hold. */
const RELIEF_FIRST = 9;
/** The score of a fight a bot holds back from because of what the party agreed: below passing, so that it waits instead. */
const HOLD = -60;
/**
 * What the caller knows beyond the table: `independent` are the characters played by someone else than these bots (see
 * createStrategy), and `orders` what the bots and the player agreed for this turn (ai/orders.ts). `early` asks only for the
 * moves an order calls for while the player's own characters still have actions: a leader setting off, a follower catching
 * up, a leader's call to the fight. Everything else waits until the player has played.
 */
export interface PlanOptions { independent?: string[]; orders?: Orders; early?: boolean }
export function decide(pack: ContentPack, s: GameView, legal: Command[], difficulty: Difficulty = 'balanced', options: PlanOptions = {}): Decision | undefined {
 // Distances are measured on the map this campaign is played on.
 const p = contentFor(pack, s);
 const risk = difficulty === 'cautious' ? 1.5 : difficulty === 'aggressive' ? .65 : 1;
 const orders = options.orders ?? {}, first = (id: string) => p.characters.find(c => c.id === id)?.name.split(' ')[0] ?? id;
 const strategy = createStrategy(p,s,risk,options.independent,orders), training = new Map<string,number>();
 // What the party agreed for each bot beyond its mode (ai/orders.ts): how heavily it weighs a lost fight and lost health, and
 // what a point of energy is worth to it in a fight.
 const riskOf=(id?:string)=>risk*stanceRisk(id?orders[id]:undefined);
 // What the campaign's Overlord makes of a build, and of gold (ai/loadout.ts > BuildBias).
 const foe=p.overlords.find(o=>o.id===s.overlord.id)?.combat,bias=buildBias(p,s.overlord.id),itemValue=(pack:ContentPack,id:string,h?:Hero)=>cardValue(pack,id,h,bias);
 const reserve=foe==='kelthuzad'?LICH_RESERVE:GOLD_RESERVE,shopWorth=foe==='kelthuzad'?LICH_SHOP_WORTH:SHOP_WORTH;
 const worth=Object.fromEntries(Object.entries(orders).map(([id,order])=>[id,energyWorth(order)]));
 /** The allies an agreed fight still waits for: those of the named plan's party who cannot join it yet, being on their way or
  *  having arrived with no action left (a Challenge costs each of the party an action). */
 const awaited=(plan:Plan|undefined,who:string)=>plan?.pinned?plan.party.filter(id=>id!==who&&s.heroes.some(v=>v.id===id&&v.health>0&&(v.location!==plan.objective.region||v.actions<1))):[];
 let equipment=equipmentCaches.get(p);if(!equipment){equipment=new Map();equipmentCaches.set(p,equipment);}
 const bestEquipment = (h:Hero) => {
  const key=JSON.stringify([foe,h.id,h.level,h.learned,h.bag,h.slots,h.energy,h.talents,h.auctionItems,h.pets]);
  if(!equipment!.has(key)){
   if(equipment!.size>=1024)equipment!.delete(equipment!.keys().next().value!);
   equipment!.set(key,Math.max(...loadouts(p,h,bias).map(c=>scoreLoadout(p,h,c,bias))));
  }
  return equipment!.get(key)!;
 };
 // What gold is worth depends on what is left after spending it. A purchase that leaves a reserve for the next one is not weighed by
 // its price; one that empties the purse is weighed in full. A flat price penalty kept characters with hundreds of gold from buying.
 const dear=(h:Hero,cost:number)=>cost*Math.max(0,Math.min(1,1-(h.gold-cost)/reserve));
 /**
  * A character with no fight worth walking to (21. 11. 2026.). It used to pass, turn after turn, with gold in its purse: a lesson
  * or a purchase scored a little under passing because of what it cost. In one measured campaign a faction of level 2 stood so
  * in its town for ten turns. With nothing else to do, whatever makes the character stronger is worth more than waiting.
  */
 const IDLE_GAIN=1.5,stalled=(h:Hero)=>{const plan=strategy.plan(h);return !plan||!plan.following&&!plan.objective.war&&!plan.objective.escort&&plan.score<=WORTH_WALKING;};
 /**
 * Bots sat on their gold (24. 11. 2026.). The report: "instead of preparing for the Lich and taking spells, they beat quests."
 * Measured at turn 20 of a campaign against Kel’Thuzad: a hunter with 33 gold had learned 3 of his 11 powers, a druid with 32
 * gold 2 of 12, though lessons that improved their loadouts were on offer. A lesson was weighed like an item (3 per point of
 * improvement), and every step toward a quest scored higher: the lesson waited until there was nothing else to do.
 *
 * A lesson is worth half as much again (LESSON_DUE against LESSON_WORTH) once it is due: when the character carries a full
 * purse (PURSE), in the last turns of a 30-turn campaign (LAST_TURNS), after which the gold buys nothing, and on the way to
 * the Overlord. It then comes before the walk. It is not due from the first turn: sixteen campaigns were played with every
 * lesson weighed so, and the factions were a quarter of a level behind at turn 12 and lost more fights, because the actions
 * spent learning at level 1 were the ones that reach the first quests.
 *
 * One thing a lesson does not take: the last action of a character whose fight is at hand, the one it came for, with its
 * party standing there able to fight. The party fights this turn, and the lesson is learned at the start of the next one. With
 * both actions in hand a lesson that is due comes first and the fight second, fought with what was learned. An ally told to be
 * careful is the exception: it learns before it fights, whichever action that takes.
 */
 const LESSON_WORTH=3,LESSON_DUE=4.5,PURSE=10,LAST_TURNS=24,BEFORE_OVERLORD=5;
 const due=(h:Hero)=>h.gold>=PURSE||!s.variants?.overlordOnly&&s.turn>=LAST_TURNS;
 const fightAtHand=(h:Hero)=>{const plan=strategy.plan(h);return h.actions<2&&!!plan&&!plan.objective.clue&&!plan.objective.war&&plan.objective.region===h.location&&plan.score>0&&plan.party.every(id=>s.heroes.some(v=>v.id===id&&v.location===h.location&&v.actions>0&&v.health>0));};
 const trainValue=(h:Hero,ids:string[])=>{
  const key=`${h.id}:${[...ids].sort().join(',')}`;
  if(!training.has(key)){
   const next={...h,learned:[...h.learned,...ids]};
   const gain=bestEquipment(next)-bestEquipment(h),cost=ids.reduce((n,id)=>n+card(p,id).price,0);
   // On the way to the Overlord a character first learns what its gold still buys.
   const plan=strategy.plan(h),ahead=!!plan&&plan.objective.boss===s.overlord.id&&!plan.objective.clue&&gain>.2;
   const worth=gain*(ahead||due(h)?LESSON_DUE:LESSON_WORTH)-dear(h,cost)*.3-1.2+(ids.length>1?.25:0)+(gain>.05&&stalled(h)?IDLE_GAIN:0)+(ahead?BEFORE_OVERLORD:0);
   training.set(key,!ahead&&fightAtHand(h)&&orders[h.id]?.stance!=='careful'?Math.min(worth,PASS+.5):worth);
  }
  return training.get(key)!;
 };
 // One Fate event from the Bulwark, Nefarian can begin the closing battles at any moment; heroes fight them as they stand.
 // While he is still far, a rest is time a faction short of levels does not have.
 const steps=nefarianSteps(p,s),readiness=steps!==undefined&&steps<=2?2.5:nefarianComing(p,s)?NEFARIAN_REST:1;
 const recovery=(h:Hero,next:Hero)=>{
  const cap=capacity(p,h),health=(healthValue(next)-healthValue(h))*riskOf(h.id);
  const energy=(next.energy-h.energy)*(h.energy<Math.max(2,cap.energy*.3)?1.5:.65);
  return (health+energy+(h.curse-next.curse)*2.5)*readiness;
 };
 const itemGain=(h:Hero,id:string,discard?:string)=>{
  if(discard===id)return 0;
  const next=structuredClone(h);next.bag=[...next.bag.filter(v=>v!==discard),id];
  return (bestEquipment(next)-bestEquipment(h))*3+Math.ceil(card(p,id).price/2)*.12-(discard?itemValue(p,discard,h)*.35:0);
 };
 // The best purchase the Merchant's row holds for a character who can pay for it, as a Town action would score it.
 const wants=new Map<string,{value:number;name:string}>();
 const shopping=(h:Hero)=>{
  if(!wants.has(h.id)){
   let best={value:-Infinity,name:''};
   for(const id of s.merchant){
    const c=card(p,id);if(c.level>h.level||c.price>h.gold||!usableItem(p,h,c))continue;
    // As in the legal moves: a bag over its three places gives up one item that takes a place (never the new one here).
    const room=bagSize(p,[...h.bag,id])<=3;
    for(const discard of room?[undefined]:h.bag.filter(v=>!card(p,v).bagExempt)){const value=itemGain(h,id,discard)-dear(h,c.price)*.4-1.2;if(value>best.value)best={value,name:c.name};}
   }
   wants.set(h.id,best);
  }
  return wants.get(h.id)!;
 };
 const worn=(h:Hero)=>{const cap=capacity(p,h);return h.health<cap.health*.85||h.energy<cap.energy*.85;};
 const scored = legal.map((command, index) => {
  let score = -10, reason = "Advancing to the next phase.", early = false;
  const h = 'hero' in command ? s.heroes.find(h => h.id === command.hero) : undefined;
  const f = h ? faction(p, h.id) : s.faction;
  switch (command.type) {
   case 'rest': {
    const next=apply(p,publicState(s),command).heroes.find(v=>v.id===h!.id)!;
    // A rest that recovers nothing is no action: passing says so, a rest pretended to do something.
    if(next.health===h!.health&&next.energy===h!.energy&&next.curse===h!.curse){score=IDLE;reason='Nothing to recover.';break;}
    score=recovery(h!,next)-1.3-(command.food?.length?.15:0);
    const plan=strategy.plan(h!);
    // Told to rest and resupply, a rest that recovers anything is what was agreed.
    if(preparing(orders[h!.id]))score+=2.5;
    // Close to the Overlord, a worn member of a faction at its peak rests before anything else.
    if(plan&&plan.objective.boss===s.overlord.id&&worn(h!)&&strategy.lastStand(plan.objective,plan.party.map(id=>s.heroes.find(v=>v.id===id)!))&&strategy.distance(h!.location,plan.objective.region,f)<=2)score+=7;
    if(plan&&!plan.objective.clue&&!plan.objective.war&&!plan.objective.escort&&plan.objective.region===h!.location&&h!.actions>1){
     const party=plan.party.map(id=>id===h!.id?next:s.heroes.find(v=>v.id===id)!);
     const ready=strategy.forecast(plan.objective,party);
     score+=Math.max(0,ready.win-plan.forecast.win)*8;
    }
    {const gained=[[next.health-h!.health,'health'],[next.energy-h!.energy,'energy']].filter(([n])=>Number(n)>0).map(([n,what])=>`${n} ${what}`).join(' and ');reason=`Recovering ${gained||'nothing'}${preparing(orders[h!.id])?', as agreed: no fight this turn':plan?plan.objective.war?` while holding a region for ${plan.objective.label}`:plan.objective.escort?` beside ${plan.objective.label}`:` before ${named(plan.objective)}`:''}.`;}break;
   }
   case 'travel': {
    if (!command.path.length) {
     // Passing is the honest way to do nothing: it says what the character waits for. It is worth what a rest that recovered
     // nothing used to be worth, so that a fight likely lost or a purchase not worth its gold is still declined for it.
     const waiting=strategy.plan(h!),late=awaited(waiting,h!.id);score=PASS;
     reason=preparing(orders[h!.id])?'As agreed, no fight this turn: nothing more to recover, learn or buy here.':waiting&&late.length&&h!.location===waiting.objective.region?`Waiting for ${late.map(first).join(' and ')}: the fight for ${named(waiting.objective)} was agreed together.`:!waiting?'Nothing within reach is worth a fight: waiting for the next turn.':waiting.following?`Staying beside ${first(waiting.following)}: nothing to fight here until ${first(waiting.following)} moves on.`:waiting.leading?.length?`Waiting for ${waiting.leading.map(first).join(' and ')} to come along to ${named(waiting.objective)}.`:waiting.objective.war?`Holding this region for ${waiting.objective.label}.`:`Not strong enough yet for ${named(waiting.objective)}: waiting for the party or the next turn.`;
     break;
    }
    const at = command.path.at(-1)!;
    const plan=strategy.plan(h!);score=-50;
    if(plan){
     const before=strategy.distance(h!.location,plan.objective.region,f),after=strategy.distance(at,plan.objective.region,f);
     if(after<before&&(plan.score>WORTH_WALKING||plan.pinned)){
      score=2+Math.min(3,Math.max(0,plan.score)*.7)+Math.min(2,before-after)*1.2+(after===0?1.5:0);
      if(after===0&&h!.actions>1&&plan.forecast.win>.75)score+=2;
     }
     {const more=Math.ceil(after/2),allies=plan.party.length-1;const company=allies?`, to fight there with ${allies===1?'an ally':`${allies} allies`}`:'';reason=more?`Heading for ${named(plan.objective)} in ${p.regions.find(r=>r.id===plan.objective.region)?.name??plan.objective.region}${company}; ${more} more Travel ${more===1?'action':'actions'} after this one.`:`This move reaches ${named(plan.objective)}${company}.`;}
     // An ally held by blue creatures fights them this turn: the move that reaches it comes before a lesson or a purchase, which
     // would leave no action to fight with (ai/strategy.ts > relief).
     {const held=plan.objective.enemies[0]?.color==='blue'?s.heroes.find(a=>a.id!==h!.id&&plan.party.includes(a.id)&&a.location===plan.objective.region&&a.health>0):undefined;
      if(held&&after===0&&after<before&&h!.actions>1){score+=RELIEF_FIRST;reason=`Going to ${first(held.id)}’s side in ${p.regions.find(r=>r.id===at)?.name??at}: ${first(held.id)} has to fight the blue creatures there this turn, and alone would likely lose.`;}}
     if(plan.onTheWay)reason=`${reason.replace(/\.$/,'')}, on the way to ${plan.onTheWay}: looking at one of his tokens costs nothing once a character stands on it.`;
     // On the way to something else, a move that ends where one of Kazzak's tokens lies lets the faction look at it for nothing.
     if(after<before&&score>0&&!plan.objective.clue&&strategy.clueAt(at,f)){score+=CLUE_STOP;reason+=` Stopping in ${p.regions.find(r=>r.id===at)?.name??at} on the way: one of Kazzak’s tokens lies there, and looking at it costs nothing.`;}
     // What the party agreed: a follower goes where the player's character is, a leader says where it expects him.
     const place=(id:string)=>p.regions.find(r=>r.id===id)?.name??id,order=orders[h!.id];
     if(plan.following){const more=Math.ceil(after/2),why=plan.joined?' (nothing to win alone yet)':'',fight=plan.objective.escort?'':`: ${named(plan.objective)} is fought at ${first(plan.following)}’s side`;reason=more?`Following ${first(plan.following)} to ${place(plan.objective.region)}${why}${fight}; ${more} more Travel ${more===1?'action':'actions'} after this one.`:`Joining ${first(plan.following)} in ${place(plan.objective.region)}${why}${fight}.`;}
     if(plan.leading?.length){const more=Math.ceil(after/2),who=plan.leading.map(first).join(' and ');reason=more?`Leading the way to ${named(plan.objective)} in ${place(plan.objective.region)}, for ${who} to come along; ${more} more Travel ${more===1?'action':'actions'} after this one.`:`Leading the way: this move reaches ${named(plan.objective)}, and waits there for ${who}.`;}
     // While the player still has actions, a leader sets off at once, and a follower moves once his partner has, or at once when there is something to fight where the partner stands.
     if(after<before&&(plan.score>WORTH_WALKING||plan.pinned)&&order){const partner=s.heroes.find(v=>v.id===plan.following);early=order.mode==='lead'&&!!plan.leading?.length||!!plan.following&&!!partner&&(partner.actions<2||!plan.objective.escort);}
     if(plan.pinned&&!plan.leading?.length)reason=`As agreed: ${reason[0].toLowerCase()}${reason.slice(1)}`;
     if(plan.objective.war){const more=Math.ceil(after/2);reason=`${plan.pinned?'As agreed: going':'Going'} to hold ${place(plan.objective.region)} for ${plan.objective.label}${more?` (${more} more Travel ${more===1?'action':'actions'})`:''}: with ${p.characters.find(c=>c.id===plan.objective.war!.partner)?.name.split(' ')[0]} in ${place(plan.objective.war.other)} when the enemy’s turn ends, the whole faction is rewarded.`;}
    }
    if(s.enemies.some(e=>e.region===at&&e.color==='blue'))score-=4*riskOf(h!.id);
    if(command.power){const power=card(p,command.power);score-=power.actionPower==='teleport'?command.path.length*.55:power.travelPower?.unequip?1:0;}
    // Retreat to a friendly town only when its recovery is worth the detour.
    const cap=capacity(p,h!),towns=p.regions.filter(r=>r.town===f||r.town==='both');
    const townBefore=Math.min(...towns.map(r=>strategy.distance(h!.location,r.id,f))),townAfter=Math.min(...towns.map(r=>strategy.distance(at,r.id,f)));
    // A character standing where its plan needs it, on a War's post or beside the fight it came for, does not leave it: not to
    // shop, and not to recover (24. 11. 2026.). A wounded holder used to walk to its post with one action and back to town with
    // the other, turn after turn, while its partner stood on the other post and passed. It rests where it stands instead.
    const posted=!!plan&&plan.objective.region===h!.location&&(!!plan.objective.war||plan.score>WORTH_WALKING);
    if(h!.health<cap.health*.35&&townAfter<townBefore&&!posted){const retreat=4+(townAfter===0?3:0);if(retreat>score){score=retreat;reason=`Falling back to town to recover: ${first(h!.id)} is at ${h!.health} of ${cap.health} health.`;}}
    // With the gold in hand and something in the Merchant's row worth having, a friendly town is worth the walk.
    // Told to rest and resupply: the nearest friendly town is where that is done.
    if(preparing(orders[h!.id])&&townAfter<townBefore){const trip=5+(townAfter===0?2:0);if(trip>score){score=trip;reason=`As agreed, no fight this turn: going to town to rest, train and shop${townAfter?` (${Math.ceil(townAfter/2)} more Travel ${Math.ceil(townAfter/2)===1?'action':'actions'})`:''}.`;}}
    const want=shopping(h!);
    if(want.value>shopWorth&&townAfter<townBefore&&!posted){const trip=(foe==='kelthuzad'?Math.min(10,3.5+want.value*.8):Math.min(8.5,2.5+want.value*.55))+(townAfter===0?1:0);if(trip>score){score=trip;reason=`Going to town for ${want.name}: it improves this character’s equipment, and the gold is there.`;}}
    if(s.enemies.some(e=>e.region===at&&e.color==='blue')){
     // Blue creatures are fought by whoever ends a move beside them, with his very next action, and he cannot leave or wait: it is
     // a fight walked into. It is weighed with those who will be there for it: allies already in the region, and the plan's own
     // party when it can still arrive in time. A fight likely lost is not walked into, whatever lies behind it.
     // Who comes: an ally already there, or one these bots steer whose own plan leads through this region and who can still
     // get there in time for the fight (with an action to spare when it is fought this turn).
     // An ally who has no action left this turn is not counted on (25. 11. 2026.): its plan can be another by its next turn, and
     // the character that walked in is then held to the fight alone. One measured character stood so before a wraith it had no
     // chance against, while both allies it had counted on walked elsewhere after the next Event.
     const moves=h!.actions-1,comes=(a:Hero)=>{
      if(a.location===at)return a.actions>0||!moves;
      if(options.independent?.includes(a.id)||distance(p,a.location,at,f)>2||a.actions<(moves?2:1))return false;
      const theirs=strategy.plan(a);
      return !!theirs&&(theirs.objective.region===at||strategy.distance(at,theirs.objective.region,f)<strategy.distance(a.location,theirs.objective.region,f));
     };
     const mates=s.heroes.filter(a=>a.id!==h!.id&&faction(p,a.id)===f&&a.health>0&&comes(a));
     const fight=strategy.guardFight(at,[h!,...mates]);
     if(fight&&fight.win<strategy.GUARD_ODDS&&!equipped(p,h!).some(id=>card(p,id).leaveBlue||card(p,id).travelThroughBlue)){score=Math.min(score,PASS-2-(1-fight.win)*8);reason=`Not walking into the blue creatures in ${p.regions.find(r=>r.id===at)?.name??at}: whoever stops there must fight them at once, and ${mates.length?'the party':first(h!.id)+' alone'} would likely lose.`;}
    }
    break;
   }
   case 'challenge': {
    const party = [h!, ...command.allies.map(id => s.heroes.find(h => h.id === id)!)];
    const at=command.region??h!.location;
    let objective=strategy.targets(f).find(o=>o.id===command.target&&o.region===at);
    // The opposing party: with the bounty on one of its characters where there is one (ai/strategy.ts > objectives).
    if(command.target==='pvp')objective=strategy.targets(f).find(o=>o.bounty&&o.region===at)??({id:'pvp',region:at,label:'opposing party',enemies:[],pvp:s.heroes.filter(v=>faction(p,v.id)!==f&&v.location===at).map(v=>v.id)} satisfies Objective);
    if(!objective){score=-30;reason='This opponent is not among this faction’s objectives: the fight brings no reward.';break;}
    if(objective.clue){score=-30;reason='Investigate the clue before committing a Challenge.';break;}
    // What the party agreed decides whom a bot fights beside. Blue creatures leave no choice: that Challenge is the only legal action.
    const order=orders[h!.id],beside=party.some(a=>a.id!==h!.id&&order?.partners.includes(a.id)),forced=s.enemies.some(e=>e.region===at&&e.color==='blue');
    // A bot that joined the player because it can win nothing alone fights at his side like one told to come with him.
    const together=!!order&&(order.mode!=='alone'||!!strategy.plan(h!)?.following);
    if(preparing(order)&&!forced){score=HOLD;reason=`As agreed, ${first(h!.id)} takes no fight this turn: resting, training and shopping instead.`;break;}
    if(order&&!forced&&command.target!=='pvp'){
     if(!together&&beside){score=HOLD;reason=`Going its own way this turn: ${first(h!.id)} does not ask ${partnerNames(p,s,order)} along.`;break;}
     if(order.mode!=='alone'&&!beside){score=HOLD;reason=order.mode==='follow'?`Waiting for ${partnerNames(p,s,order)}: this turn ${first(h!.id)} fights only at ${partnerNames(p,s,order)}’s side.`:`Waiting for ${partnerNames(p,s,order)} to arrive: this fight was agreed together.`;break;}
    }
    // A fight the party named is taken by the party the council named: a bot that got there first waits for the allies who cannot join yet.
    const mine=strategy.plan(h!),isNamed=!!mine?.pinned&&targetKey(mine.objective)===targetKey(objective),late=isNamed?awaited(mine,h!.id).filter(id=>!party.some(a=>a.id===id)):[];
    if(late.length&&!forced&&command.target!=='pvp'){score=HOLD;reason=`Waiting for ${late.map(first).join(' and ')}: this fight was agreed together.`;break;}
    const forecast=strategy.forecast(objective,party);
    score=strategy.value(objective,party,forecast,riskOf(h!.id));
    // The fight the party named: the bot takes it on a little sooner than one it only happened upon.
    const agreed=order?.mode!=='follow'&&(order?.target===targetKey(objective)||isNamed);if(agreed)score+=2;
    // A faction at its peak fights the Overlord rested: it waits until every member has most of his health and energy.
    if(strategy.lastStand(objective,party)&&party.some(worn)){score=-6;reason='Resting first: the party is not at full strength for the Overlord.';break;}
    if(objective.enemies[0]?.color==='blue')score+=5;
    // A leader calls the fight as soon as the party stands together.
    early=order?.mode==='lead'&&beside&&score>0;
    reason=`${agreed?'As agreed, fighting':'Fighting'} ${objective.quest?'for ':''}${named(objective)} ${party.length>1?`with ${party.length} characters`:'alone'}: about ${forecast.rounds} ${forecast.rounds===1?'round':'rounds'} and ${forecast.wounds.toFixed(1)} wounds expected; ${forecast.win>.8?'low':forecast.win>.5?'moderate':'high'} risk.`;break;
   }
   case 'ability': {
    const a = card(p, command.card).abilities.find(a => a.id === command.ability)!;
    score = 10;
    if (a.timing === 'wound') { const target = s.heroes.find(h => h.id === (command.args?.target ?? command.hero))!; score = capacity(p, target).health - target.health >= 2 ? 30 : -5; }
    if (a.timing === 'reroll') score = s.battle?.active?.dice.some(d => !d.rerolled && d.value < s.battle!.active!.threat) ? 15 : -5;
    reason = "Using an available ability at the right time."; break;
   }
   case 'attacker': score = pool(p, h!).blue + h!.health * .1; reason = "Choosing the party’s attack order."; break;
   case 'reroll': { const d = s.battle!.active!.dice.find(d => d.id === command.dice[0])!; score = d.value < s.battle!.active!.threat ? 12 - d.value : -5; reason = "Rerolling a miss or a dangerous low result."; break; }
   case 'wound': score = command.pet ? 30 : h!.health * 2 + h!.energy * .1; reason = "Assigning wounds while keeping participants alive."; break;
   case 'penalty': score = command.dice.reduce((n, id) => n + (s.battle!.active!.dice.find(d => d.id === id)?.color === 'green' ? 0 : -1), 0); break;
   case 'manage': score = scoreLoadout(p,h!,command,bias); reason = "Choosing a complete loadout within slot, category and energy limits."; break;
   case 'train': {
    score = trainValue(h!,command.cards); const plan=strategy.plan(h!);
    reason = plan&&plan.objective.boss===s.overlord.id&&!plan.objective.clue?`Learning these before facing ${named(plan.objective)}: they improve the strongest loadout this character can equip, and the gold buys nothing after that fight.`:"These powers improve the strongest loadout this character can equip."; break; }
   case 'town': {
    const op = command.operations[0];
    if (op?.op === 'buy') {
     // Every purchase of the visit, each weighed with the gold and the bag the ones before it left: the visit is one action.
     let buyer=h!,worth=0,usable=true;
     for(const buy of command.operations)if(buy.op==='buy'){
      const c=card(p,buy.card);if(!(c.level<=buyer.level&&usableItem(p,buyer,c))){usable=false;break;}
      worth+=itemGain(buyer,c.id,buy.discard)-dear(buyer,c.price)*.4;
      buyer={...buyer,gold:buyer.gold-c.price,bag:[...buyer.bag.filter(v=>v!==buy.discard),c.id]};
     }
     score=usable?worth-1.2+(worth>.2&&stalled(h!)?IDLE_GAIN:0):-5; if(score>shopWorth)score+=4; if (command.operations.some(o=>o.op==='buy'&&o.discard===o.card)) score = -20;
    }
    else if (op?.op === 'sell') score = h!.bag.includes(op.card) && bagSizeValue(p, h!) >= 3 ? 2 : -5;
    else if(op?.op==='train')score=trainValue(h!,command.operations.filter(o=>o.op==='train').map(o=>o.card))+.1;
    else score = -1;
    const next=apply(p,publicState(s),command).heroes.find(v=>v.id===h!.id)!;
    // A visit to town that buys, sells, learns and recovers nothing is no action: the character passes instead.
    if(!op&&next.health===h!.health&&next.energy===h!.energy&&next.curse===h!.curse){score=IDLE;reason='Nothing to do in town.';break;}
    score+=recovery(h!,next);reason = "The best mix of recovery, purchases and training this Town action allows.";
    if(preparing(orders[h!.id])){score+=1.5;reason='As agreed, no fight this turn: the best mix of recovery, purchases and training this Town action allows.';}
    break;
   }
   case 'reward': score=itemGain(h!,command.card,command.discard);reason="Assigning the reward by its improvement to each hero’s complete equipment.";break;
   case 'talent': score = itemValue(p, command.card,h!); reason = "Choosing a talent that supports learned powers and equipment."; break;
   case 'quest': {
    // The next quest's deck, by the faction's average level: green quests are of level 2–3, yellow of 3–4, red of 4–5.
    // Measured (25. 11. 2026.): a faction drew red from an average of 3.67 (two characters of level 4 and one of 3). Of fifteen
    // red quests drawn in four campaigns three were finished; yellow ones drawn in the same turns were finished two times in
    // three. An unfinished quest holds one of the faction's five places to the end. Red is now drawn from an average of 4.
    const level = s.heroes.filter(h => faction(p, h.id) === s.reward?.faction).reduce((n,h) => n + h.level,0) / (s.heroes.length/2);
    score = 5 - Math.abs(QUEST_DECK_LEVEL[command.tier] - level) * 3; reason = "Choosing quest difficulty for the faction’s level."; break; }
   case 'skip-quest': score=5;reason='All replacement quest decks are empty; continuing the campaign.';break;
   case 'bid': {
    const value=s.auction?itemValue(p,s.auction.item,h!):0;
    const kept=foe==='kelthuzad'?0:h!.level<4?3:1,limit=Math.max(0,Math.min(h!.gold-kept,Math.floor(value*(foe==='kelthuzad'?1:.8))));
    score=-Math.abs(command.amount-limit);reason = "Valuing this auction item while reserving gold for class development.";break;
   }
   case 'peek':score=40;reason="Investigating the clue before spending an action on Kazzak.";break;
   case 'purify':score=8;reason="Cleansing plague to weaken creatures in this zone.";break;
   case 'claim-relic':score=h!.level*2+h!.health;reason="Giving the relic to a hero ready for Kel’Thuzad.";break;
   case 'event-choice':{
    const step=s.eventFlow?.steps[0],a=command.choice;
    score=a.mode==='skip'?0:1;reason="Choosing an event benefit for the hero’s current needs.";
    if(a.mode==='skip'){
     if(step?.kind==='zeppelin'){const plan=strategy.plan(h!);reason=plan?h!.location===plan.objective.region?`Staying: ${first(h!.id)} already stands where ${named(plan.objective)} is.`:`Staying: no flight point is a Travel action nearer to ${named(plan.objective)}.`:'Staying: nothing to fly to.';}
     break;
    }
    if(step?.kind==='professions')score=a.mode==='gold'?h!.level:Math.min(capacity(p,h!).health-h!.health,a.health??0)*2+Math.min(capacity(p,h!).energy-h!.energy,h!.level-(a.health??0));
    if(step?.kind==='retrain')score=a.mode==='gold'?h!.level*2:(a.talents??[]).reduce((n,id)=>n+itemValue(p,id),0)-h!.talents.reduce((n,id)=>n+itemValue(p,id),0);
    if(step?.kind==='tribute')score=-itemValue(p,a.card!);
    if(step?.kind==='sell')score=Math.floor(card(p,a.card!).price/2)-itemValue(p,a.card!)*2;
    // At half price: by what the item adds to what the character can equip, as a purchase in town is weighed.
    if(step?.kind==='merchants'){const c=card(p,a.card!),gain=c.level<=h!.level&&usableItem(p,h!,c)?itemGain(h!,c.id,a.discard):0;score=gain>.3?gain+1-Math.ceil(c.price/2)*.15:-1;}
    if(step?.kind==='zeppelin'){
     // The Goblin Zeppelin carries a character to a flight point of its own faction (24. 11. 2026.). A bot used to take it wherever it
     // came nearer to any quest creature of its faction: one that had walked two Travel actions to the fight it agreed on flew off
     // to another quest. It now flies only where that saves it at least a Travel action on the way to what it is going for, its
     // plan, which holds what the party agreed; a character already there stays.
     const plan=strategy.plan(h!),before=plan?strategy.distance(h!.location,plan.objective.region,f):0,after=plan?strategy.distance(a.region!,plan.objective.region,f):0;
     const fight=strategy.guardFight(a.region!,[h!]);
     score=!plan||before-after<2?-3:fight&&fight.win<strategy.GUARD_ODDS?-20:(before-after)*.9;
     if(plan)reason=`Flying to ${p.regions.find(r=>r.id===a.region)?.name??a.region}: ${Math.floor((before-after)/2)} Travel ${Math.floor((before-after)/2)===1?'action':'actions'} nearer to ${named(plan.objective)}.`;
    }
    if(step?.kind==='horizons'){
     const q=p.quests.find(q=>q.id===a.quest)!,level=s.heroes.filter(h=>faction(p,h.id)===f).reduce((n,h)=>n+h.level,0)/(s.heroes.length/2),tier=QUEST_DECK_LEVEL[a.tier!];
     score=Math.abs(q.level-level)-Math.abs(tier-level)-1;
     // A quest a character of the faction is going for, or one the party named for an ally, is not the one to give up.
     const team=s.heroes.filter(v=>faction(p,v.id)===f);
     if(team.some(v=>strategy.plan(v)?.objective.quest===q.id)||strategy.targets(f).some(o=>o.quest===q.id&&team.some(v=>orders[v.id]?.target===targetKey(o)))){score=-6;reason=`Keeping “${q.name}”: the faction is going for it.`;}
    }
    if(step?.kind==='beasts'){
     // The Beasts of Lordaeron: a faction pushes a group of blue creatures up to two regions (24. 11. 2026.). A push used to be
     // weighed by where the group ends alone, so a group was moved for the sake of moving it and one that stood on the faction's own
     // quest was as likely to stay. A push is now worth what the new region is worth over the one the group leaves: away from this
     // faction's characters, its quest creatures and where its characters are headed, toward the other faction's and onto its quests.
     const friendly=s.heroes.filter(h=>faction(p,h.id)===f),enemy=s.heroes.filter(h=>faction(p,h.id)!==f);
     const headed=new Set(friendly.map(v=>strategy.plan(v)?.objective.region));
     const ours=(at:string)=>headed.has(at)||s.enemies.some(e=>e.region===at&&e.faction===f),theirs=(at:string)=>s.enemies.some(e=>e.region===at&&!!e.faction&&e.faction!==f);
     const worth=(at:string)=>Math.min(...friendly.map(h=>distance(p,at,h.location,f)))-Math.min(...enemy.map(h=>distance(p,at,h.location,f)))-(ours(at)?4:0)+(theirs(at)?3:0);
     const from=s.enemies.find(e=>e.id===a.enemy)?.region??a.region!,name=(id:string)=>p.regions.find(r=>r.id===id)?.name??id;
     score=worth(a.region!)-worth(from);
     reason=ours(from)&&!ours(a.region!)?`Pushing the blue creatures out of ${name(from)}, where the faction is headed.`:theirs(a.region!)?`Pushing the blue creatures into ${name(a.region!)}, onto a quest of the other faction.`:`Pushing the blue creatures to ${name(a.region!)}: away from the faction’s characters, toward the other’s.`;
    }
    if(step?.kind==='nefarian'){
     // Every region offered is as near the Bulwark as the others; what differs is who can reach him there.
     const near=(side:boolean)=>Math.min(...s.heroes.filter(v=>(faction(p,v.id)===f)===side).map(v=>distance(p,a.region!,v.location,faction(p,v.id))));
     score=1+(near(false)-near(true))*.2;reason=`Moving Nefarian to ${p.regions.find(r=>r.id===a.region)?.name??a.region}: nearer to the faction’s characters than to the other’s.`;
    }
    break;
   }
   case 'respawn': score = p.regions.find(r => r.id === command.region)?.town ? 3 : 0; reason = "Returning to a safe region to recover."; break;
   case 'armor': score = command.damage * 2 + command.defense; reason = "Blocking ranged hits first."; break;
   case 'trade': {
    const to=s.heroes.find(v=>v.id===command.to)!;
    const next=structuredClone(h!);next.bag=next.bag.filter(id=>!command.items.includes(id));
    const recipient=structuredClone(to);recipient.bag.push(...command.items);
    score=(bestEquipment(recipient)-bestEquipment(to)+bestEquipment(next)-bestEquipment(h!))*3-.8;
    if(score<=0)score=NEVER;
    reason='Sharing an unused item with an ally who can equip it.';break;
   }
   case 'power-action': {
    const next=apply(p,publicState(s),command);
    score=s.heroes.filter(v=>faction(p,v.id)===f).reduce((n,v)=>n+recovery(v,next.heroes.find(a=>a.id===v.id)!),0)-.8;
    reason='Using the recovery power when the party gains more than its energy cost.';break;
   }
   case 'summon': {
    const target=s.heroes.find(v=>v.id===command.target)!,plan=strategy.plan(target);
    score=plan?(strategy.distance(target.location,plan.objective.region,f)-strategy.distance(h!.location,plan.objective.region,f))*2-card(p,equipped(p,h!).find(id=>card(p,id).actionPower==='summon')!).energy:-5;
    if(target.location===h!.location)score=-20;
    reason='Summoning an ally to shorten their route to the shared objective.';break;
   }
   case 'portal': {
    const travelers=[...(command.self===false?[]:[h!.id]),...command.allies].map(id=>s.heroes.find(h=>h.id===id)!);
    score=travelers.reduce((n,v)=>n+(v.health<capacity(p,v).health*.3?5:-5),0)-2;
    if(p.regions.find(r=>r.id===h!.location)?.home===f)score=-20;
    reason='Using Portal to bring a badly injured party home for recovery.';break;
   }
   case 'loot':score=itemValue(p,command.card,h!)+(usableItem(p,h!,card(p,command.card))?2:0)-(command.discard?itemValue(p,command.discard,h!):0);reason='Taking useful loot without discarding a stronger item.';break;
   default: score = 0;
  }
  const tactical=tacticalScore(p,s,command,riskOf(h?.id),worth);if(tactical){score=tactical.score;reason=tactical.reason;}
  return { command, score, reason, index, early };
 }).filter(v=>!options.early||v.early);
 if(s.battle&&s.battle.stage!=='over'){
  // Compare optional gains with the best mandatory continuation, including wounds.
  const forced=scored.filter(v=>!['ability','reroll'].includes(v.command.type));
  const bestForced=Math.max(...forced.map(v=>v.score));
  if(Number.isFinite(bestForced))for(const v of forced)v.score-=bestForced;
  if(s.battle.stage==='pool'){
   const beam=scored.filter(v=>v.command.type==='ability').sort((a,b)=>b.score-a.score).slice(0,4);
   for(const v of beam){
    if(v.command.type!=='ability'||v.score<-5)continue;
    try{
     const next=apply(p,publicState(s),v.command);
     if(next.battle?.stage!=='pool'||next.respawns.length)continue;
     const follow=abilityCommands(p,next).filter((c):c is Extract<Command,{type:'ability'}>=>c.type==='ability').slice(0,24);
     const gain=Math.max(0,...follow.map(c=>abilityScore(p,next,c,worth)));
     const combo=(v.score+gain)*.85-.05;
     if(combo>v.score){v.score=combo;v.reason+=' Preparing a useful follow-up power.';}
    }catch{/* The supplied legal list remains the sole source of actual commands. */}
   }
  }
  for(const v of scored)if(v.command.type==='ability'&&v.score<=0)v.score=-10000;
 }
 scored.sort((a,b)=>b.score-a.score||(JSON.stringify(a.command)<JSON.stringify(b.command)?-1:JSON.stringify(a.command)>JSON.stringify(b.command)?1:0));
 // On the table, a move marked NEVER is no move at all. When nothing else is on offer (bots out of actions while a player beside
 // them still acts, with only free transfers left to them) the planner declines; it used to pass an item back and forth without end.
 if (!scored.length || !s.battle && scored[0].score <= NEVER) return undefined;
 const best = scored[0]; return { command: best.command, score: Math.round(best.score * 100) / 100, reason: best.reason, alternatives: legal.length,
  considered:scored.slice(0,3).map(({command,score,reason})=>({command,score:Math.round(score*100)/100,reason})) };
}
function bagSizeValue(p: ContentPack, h: Hero) { return h.bag.filter(id => !card(p, id).bagExempt).length; }
