import { useEffect, useRef, useState } from 'react';
import { useReducedMotion } from './neurova.js';

// The tests, in the order the test menu runs them.
const SLIDES = [
  {
    pill: 'Contact check',
    title: ['Every Test Starts', 'With Contact Quality'],
    sub: 'Loose contact and a stalled nerve look identical. One of them is fixable in seconds.'
  },
  {
    pill: 'Calibration',
    title: ['Your Baseline,', 'Not A Fixed Number'],
    sub: 'Skin varies between people and across a day. Every reading is judged against your own.'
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
    title: ['One Reading Means', 'Little. Twenty Mean A Trend.'],
    sub: 'Every run logged and plotted, so change over weeks is visible rather than remembered.'
  }
];
const HOLD_MS = 10000;
const FADE_MS = 220;

/** One claim at a time, on a timer. Clicking anywhere moves it on; the dots are a shortcut. */
export default function Showcase() {
  const [shown, setShown] = useState(0);
  const [next, setNext] = useState(null);
  const [paused, setPaused] = useState(false);
  const reduced = useReducedMotion();
  const fade = useRef(0);

  const go = i => {
    if (i === (next ?? shown)) return;
    clearTimeout(fade.current);
    if (reduced) {
      setShown(i);
      return;
    }
    // Fade out, swap, fade back, so the text never changes under the reader's eye.
    setNext(i);
    fade.current = setTimeout(() => {
      setShown(i);
      setNext(null);
    }, FADE_MS);
  };
  const advance = () => go(((next ?? shown) + 1) % SLIDES.length);

  useEffect(() => () => clearTimeout(fade.current), []);
  // Restarts whenever the slide changes, and holds still while someone is reading it.
  useEffect(() => {
    if (reduced || paused || next !== null) return undefined;
    const timer = setTimeout(advance, HOLD_MS);
    return () => clearTimeout(timer);
  }, [shown, next, paused, reduced]);

  const { pill, title, sub } = SLIDES[shown];
  return (
    <section
      className="ec-show"
      role="button"
      tabIndex={0}
      onClick={advance}
      onKeyDown={e => {
        if (e.target !== e.currentTarget || (e.key !== 'Enter' && e.key !== ' ')) return;
        e.preventDefault();
        advance();
      }}
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
    >
      <span className="pill pill-on-dark">{pill}</span>
      <div className={next === null ? 'ec-show-body' : 'ec-show-body fading'}>
        <h2>
          {title[0]}
          <br />
          {title[1]}
        </h2>
        <p>{sub}</p>
      </div>
      <div className="ec-show-dots" onClick={e => e.stopPropagation()}>
        {SLIDES.map((slide, i) => (
          <button
            key={slide.pill}
            type="button"
            className={i === shown ? 'ec-dot active' : 'ec-dot'}
            aria-label={slide.pill}
            onClick={() => go(i)}
          />
        ))}
      </div>
    </section>
  );
}
