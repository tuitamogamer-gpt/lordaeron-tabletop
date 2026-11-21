import { ENERGY_USES, ORDER_MODES, PREPARE, STANCES, type EnergyUse, type OrderMode, type Stance, type Tactics } from '../ai/orders';

/**
 * The party plan: what the player and the bots beside him agree before their faction's turn (ai/orders.ts).
 * The agreement is kept in the browser with the choice whether the table asks before every turn. It holds until it is
 * changed: a new turn opens the council with last turn's plan chosen.
 *
 * From 21. 11. 2026 the plan also holds, for each ally, the objective named for it and how it is to fight (its stance, and how
 * freely it spends energy). A named objective holds while it stands on the board; "no fight this turn" holds for the faction
 * turn it was agreed in and not beyond, so that an ally is never left resting for the rest of a campaign by an old agreement.
 */
const KEY = 'lordaeron-party-plan-v1';
export interface PartyPlanChoice {
 modes: Partial<Record<string, OrderMode>>; ask: boolean;
 /** How each ally is to fight: nothing set is a steady stance and energy spent as it judges. */
 tactics: Partial<Record<string, { stance?: Stance; energy?: EnergyUse }>>;
 /** The objective named for an ally (ai/orders.ts > target), and the faction turn it was named in. */
 targets: Partial<Record<string, { key: string; turn: string }>>;
}
// Tests of the rest of the table run without the council unless they ask for it, as they run without announcements.
const DEFAULT_ASK = import.meta.env?.MODE !== 'test';
export function loadPartyPlan(): PartyPlanChoice {
 try {
  const saved = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Partial<PartyPlanChoice> | null, modes: PartyPlanChoice['modes'] = {};
  for (const [id, mode] of Object.entries(saved?.modes ?? {})) if (ORDER_MODES.includes(mode as OrderMode)) modes[id] = mode as OrderMode;
  const tactics: PartyPlanChoice['tactics'] = {}, targets: PartyPlanChoice['targets'] = {};
  for (const [id, t] of Object.entries(saved?.tactics ?? {})) {
   const stance = STANCES.includes(t?.stance as Stance) ? t!.stance : undefined, energy = ENERGY_USES.includes(t?.energy as EnergyUse) ? t!.energy : undefined;
   if (stance || energy) tactics[id] = { ...(stance ? { stance } : {}), ...(energy ? { energy } : {}) };
  }
  for (const [id, t] of Object.entries(saved?.targets ?? {})) if (t && typeof t.key === 'string' && t.key && typeof t.turn === 'string') targets[id] = { key: t.key, turn: t.turn };
  return { modes, ask: typeof saved?.ask === 'boolean' ? saved.ask : DEFAULT_ASK, tactics, targets };
 } catch { return { modes: {}, ask: DEFAULT_ASK, tactics: {}, targets: {} }; }
}
/**
 * What the plan holds for each ally in this faction turn, as the orders take it (ai/orders.ts > partyOrders). "No fight this
 * turn" is passed on only in the turn it was agreed in.
 */
export function agreedTactics(plan: PartyPlanChoice, turn: string): Partial<Record<string, Tactics>> {
 const out: Partial<Record<string, Tactics>> = {};
 for (const id of new Set([...Object.keys(plan.tactics), ...Object.keys(plan.targets)])) {
  const named = plan.targets[id], target = named && (named.key !== PREPARE || named.turn === turn) ? named.key : undefined;
  out[id] = { ...plan.tactics[id], ...(target ? { target } : {}) };
 }
 return out;
}
export function savePartyPlan(plan: PartyPlanChoice) { try { localStorage.setItem(KEY, JSON.stringify(plan)); } catch { /* the plan lasts until the tab closes */ } }

/** The three agreements in the words of the table. `short` completes "Sofeea …" on the table's button and in a notice. */
export const ORDER_WORDS: Record<OrderMode, { label: string; short: string; note: string; icon: string }> = {
 alone: { label: 'Go your own way', short: 'goes alone', icon: 'compass', note: 'Picks its own objective, never counts on your characters and leaves alone what stands where they are. While it can win nothing alone, it stays with you.' },
 follow: { label: 'Come with me', short: 'comes with you', icon: 'users', note: 'Walks to your character once you have moved, keeps its actions for your Challenge and fights only at your side.' },
 lead: { label: 'Lead, I follow', short: 'leads the way', icon: 'flag', note: 'Chooses an objective for both of you, sets off first so that you see where, and waits for you there.' },
};

/** How ready an ally is to take a fight, in the words of the table. */
export const STANCE_WORDS: Record<Stance, { label: string; note: string }> = {
 careful: { label: 'Careful', note: 'rests sooner and declines a fight it is not sure of' },
 steady: { label: 'Steady', note: 'weighs a fight as it always has' },
 bold: { label: 'Bold', note: 'takes a fight at worse odds and rests less' },
};
/** How freely an ally pays for powers in a fight. */
export const ENERGY_WORDS: Record<EnergyUse, { label: string; note: string }> = {
 save: { label: 'Save', note: 'pays for a power only where it clearly turns the round' },
 normal: { label: 'As needed', note: 'pays for powers as it judges' },
 spend: { label: 'Spend freely', note: 'uses every power that helps at all' },
};
