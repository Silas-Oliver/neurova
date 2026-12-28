import { useLayoutEffect, useEffect, useRef, useState } from 'react';
import PageLink from './PageLink.jsx';

const TESTS = [
  { to: 'test-menu', name: 'Calibration', note: 'Captures your own best-contact baseline.' },
  { to: 'test-menu', name: 'Contact check', note: 'Verifies electrode-to-skin contact before anything else.' },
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
 *
 * The band is a second copy of the whole list, in light text on green, lying over the first and
 * cut down to the row it is on. Moving the cut is the whole animation: the words change colour
 * exactly where the edge of the band passes, and the lines between the rows are never on top
 * of the green. The copy's words are drawn by CSS, so they are not in the page twice.
 */
export default function TestList() {
  const list = useRef(null);
  const band = useRef(null);
  const [lit, setLit] = useState(-1);
  const litRef = useRef(-1);
  const rowAt = i => list.current.querySelectorAll('a.ec-row')[i];

  // Rows are half pixels tall, which offsetTop would round.
  const span = i => {
    const row = rowAt(i).getBoundingClientRect();
    return [row.top - list.current.getBoundingClientRect().top, row.height];
  };

  const place = (top, height, jump = false) => {
    const el = band.current;
    const below = list.current.getBoundingClientRect().height - top - height;
    if (jump) el.style.transition = 'none';
    el.style.clipPath = `inset(${top}px 0px ${below}px 0px round 14px)`;
    if (jump) {
      void el.offsetHeight;
      el.style.transition = '';
    }
  };

  const light = (i, y) => {
    if (i === litRef.current) return;
    const [top, height] = span(i);
    if (litRef.current < 0) place(top + (isLowerHalf(rowAt(i), y) ? height : 0), 0, true);
    litRef.current = i;
    setLit(i);
    place(top, height);
  };

  const unlight = y => {
    if (litRef.current < 0) return;
    const [top, height] = span(litRef.current);
    place(top + (isLowerHalf(rowAt(litRef.current), y) ? height : 0), 0);
    litRef.current = -1;
    setLit(-1);
  };

  // The cut is measured from both ends of the list, so it is measured again when the list
  // changes size, lit or not.
  useIsoLayoutEffect(() => {
    const sizes = new ResizeObserver(() => {
      const [top, height] = span(Math.max(litRef.current, 0));
      place(top, litRef.current < 0 ? 0 : height, true);
    });
    sizes.observe(list.current);
    return () => sizes.disconnect();
  }, []);

  const look = i => (i === lit ? 'ec-row is-lit' : 'ec-row');

  return (
    <div className="ec-list fx-list" ref={list} onPointerLeave={e => unlight(e.clientY)}>
      <div className="fx-band" aria-hidden="true" ref={band}>
        {TESTS.map(({ name, note }, i) => (
          <div key={name} className={look(i)}>
            <b data-text={name} />
            <span data-text={note} />
            <i data-text="→" />
          </div>
        ))}
      </div>
      {TESTS.map(({ to, name, note }, i) => (
        <PageLink
          key={name}
          to={to}
          className={look(i)}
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
