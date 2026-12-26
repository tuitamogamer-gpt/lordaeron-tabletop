import { useEffect, useRef, useState } from 'react';
import { Pause, Play } from 'lucide-react';
import { useReducedMotion } from './useReducedMotion';
import { FLAT_RELIEF, loadRaised, LYING_RELIEF } from './lying-board';

const preference = 'lordaeron-title-motion';
const scene = '/assets/chronicle/approach';

function conserveData() {
 const connection = (navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } }).connection;
 return connection?.saveData || ['slow-2g', '2g', '3g'].includes(connection?.effectiveType ?? '');
}

/** Don't start a media transfer behind setup, in the background or on metered connections. */
export default function KingdomScene({ covered }: { covered: boolean }) {
 const reduced = useReducedMotion();
 const [hidden, setHidden] = useState(() => typeof document === 'undefined' || document.hidden);
 const [choice, setChoice] = useState<boolean | null>(() => {
  try { return localStorage.getItem(preference) === 'off' ? false : null; } catch { return null; }
 });
 const [failed, setFailed] = useState(() => typeof document === 'undefined' || !document.createElement('video').canPlayType('video/mp4'));
 const [ready, setReady] = useState(false);
 const video = useRef<HTMLVideoElement>(null);
 const motion = !failed && (choice ?? (!reduced && !conserveData()));
 useEffect(() => { if (reduced) setChoice(value => value === true ? null : value); }, [reduced]);
 const visible = !hidden && !covered;
 // Warm just the chosen terrain after the title has painted. Never delay a start for it.
 useEffect(() => {
  if (!visible || conserveData() || typeof Image === 'undefined') return;
  const terrain = new Image();
  terrain.fetchPriority = 'low';
  terrain.src = loadRaised() ? LYING_RELIEF : FLAT_RELIEF;
  void terrain.decode?.().catch(() => { /* The board loads the same URL on entry. */ });
 }, [visible]);
 // Keep the paused frame on screen as the player opens and closes a dialog.
 const mount = !failed && (ready || (motion && visible));
 useEffect(() => {
  const update = () => setHidden(document.hidden);
  document.addEventListener('visibilitychange', update);
  return () => document.removeEventListener('visibilitychange', update);
 }, []);
 useEffect(() => {
  const film = video.current;
  if (!film) return;
  if (!motion || !visible) { film.pause(); return; }
  let cancelled = false;
  film.play()?.catch(error => {
   if (cancelled) return;
   if (error.name === 'NotAllowedError') setChoice(false);
   else setFailed(true);
  });
  return () => { cancelled = true; };
 }, [motion, visible, mount]);
 function toggle() {
  setChoice(!motion);
  try {
   if (motion) localStorage.setItem(preference, 'off');
   else localStorage.removeItem(preference);
  } catch { /* Session only. */ }
 }
 const label = motion ? 'Pause animated background' : 'Play animated background';
 return <>
  <div className="kingdom-scene" aria-hidden="true">
   <img src={scene + '.webp'} fetchPriority="high" alt="" draggable={false}/>
   {mount && <video ref={video} src={scene + '.mp4'} loop muted playsInline disablePictureInPicture
    className={ready ? 'is-playing' : ''} onPlaying={() => setReady(true)} onError={() => setFailed(true)}/>}
  </div>
  {!failed && <button className="realm-icon scene-toggle" title={label} aria-label={label} onClick={toggle}>
   {motion ? <Pause size={16}/> : <Play size={16}/>}
  </button>}
 </>;
}
