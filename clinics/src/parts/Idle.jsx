import { useEffect, useRef, useState } from 'react';
import { fire } from '../firebase.js';

// A clinic's computer is often left open in a room other people walk through, so nobody
// stays signed in on one that is not being used.
const WARN_MS = 13 * 60e3, OUT_MS = 15 * 60e3;

export default function Idle({ drafts }) {
  const [asking, setAsking] = useState(false);
  const last = useRef(Date.now()), box = useRef(null);
  useEffect(() => {
    const here = () => { if (!box.current?.open) last.current = Date.now(); };
    const signs = ['pointerdown', 'pointermove', 'keydown', 'wheel', 'touchstart'];
    signs.forEach(s => addEventListener(s, here, { passive: true }));
    // Checked by the clock and not by one long timer, which stops while the computer sleeps.
    const tick = setInterval(() => {
      const idle = Date.now() - last.current;
      if (idle >= OUT_MS) { drafts.clear(); fire.auth.signOut(); }
      else setAsking(idle >= WARN_MS);
    }, 5000);
    return () => { signs.forEach(s => removeEventListener(s, here)); clearInterval(tick); };
  }, []);
  useEffect(() => { if (asking) box.current.showModal(); else if (box.current.open) box.current.close(); }, [asking]);
  const stay = () => { last.current = Date.now(); setAsking(false); };
  return (
    <dialog ref={box} aria-labelledby="idleTitle" onCancel={stay}>
      <h2 id="idleTitle">Still there?</h2>
      <p>You will be signed out in two minutes.{drafts.size > 0 && ' The note you were writing has not been saved.'}</p>
      <button type="button" className="button" onClick={stay}>Stay signed in</button>
    </dialog>
  );
}
