import { faction } from '../rules/common.js';
import type { Battle, Command, ContentPack, State } from '../rules/model.js';
type DecisionState=Pick<State,'heroes'|'faction'|'phase'|'battle'|'reward'>&Partial<Pick<State,'eventFlow'>>;
export function lastEscapedHero(battle: Pick<Battle,'report'>): string | undefined {
 const prefix='escaped:';
 for(let i=battle.report.length-1;i>=0;i--) if(battle.report[i].startsWith(prefix)) return battle.report[i].slice(prefix.length);
}
export function decisionOwners(p:ContentPack,s:DecisionState,c:Command):string[]{
 const team=(f=s.faction)=>s.heroes.filter(h=>faction(p,h.id)===f).map(h=>h.id);
 if(c.type==='attacker'){
  const b=s.battle;if(s.phase!=='combat'||b?.stage!=='attacker')return [];
  const remaining=b.participants.filter(id=>!b.defeated.includes(id)&&!b.acted.includes(id));
  const next=remaining.filter(id=>faction(p,id)===b.nextFaction),eligible=next.length?next:remaining;
  if(!eligible.includes(c.hero))return [];
  // Choosing attack order is shared by the eligible allies. Once selected,
  // the attacker's own seat controls powers, payment and dice.
  return eligible.filter(id=>faction(p,id)===faction(p,c.hero));
 }
 if(c.type==='wound'){
  const b=s.battle;if(s.phase!=='combat'||b?.stage!=='wounds'||!b.participants.includes(c.hero)||b.defeated.includes(c.hero))return [];
  return b.participants.filter(id=>!b.defeated.includes(id)&&faction(p,id)===faction(p,c.hero));
 }
 // A reward is the party's to hand out: every surviving participant has a say, so a player can give an item to the ally beside him
 // and a bot does not take one while a player stands in the same party. Who receives it is still asked (multiplayer/online.ts > drafted).
 if((c.type==='reward'||c.type==='claim-relic')&&s.phase==='reward'&&s.reward?.eligible.includes(c.hero))return[...s.reward.eligible];
 // An Event that asks a faction, not a character (pushing the blue creatures of The Beasts of Lordaeron, replacing a quest under
 // New Horizons, moving Nefarian) is the whole faction's to answer (24. 11. 2026.). The rules name one character for it, the one
 // with the most experience; where that was a bot, the bot answered though a player sat at the table.
 if(c.type==='event-choice'){const step=s.eventFlow?.steps[0];if(step?.faction&&step.hero===c.hero)return team(step.faction);}
 if('hero'in c)return[c.hero];
 if(c.type==='armor')return team(c.faction);
 if(c.type==='quest')return s.reward?.replacementFaction?team(s.reward.replacementFaction):s.reward?.eligible??[];
 if(c.type==='skip-quest')return team(s.reward?.replacementFaction??s.reward?.faction??s.faction);
 if(['roll','reroll','penalty','monster','tokens'].includes(c.type)||(c.type==='advance'&&['after-pool','reroll','after-tokens'].includes(s.battle?.stage??'')))return s.battle?.active?[s.battle.active.heroId]:[];
 // Ice Block removes the solo attacker from the fight. That seat still owns the final dismissal.
 const battle=s.battle;
 if(c.type==='closeBattle'&&battle?.stage==='over'&&!battle.participants.length){
  const escaped=lastEscapedHero(battle);
  return escaped&&s.heroes.some(h=>h.id===escaped)?[escaped]:[];
 }
 if(c.type==='closeBattle'||c.type==='advance'){const alive=s.battle?.participants.filter(id=>!s.battle!.defeated.includes(id))??[];return alive.length?alive:s.battle?.participants??[];}
 if(c.type==='endManagement'&&s.phase==='final-management')return s.heroes.map(h=>h.id);
 return team();
}
export function botOwns(p:ContentPack,s:DecisionState,c:Command,bots:string[]){
 const ids=decisionOwners(p,s,c);return ids.length>0&&ids.every(id=>bots.includes(id))&&(c.type!=='challenge'||c.allies.every(id=>bots.includes(id)))&&(c.type!=='trade'||bots.includes(c.to))&&(c.type!=='portal'||c.allies.every(id=>bots.includes(id)))&&(c.type!=='summon'||bots.includes(c.target));
}
