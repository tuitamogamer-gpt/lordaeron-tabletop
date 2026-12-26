import { useLayoutEffect, useMemo, useRef, useState, type RefObject } from 'react';
import { BASE_PACK as pack } from '../data/base';
import { BOARD_VIEW, walkingLine, type Board, type MapPoint } from '../data/board-geometry';
import { card } from '../rules/common';
import { canLeaveBlue } from '../rules/movement';
import type { GameView } from '../rules/view';
import { lie, sizeAt } from './lying-board';
import { servicesOf } from './map-services';
import { heroSpecs, labelBox, layoutTokens, takenByServices } from './token-layout';
import { WALK_STEP_MS } from './table-time';

/** Only a committed Travel command supplies this route. Step zero is the pickup, before the first crossing. */
export type Journey = { hero: string; steps: string[]; at: number; power?: string };

export function flightPath(a: MapPoint, b: MapPoint, lying: boolean) {
 const project = (v: MapPoint) => lying ? lie(v) : v;
 const apex: MapPoint = [(a[0] + b[0]) / 2, Math.max(BOARD_VIEW.y + 24, Math.min(a[1], b[1]) - 100)];
 return `M${project(a)} Q${project(apex)} ${project(b)}`;
}

/** The route and the moving counter use one path, including narrow passes, flights and the projected tabletop. */
export function journeyLegs(heroes: GameView['heroes'], hero: string, steps: string[], geo: Board, lying: boolean) {
 const project = (v: MapPoint) => lying ? lie(v) : v;
 const stops = steps.map(location => {
  // Heroes are laid out first. Only the others at this stop affect the travelling counter's seat.
  const here = heroes.filter(h => h.id === hero || h.location === location);
  const region = pack.regions.find(r => r.id === location)!, shape = geo.byId[location];
  const positions = layoutTokens(shape, heroSpecs(here), labelBox(region.name), takenByServices(shape, region.name, servicesOf(region)));
  const [x, y] = positions[`h:${hero}`];
  const point: MapPoint = [x, Math.max(BOARD_VIEW.y + 40, y)];
  return { location, point, screen: project(point), scale: lying ? sizeAt(point[1]) : 1 };
 });
 return stops.slice(1).map((end, i) => {
  const start = stops[i], flight = !geo.neighbors[start.location].includes(end.location);
  const path = flight ? flightPath(start.point, end.point, lying)
   : 'M' + walkingLine(start.location, end.location, geo, start.point, end.point).map(project).join(' L');
  return { start, end, path, flight };
 });
}

/** A redraw (hover, camera, another hero moving, restore) never replays a journey. */
export function MapJourney({ journey, game, geo, lying, token }: {
 journey: Journey; game: GameView; geo: Board; lying: boolean; token: RefObject<SVGGElement | null>;
}) {
 const { hero, steps, at } = journey;
 const teleport = !!journey.power && card(pack, journey.power).actionPower === 'teleport';
 const legs = useMemo(() => journeyLegs(game.heroes, hero, steps, geo, lying), [game.heroes, hero, steps, geo, lying]);
 // Switching views during a move remounts the layer. Hold that step still until the next crossing.
 const [mountedAt] = useState(at);
 const previous = useRef(journey);
 const leg = legs[at - 1], path = leg?.path, start = leg?.start.scale, end = leg?.end.scale;
 const flight = leg?.flight, direction = leg && Math.sign(leg.end.screen[0] - leg.start.screen[0]);
 const final = legs.at(-1)!.end;
 const blocked = game.enemies.some(e => e.region === final.location && e.color === 'blue')
  && !canLeaveBlue(pack, game.heroes.find(h => h.id === hero)!);
 useLayoutEffect(() => {
  const before = previous.current;
  previous.current = journey;
  const node = token.current;
  if (!path || !node?.animate || before.steps !== steps || before.at + 1 !== at) return;
  const pace = getComputedStyle(node).getPropertyValue('--walk-step');
  const duration = pace ? parseFloat(pace) : WALK_STEP_MS * .85;
  if (!(duration > 0)) return;
  // Keep the portrait upright. Its own transform is already the correct resting position if cancelled or unsupported.
  if (typeof CSS !== 'undefined' && !CSS.supports('offset-path', 'path("M0,0 L1,1")')) return;
  const along = { offsetPath: `path("${path}")`, offsetRotate: '0deg', offsetAnchor: '0px 0px' };
  // Teleport spends energy per adjacent region. Disappear and reform at each stop without walking the intervening ground.
  const lift = { ...along, offsetDistance: '0%', transform: `scale(${start})` };
  const land = { ...along, offsetDistance: '100%', transform: `scale(${end})` };
  const movement = node.animate(teleport ? [
   { ...lift, opacity: 1 }, { ...lift, offset: .33, opacity: 0, transform: 'scale(.5)' },
   { ...land, offset: .65, opacity: 0, transform: 'scale(.5)' }, { ...land, opacity: 1 },
  ] : [lift, land],
  { duration, easing: teleport ? 'ease-in-out' : 'cubic-bezier(.3,.05,.2,1)' });
  if (teleport) return () => movement.cancel();

  // Follow the ink at board height. Lift only the piece, then set its edge down before the next pickup.
  const piece = node.querySelector('.portrait-token-piece')?.animate?.([
   { transform: 'none', easing: 'ease-out' },
   { offset: .32, transform: `translateY(${flight ? -25 : -13}px) rotate(${direction * 3}deg) scale(${flight ? 1.24 : 1.13})`, easing: 'ease-in' },
   { offset: .81, transform: 'translateY(1px) scale(.97)', easing: 'ease-out' },
   { transform: 'none' },
  ], duration);
  const shadow = node.querySelector('.portrait-token-ground')?.animate?.([
   { opacity: lying ? .5 : 0, transform: 'none' },
   { offset: .32, opacity: flight ? .19 : .32, transform: 'translateY(4px) scale(1.12)' },
   { offset: .81, opacity: .64, transform: 'none' },
   { opacity: lying ? .5 : 0, transform: 'none' },
  ], duration);
  return () => { movement.cancel(); piece?.cancel(); shadow?.cancel(); };
 }, [steps, at, path, start, end, token, teleport, flight, direction, lying]);

 return <g className="map-journey" pointerEvents="none" aria-hidden="true" data-traveller={hero}>
  <polygon className={blocked ? 'journey-goal blocked' : 'journey-goal'} points={geo.byId[final.location].points.map(v => lying ? lie(v) : v).join(' ')} />
  {legs.map(({ start, end, path, flight }, i) => <g key={i} className={teleport ? 'by-teleport' : flight ? 'by-flight' : 'on-foot'}
    data-leg={i < at - 1 || i < mountedAt ? 'past' : i === at - 1 ? 'current' : 'next'} data-from={start.location} data-to={end.location}>
   <path className="journey-bed" d={path} />
   <path className="journey-guide" d={path} />
   {i < at && <path className="journey-ink" d={path} pathLength="1" />}
   <circle cx={start.screen[0]} cy={start.screen[1]} r={i ? 6 : 8} className="journey-stop" />
   {teleport && at > mountedAt && i === at - 1 && <circle className="journey-vanish" cx={start.screen[0]} cy={start.screen[1]} r={30 * start.scale} />}
   {at > mountedAt && i === at - 1 && <circle className="journey-land" cx={end.screen[0]} cy={end.screen[1]} r={30 * end.scale} />}
  </g>)}
 </g>;
}
