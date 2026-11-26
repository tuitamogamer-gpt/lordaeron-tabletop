import type { ContentPack, Setup } from '../../rules/model.js';
import { RULES_REVISION } from '../../rules/common.js';
import { BOARD_REGIONS, LEGACY_REGIONS } from '../board-2005.js';
import { BASE_CHARACTERS, STARTING_CARDS } from './characters.js';
import { BASE_CREATURES } from './creatures.js';
import { BASE_QUESTS } from './quests.js';
import { BASE_EVENTS, AUCTION_CARDS } from './events.js';
import { BASE_OVERLORDS } from './overlords.js';
import { TRIANGLE_ITEMS } from './triangle-items.js';
import { SQUARE_ITEMS } from './square-items.js';
import { CIRCLE_ITEMS } from './circle-items.js';
import { SPECIAL_ITEMS } from './special-items.js';
import { WARRIOR_CARDS } from './warrior.js';
import { MAGE_CARDS } from './mage.js';
import { HUNTER_CARDS } from './hunter.js';
import { ROGUE_CARDS } from './rogue.js';
import { PRIEST_CARDS } from './priest.js';
import { WARLOCK_CARDS } from './warlock.js';
import { PALADIN_CARDS } from './paladin.js';
import { DRUID_CARDS } from './druid.js';
import { SHAMAN_CARDS } from './shaman.js';
export const CLASS_CARDS=[...WARRIOR_CARDS,...MAGE_CARDS,...HUNTER_CARDS,...ROGUE_CARDS,...PRIEST_CARDS,...WARLOCK_CARDS,...PALADIN_CARDS,...DRUID_CARDS,...SHAMAN_CARDS];
export const BASE_ITEMS=[...TRIANGLE_ITEMS,...SQUARE_ITEMS,...CIRCLE_ITEMS,...SPECIAL_ITEMS];
export const BASE_PACK:ContentPack={
 id:'base-2005-faq-1.4-v7',name:'World of Warcraft · 2005 + FAQ 1.4',officialComplete:true,
 regions:BOARD_REGIONS,earlierMaps:[{before:4,regions:LEGACY_REGIONS}],
 // The talents whose level was entered wrongly until rules revision 6, with the level they carried (docs/TALENT-LEVELS-2026-11-26.md).
 earlierLevels:[{before:6,levels:{'paladin-holy-shield':3,'paladin-mace-specialization':2,'mage-ice-block':3,'mage-arcane-meditation':2,'mage-combustion':4,'mage-incinerate':5,'rogue-improved-backstab':2,'rogue-ruthlessness':4,'rogue-opportunity':3,'rogue-improved-dual-wield':3,'rogue-relentless-strikes':2,'rogue-preparation':4,'rogue-premeditation':5,'priest-improved-smite':4,'priest-meditation':3,'warlock-fel-stamina':3,'warlock-conflagrate':5,'warlock-sacrifice':4,'shaman-elemental-fury':5,'shaman-improved-windfury':4}}],
characters:BASE_CHARACTERS,creatures:BASE_CREATURES,quests:BASE_QUESTS,events:BASE_EVENTS,overlords:BASE_OVERLORDS,
 cards:[...STARTING_CARDS,...CLASS_CARDS,...BASE_ITEMS,...AUCTION_CARDS],xp:[0,4,10,18,28],
 track:{2:'triangle',4:'event',5:'triangle',7:'event',8:'triangle',10:'event',11:'triangle',13:'event',14:'square',16:'event',17:'square',19:'event',20:'square',22:'event',23:'circle',25:'event',26:'circle',29:'circle'},
};
export const DEFAULT_SETUP:Setup={seed:2005,roster:['grumbaz-crowsblood','sofeea-icecall','zowka-shattertusk','brandon-lightstone','burbon-fang','artumnis-moondream'],overlord:'kelthuzad',variants:{overlordOnly:true,rules:RULES_REVISION}};
export const CONTENT_COVERAGE=[
 {name:"Characters and starting cards",expected:16,note:"16 character sheets: racial powers, starting equipment, capacities and seven slots."},
 {name:'Power + Talent',expected:216,note:"108 powers and 108 talents across all nine classes."},
 {name:"Items",expected:120,note:"46 triangle, 30 square, 16 circle and 28 special items."},
 {name:"Quests",expected:80,note:"40 for each faction, with creature placement and rewards."},
 {name:"Events",expected:52,note:"47 base events and 5 Kel’Thuzad events, with choices, auctions and world bosses."},
 {name:"Creatures",expected:13,note:"Values and effects verified against the reference sheet."},
 {name:"Overlords",expected:3,note:"Kazzak, Nefarian and Kel’Thuzad, with profiles for four and six characters."},
];
