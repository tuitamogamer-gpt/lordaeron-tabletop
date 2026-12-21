import { BOARD_REGIONS } from '../data/board-2005';

// Both board layouts use the same region ids. Keep the preview and unknown
// locations on the original mountain pass.
const images = new Map(BOARD_REGIONS.map(({ id, zone }) => [
 id, `/assets/chronicle/regions/${zone.toLowerCase().replaceAll(' ', '-')}.webp`,
]));
export const landscapeFor = (region: string) => images.get(region) ?? '/assets/chronicle/pass.webp';
