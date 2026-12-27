import { useEffect, useRef, useState } from 'react';
import { useReducedMotion } from './neurova.js';

const stillBelow = el => el.getBoundingClientRect().top >= window.innerHeight;

/** A large figure that counts up the first time it is seen. */
export default function Stat({ value, unit }) {
  const ref = useRef(null);
  const [CountUp, setCountUp] = useState(null);
  const reduced = useReducedMotion();

  // The page is built with the real number in it. The counter brings an animation library
  // with it, so it is fetched only once the figure is a screen below, and it takes over only
  // if the figure is still below, so nobody sees a number they are reading drop to zero.
  useEffect(() => {
    if (value < 10 || reduced || CountUp) return undefined;
    let current = true;
    const observer = new IntersectionObserver(
      entries => {
        if (!entries.at(-1).isIntersecting) return;
        observer.disconnect();
        if (!stillBelow(ref.current)) return;
        import('../reactbits/CountUp.jsx').then(
          m => current && stillBelow(ref.current) && setCountUp(() => m.default),
          () => {}
        );
      },
      { rootMargin: '0px 0px 100% 0px' }
    );
    observer.observe(ref.current);
    return () => {
      current = false;
      observer.disconnect();
    };
  }, [value, reduced, CountUp]);

  return (
    <div className="ec-stat" ref={ref}>
      {CountUp && !reduced ? (
        // The final number, unseen, holds the width so the unit stays put during the count.
        <span className="ec-stat-count">
          <span aria-hidden="true">{value}</span>
          <CountUp to={value} duration={1} easing="expo" style={{ fontVariantNumeric: 'normal' }} />
        </span>
      ) : (
        value
      )}
      <span className="ec-stat-unit">{unit}</span>
    </div>
  );
}
