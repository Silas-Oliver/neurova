import { useEffect, useRef, useState } from 'react';
import { prefersReducedMotion, useReducedMotion } from './neurova.js';

const outOfSight = el => {
  const box = el.getBoundingClientRect();
  return box.width === 0 || box.top >= window.innerHeight || box.bottom <= 0;
};

/** A large figure that counts up the first time it is seen. */
export default function Stat({ value, unit }) {
  const ref = useRef(null);
  const [CountUp, setCountUp] = useState(null);
  const reduced = useReducedMotion();

  // The page is built with the real number in it. The counter brings an animation library
  // with it, so it is fetched afterwards, and it takes over only while the figure is out of
  // sight, so nobody sees a number they are reading drop back to zero.
  useEffect(() => {
    if (value < 10 || prefersReducedMotion()) return undefined;
    let current = true;
    import('../reactbits/CountUp.jsx').then(
      m => current && outOfSight(ref.current) && setCountUp(() => m.default),
      () => {}
    );
    return () => {
      current = false;
    };
  }, [value, reduced]);

  return (
    <div className="ec-stat" ref={ref}>
      {CountUp && !reduced ? (
        <CountUp to={value} duration={1} easing="expo" className="ec-stat-count" style={{ fontVariantNumeric: 'normal' }} />
      ) : (
        value
      )}
      <span>{unit}</span>
    </div>
  );
}
