import { BASE_PACK as p } from '../data/base';

/**
 * Tokens for what an Event card puts on the board (24. 11. 2026.). The request: "tidy up the Events so that the bosses are
 * seen better, make tokens for them". Every boss of an Event card stood on the map as the same small grey token, with no name;
 * the plague was a green diamond with a glyph, and a bounty was not on the map at all.
 *
 * The boss cards are text only, so a boss's token shows the creature its card says it is, inside a boss's ring with a crown,
 * with its name under it. The painting is used, not the round portrait cut from the monster sheet: the ordinary creatures on the
 * board carry that portrait, and a boss has to be told from them at a glance.
 *   Scourge Cauldrons                "the Cauldron Lord Soulwrath"
 *   The Abomination of Darrowshire   "Dungin, an Abomination of Flesh"
 *   Light of Ages                    "a giant Borelgore"
 *   Zaeldarr the Outcast             "the undead fiend"
 *   The Old Snake                    "the vile snake Spilskin"
 *   A Spectral Revenge               "the Spectral Hosts"
 *   Daecris of the Many              "the great spider-mistress Daecris"
 */
const BOSSES: Record<string, { art: string; name: string }> = {
 cauldrons: { art: 'doomguard', name: 'Soulwrath' }, dungin: { art: 'ogre', name: 'Dungin' }, boregore: { art: 'drake', name: 'Borelgore' },
 zaeldarr: { art: 'ghoul', name: 'Zaeldarr' }, spilskin: { art: 'naga', name: 'Spilskin' }, spectral: { art: 'wraith', name: 'Spectral Hosts' }, daecris: { art: 'spider', name: 'Daecris' },
};
/** The portrait and the short name on a world boss's token; the plain boss token for one this table does not know. */
export function bossToken(event: string): { src: string; name: string; figure: boolean } {
 const e = p.events.find(v => v.id === event), known = e?.boss ? BOSSES[e.boss.combat] : undefined;
 return known ? { src: `/assets/tokens/${known.art}.webp`, name: known.name, figure: true } : { src: '/assets/tokens/boss-encounter.webp', name: e?.name ?? 'Boss', figure: false };
}
/** The characters a Bounty marks, one of each faction, while it is out. */
export function bountyMarks(world: { id: string; tokens: string[] }[] | undefined): string[] {
 return (world ?? []).filter(w => p.events.find(e => e.id === w.id)?.script === 'bounty').flatMap(w => w.tokens);
}
