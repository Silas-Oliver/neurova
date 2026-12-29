import { useEffect, useMemo, useRef, useState } from 'react';
import { FIGURES, valueOf } from '../data.js';
import { dayAndTime, percent, shortDay } from '../format.js';

// Both scores on one sheet, the way paper charts plot two signs together: muscle is a filled
// dot on a solid line, movement an open dot on a dashed one. They can be told apart without
// color, and after printing.
const DAY = 864e5;
const TOP = 14, BOTTOM = 30, LEFT = 40, RIGHT = 104, HEIGHT = 300;
const STEPS = [1, 2, 3, 7, 14, 28, 56, 91, 182, 364, 728];

export default function Flowsheet({ tests, label }) {
  const frame = useRef(null);
  const [width, setWidth] = useState(720);
  const [at, setAt] = useState(null);
  useEffect(() => {
    const watch = new ResizeObserver(([entry]) => { if (entry.contentRect.width) setWidth(Math.round(entry.contentRect.width)); });
    watch.observe(frame.current);
    return () => watch.disconnect();
  }, []);
  useEffect(() => { setAt(null); }, [tests]);

  const plot = useMemo(() => {
    const from = tests[0].atMs, to = tests.at(-1).atMs, span = to - from;
    const right = width - RIGHT, floor = HEIGHT - BOTTOM;
    const highest = Math.max(100, ...tests.flatMap(t => FIGURES.map(f => valueOf(t, f.key) ?? 0)));
    const top = Math.ceil(highest / 25) * 25;
    const x = ms => (span ? LEFT + 8 + (ms - from) / span * (right - LEFT - 8) : (LEFT + right) / 2);
    const y = v => floor - v / top * (floor - TOP);
    const days = Math.max(1, Math.ceil(span / DAY)), room = Math.max(2, Math.floor((right - LEFT) / 72));
    const step = STEPS.find(s => days / s <= room) || STEPS.at(-1);
    const dates = [];
    for (let ms = from; ms <= to; ms += step * DAY) dates.push(ms);
    const lines = FIGURES.map(({ key, name }) => {
      const points = tests.filter(t => valueOf(t, key) !== null).map(t => ({ x: x(t.atMs), y: y(valueOf(t, key)), v: valueOf(t, key) }));
      return { key, name, points, path: points.map((p, i) => (i ? 'L' : 'M') + p.x.toFixed(1) + ' ' + p.y.toFixed(1)).join('') };
    }).filter(l => l.points.length);
    // Dots closer than this run together and hide the lines, so only the last one is drawn.
    const crowded = tests.length > 1 && (right - LEFT) / (tests.length - 1) < 16;
    // The two names at the line ends, kept from covering each other.
    lines.forEach(l => { l.nameY = l.points.at(-1).y; });
    if (lines.length === 2) {
      const [high, low] = lines[0].nameY <= lines[1].nameY ? lines : [lines[1], lines[0]];
      const short = 32 - (low.nameY - high.nameY);
      if (short > 0) { high.nameY -= short / 2; low.nameY += short / 2; }
      const over = low.nameY + 16 - floor;
      if (over > 0) { low.nameY -= over; high.nameY -= over; }
    }
    return { x, y, top, floor, right, dates, lines, crowded };
  }, [tests, width]);

  const { x, y, top, floor, right, dates, lines, crowded } = plot;
  const shown = at === null || !tests[at] ? tests.length - 1 : at;
  const pick = e => {
    const box = frame.current.getBoundingClientRect(), px = (e.clientX - box.left) * width / box.width;
    let near = 0;
    tests.forEach((t, i) => { if (Math.abs(x(t.atMs) - px) < Math.abs(x(tests[near].atMs) - px)) near = i; });
    setAt(near);
  };
  return (
    <figure className="flowsheet">
      <figcaption>
        <span>{at === null ? 'Latest test' : 'Test'}, {dayAndTime(tests[shown].atMs)}</span>
        {FIGURES.map(f => <span key={f.key} className="reading">{f.name} <b>{percent(valueOf(tests[shown], f.key))}</b></span>)}
      </figcaption>
      <div ref={frame} className="plot" onPointerMove={pick} onPointerDown={pick} onPointerLeave={() => setAt(null)}>
        <svg viewBox={`0 0 ${width} ${HEIGHT}`} role="img" aria-label={label}>
          <g className="grid">
            {Array.from({ length: top / 5 + 1 }, (_, i) => i * 5).map(v => (
              <line key={v} className={v % 25 ? '' : 'is-main'} x1={LEFT} x2={right} y1={y(v)} y2={y(v)} />
            ))}
            {dates.map(ms => <line key={ms} x1={x(ms)} x2={x(ms)} y1={TOP} y2={floor} />)}
          </g>
          <g className="scale">
            {Array.from({ length: top / 25 + 1 }, (_, i) => i * 25).map(v => <text key={v} x={LEFT - 8} y={y(v) + 4} textAnchor="end">{v}%</text>)}
            {dates.map((ms, i) => <text key={ms} x={x(ms)} y={floor + 20} textAnchor={i || dates.length === 1 ? 'middle' : 'start'} dx={i || dates.length === 1 ? 0 : -8}>{shortDay(ms)}</text>)}
          </g>
          {lines.map(l => (
            <g key={l.key} className={'line is-' + l.key}>
              <path d={l.path} />
              {l.points.map((p, i) => (!crowded || i === l.points.length - 1) && <circle key={i} cx={p.x} cy={p.y} r="4" />)}
              <text x={l.points.at(-1).x + 12} y={l.nameY - 1}>{l.name}</text>
              <text className="value" x={l.points.at(-1).x + 12} y={l.nameY + 14}>{percent(l.points.at(-1).v)}</text>
            </g>
          ))}
          {at !== null && <g className="cursor">
            <line x1={x(tests[shown].atMs)} x2={x(tests[shown].atMs)} y1={TOP} y2={floor} />
            {FIGURES.map(f => valueOf(tests[shown], f.key) !== null && <circle key={f.key} className={'is-' + f.key} cx={x(tests[shown].atMs)} cy={y(valueOf(tests[shown], f.key))} r="5" />)}
          </g>}
        </svg>
      </div>
    </figure>
  );
}
