import { useLayoutEffect, useEffect, useRef, useState } from 'react';
import PageLink from './PageLink.jsx';

const TESTS = [
  { to: 'test-menu', name: 'Contact check', note: 'Verifies electrode-to-skin contact before anything else.' },
  { to: 'test-menu', name: 'Calibration', note: 'Captures your own best-contact baseline.' },
  { to: 'test-menu', name: 'EMG', note: 'Reads the muscle firing as it works.' },
  { to: 'test-menu', name: 'Flex', note: 'Bend angle across the finger, live.' },
  { to: 'data', name: 'Sessions', note: 'Every run logged and plotted over time.' }
];

const useIsoLayoutEffect = typeof window === 'undefined' ? useEffect : useLayoutEffect;

// Which edge of the row the pointer crossed, so the band opens and closes from that side.
const isLowerHalf = (row, y) => {
  if (y === undefined) return false;
  const box = row.getBoundingClientRect();
  return y > box.top + box.height / 2;
};

/**
 * The tests, with one band that slides to the row being pointed at. The idea is React Bits'
 * FlowingMenu; that component has no room for a description beside each name, so this one
 * is our own.
 */
export default function TestList() {
  const list = useRef(null);
  const band = useRef(null);
  const [lit, setLit] = useState(-1);
  const litRef = useRef(-1);
  const rowAt = i => list.current.querySelectorAll('.ec-row')[i];

  const place = (top, height, jump = false) => {
    const el = band.current;
    if (jump) el.style.transition = 'none';
    el.style.transform = `translateY(${top}px)`;
    el.style.height = `${height}px`;
    if (jump) {
      void el.offsetHeight;
      el.style.transition = '';
    }
  };

  const light = (i, y) => {
    if (i === litRef.current) return;
    const row = rowAt(i);
    if (litRef.current < 0) place(row.offsetTop + (isLowerHalf(row, y) ? row.offsetHeight : 0), 0, true);
    litRef.current = i;
    setLit(i);
    place(row.offsetTop, row.offsetHeight);
  };

  const unlight = y => {
    if (litRef.current < 0) return;
    const row = rowAt(litRef.current);
    place(row.offsetTop + (isLowerHalf(row, y) ? row.offsetHeight : 0), 0);
    litRef.current = -1;
    setLit(-1);
  };

  useIsoLayoutEffect(() => {
    const onResize = () => {
      if (litRef.current < 0) return;
      const row = rowAt(litRef.current);
      place(row.offsetTop, row.offsetHeight, true);
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  return (
    <div className="ec-list fx-list" ref={list} onPointerLeave={e => unlight(e.clientY)}>
      <span className="fx-band" aria-hidden="true" ref={band} />
      {TESTS.map(({ to, name, note }, i) => (
        <PageLink
          key={name}
          to={to}
          className={i === lit ? 'ec-row is-lit' : 'ec-row'}
          onPointerEnter={e => e.pointerType !== 'touch' && light(i, e.clientY)}
          onFocus={e => e.currentTarget.matches(':focus-visible') && light(i)}
          onBlur={() => unlight()}
        >
          <b>{name}</b>
          <span>{note}</span>
          <i>→</i>
        </PageLink>
      ))}
    </div>
  );
}
