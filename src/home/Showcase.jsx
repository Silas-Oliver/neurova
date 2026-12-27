import { useEffect, useRef, useState } from 'react';
import { useReducedMotion, useWatched } from './neurova.js';

// The tests, in the order the test menu runs them.
const SLIDES = [
  {
    pill: 'Calibration',
    title: ['Your Baseline,', 'Not A Fixed Number'],
    sub: 'Skin varies between people and across a day. Every reading is judged against your own.'
  },
  {
    pill: 'Contact check',
    title: ['Every Test Starts', 'With Contact Quality'],
    sub: 'Loose contact and a stalled nerve look identical. One of them is fixable in seconds.'
  },
  {
    pill: 'EMG',
    title: ['Watch The Muscle', 'Before The Hand Moves'],
    sub: 'Electrical activity reaches the skin whether or not the finger follows.'
  },
  {
    pill: 'Flex',
    title: ['How Far It Actually', 'Moved, In Degrees'],
    sub: 'Bend angle across the finger, measured against your own open and closed hand.'
  },
  {
    pill: 'Sessions',
    title: ['One Reading Means Little.', 'Twenty Mean A Trend.'],
    sub: 'Every run logged and plotted, so change over weeks is visible rather than remembered.'
  }
];
const HOLD_MS = 10000;

/**
 * One claim at a time, on a timer. Clicking anywhere moves it on; the dots pick one, and are
 * what the keyboard uses. Every slide is always laid out in the same grid cell, so the band is
 * as tall as the tallest one and never changes height as it turns.
 */
export default function Showcase() {
  const band = useRef(null);
  const [shown, setShown] = useState(0);
  const [pointedAt, setPointedAt] = useState(false);
  const [focused, setFocused] = useState(false);
  const watched = useWatched(band);
  const reduced = useReducedMotion();
  const held = pointedAt || focused;
  const turning = watched && !held && !reduced;
  const advance = () => setShown(i => (i + 1) % SLIDES.length);

  // Leaving for another page takes the band away without a word from the mouse or the keyboard.
  useEffect(() => {
    if (!watched) return;
    if (!band.current.matches(':hover')) setPointedAt(false);
    if (!band.current.querySelector(':focus-visible')) setFocused(false);
  }, [watched]);

  // Starts over whenever the slide changes, and holds still while someone is reading it.
  useEffect(() => {
    if (!turning) return undefined;
    const timer = setTimeout(advance, HOLD_MS);
    return () => clearTimeout(timer);
  }, [shown, turning]);

  return (
    <section
      className="ec-show"
      aria-label="Tests"
      ref={band}
      onClick={advance}
      // A finger never leaves the way a mouse does, and leaves the dot it tapped focused, so
      // neither of those holds the band.
      onPointerEnter={e => setPointedAt(e.pointerType !== 'touch')}
      onPointerLeave={() => setPointedAt(false)}
      onFocus={e => setFocused(e.target.matches(':focus-visible'))}
      onBlur={() => setFocused(false)}
    >
      <div className="ec-show-slides" aria-live={held ? 'polite' : 'off'}>
        {SLIDES.map(({ pill, title, sub }, i) => (
          <div key={pill} className={i === shown ? 'ec-show-slide is-shown' : 'ec-show-slide'}>
            <span className="pill pill-on-dark">{pill}</span>
            <div className="ec-show-body">
              <h2>
                {title[0]}
                <br />
                {title[1]}
              </h2>
              <p>{sub}</p>
            </div>
          </div>
        ))}
      </div>
      <div className="ec-show-dots" onClick={e => e.stopPropagation()}>
        {SLIDES.map(({ pill }, i) => (
          <button
            key={pill}
            type="button"
            className={i === shown ? 'ec-dot active' : 'ec-dot'}
            aria-label={pill}
            aria-current={i === shown ? 'true' : undefined}
            onClick={() => setShown(i)}
          />
        ))}
      </div>
    </section>
  );
}
