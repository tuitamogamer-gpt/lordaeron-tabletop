import { Maximize, Minimize } from 'lucide-react';
import { useEffect, useState } from 'react';

export default function FullscreenButton() {
 const [active, setActive] = useState(() => typeof document !== 'undefined' && !!document.fullscreenElement);
 const [error, setError] = useState(false);
 useEffect(() => {
  const update = () => setActive(!!document.fullscreenElement);
  document.addEventListener('fullscreenchange', update);
  return () => document.removeEventListener('fullscreenchange', update);
 }, []);
 if (typeof document === 'undefined' || !document.fullscreenEnabled) return null;
 async function toggle() {
  try {
   if (document.fullscreenElement) await document.exitFullscreen();
   else await document.documentElement.requestFullscreen();
   setError(false);
  } catch { setError(true); }
 }
 const label = active ? 'Exit full screen' : 'Enter full screen';
 return <button type="button" className="realm-icon fullscreen-button" onClick={toggle} aria-label={label} title={label}>
  {active ? <Minimize size={17}/> : <Maximize size={17}/>}
  {error && <span role="status">Full screen unavailable</span>}
 </button>;
}
