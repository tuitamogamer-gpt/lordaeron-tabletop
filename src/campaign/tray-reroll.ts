import { card } from '../rules/common';
import type { Color, Command, ContentPack } from '../rules/model';

type AbilityCommand = Extract<Command, { type: 'ability' }>;
/**
 * A talent that rolls dice of the player's own choice again, by itself: Arcane Focus (up to the mage's level in blue dice),
 * Nature's Grasp (green), Opportunity (red). The rules list every combination of dice as a separate command, and until
 * 21 Nov 2026 the power's row showed them as a list ("Dice: blue 2 (#0), blue 5 (#3)") beside a checkbox "Use selected tray
 * dice". It is the same act as the reroll of the step, so it is played the same way: select the dice in the tray, press the
 * button. `commands` are the legal choices; `max` is the most dice it can take now.
 */
export interface TrayReroll { hero: string; card: string; ability: string; name: string; max: number; colors?: Color[]; commands: AbilityCommand[] }

const same = (a: readonly number[] = [], b: readonly number[]) => a.length === b.length && [...a].sort((x, y) => x - y).join() === [...b].sort((x, y) => x - y).join();

/** The rerolls of this kind among the powers that can be used now, one for each talent. */
export function trayRerolls(p: ContentPack, skills: AbilityCommand[]): TrayReroll[] {
 const found = new Map<string, TrayReroll>();
 for (const c of skills) {
  const source = card(p, c.card), ability = source.abilities.find(a => a.id === c.ability), effect = ability?.effects.length === 1 ? ability.effects[0] : undefined;
  // Only a power whose whole effect is this reroll, and whose only choice is the dice: anything else keeps its own row of choices.
  if (effect?.op !== 'reroll-selected' || !c.args?.dice?.length || Object.keys(c.args).some(key => key !== 'dice' && c.args![key as keyof typeof c.args] !== undefined)) continue;
  const key = `${c.hero}:${c.card}:${c.ability}`, entry = found.get(key) ?? { hero: c.hero, card: c.card, ability: c.ability, name: source.name, max: 0, colors: effect.filter.colors, commands: [] };
  entry.commands.push(c); entry.max = Math.max(entry.max, c.args.dice.length); found.set(key, entry);
 }
 return [...found.values()];
}
/** The command that rerolls exactly the selected dice, if the talent may take them. */
export const trayChoice = (reroll: TrayReroll, selected: readonly number[]) => selected.length ? reroll.commands.find(c => same(c.args?.dice, selected)) : undefined;
/** "up to 2 blue dice", "1 green die", "up to 3 dice". */
export const trayLimit = (reroll: TrayReroll) => `${reroll.max > 1 ? `up to ${reroll.max}` : '1'}${reroll.colors ? ` ${reroll.colors.join(' or ')}` : ''} ${reroll.max > 1 ? 'dice' : 'die'}`;
