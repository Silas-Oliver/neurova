import { dataView } from './page.js';
import { prefersReducedMotion } from '../motion.js';
import { fmtOhms } from '../format.js';

// ---------------- data page: session history (pure SVG, no external libs) ----------------
//
// Four things can be on screen, and dataView() is the one place that decides which: the
// person's own sessions, a wait for them, a read that failed, or sample data. The sample
// is only for an account that was read and is empty, never a stand-in for history that
// is late or could not be reached.

export function fmtPercent(v){ return (v === null || v === undefined) ? '—' : Math.round(v) + '%'; }
function fmtMultiple(v){ return (v === null || v === undefined) ? '—' : v.toFixed(2) + '×'; }

// Contact quality used to lead this list, plotted as a share of good samples. It was
// the wrong shape for a trend: contact has to read good every session before anything
// else is worth recording, so the honest view of it is pass/fail on the day, not a
// line that can slope. What replaces it is the same measurement judged against the
// baseline it was taken under, which does carry information across sessions.
export const DATA_METRICS = [
  { key: 'muscle', label: 'Muscle', from: 'recovery', fmt: fmtPercent,
    blurb: 'How strongly the muscle fires when you clench, as a share of your healthy hand.',
    value: s => (typeof s.musclePercent === 'number' ? s.musclePercent : null) },
  { key: 'movement', label: 'Movement', from: 'recovery', fmt: fmtPercent,
    blurb: 'How far the finger bends, as a share of the same finger on your healthy hand.',
    value: s => (typeof s.movementPercent === 'number' ? s.movementPercent : null) },
  { key: 'resistance', label: 'Contact resistance', from: 'contact', fmt: fmtOhms,
    blurb: 'Average skin resistance measured during the test. Lower usually means firmer contact.',
    value: s => (typeof s.avgResistanceOhms === 'number' ? s.avgResistanceOhms : null) },
  { key: 'baseline', label: 'Calibrated baseline', from: 'calibration', fmt: fmtOhms,
    blurb: 'The personal baseline captured at each calibration. How much this moves between days is your drift.',
    value: s => (typeof s.baselineOhms === 'number' ? s.baselineOhms : null) },
  { key: 'margin', label: 'Contact vs baseline', from: 'contact', fmt: fmtMultiple,
    blurb: 'Average resistance as a multiple of the baseline that session was judged against. Closer to 1 means the electrodes sat as firmly as they did at calibration.',
    value: s => (typeof s.avgResistanceOhms === 'number'
                 && typeof s.baselineOhms === 'number'
                 && s.baselineOhms > 0)
      ? (s.avgResistanceOhms / s.baselineOhms) : null }
];

export const chart = {
  dataSessions: null,   // the account's sessions, oldest first; null until one read succeeds
  dataOwner: null,   // whose they are
  dataBusy: false,   // a read is in flight
  dataFailed: false,   // the last read did not come back
  dataMetricKey: null,   // the tab that was chosen, if one has been
  points: [],   // { value, label, year, full }

  scale: { min: 0, max: 1, step: 1 },
  printing: false   // drawn for paper: every session, in one sheet's width
};

// Until a tab is chosen it is the first one with something to show.
export function activeMetric(){
  const has = m => dataView() !== 'history' || chart.dataSessions.some(s => s.type === m.from);
  return DATA_METRICS.find(m => m.key === chart.dataMetricKey) || DATA_METRICS.find(has) || DATA_METRICS[0];
}

// padLeft and padRight leave room for half a date under the first and last points. The
// value labels have their own column beside the plot, so they stay put when it scrolls.
const CHART = { padLeft: 30, padRight: 30, padTop: 16, padBottom: 38, pointGap: 68, height: 240 };
const CHART_FONT = 'font-family="IBM Plex Mono" font-size="11" fill="var(--muted)"';
const CHART_CHAR = 6.7;       // width of one character of that font
let chartWidth = 0;
let chartView = 0;            // how much of that width was in view when it was drawn
let chartFromEnd = 0;         // how far it has been scrolled back from the newest session
// The spacing actually used between points. CHART.pointGap is the floor, not the
// value: with a handful of sessions the chart spreads to fill whatever width the card
// has, and only once the points are dense enough to need more than that does it stop
// widening and start scrolling.
let chartGap = CHART.pointGap;

// Whole steps of 1, 2, 2.5 or 5. The axis always spans at least a tenth of the reading,
// so a difference too small to mean anything is not stretched to the height of the card.
export function computeScale(values){
  if(!values.length) return { min: 0, max: 1, step: 1 };
  let min = Math.min(...values), max = Math.max(...values);
  const widen = ((Math.abs(max) * 0.1 || 1) - (max - min)) / 2;
  if(widen > 0){ min -= widen; max += widen; }
  const rough = (max - min) / 4;
  const power = Math.pow(10, Math.floor(Math.log10(rough)));
  const step = power * [1, 2, 2.5, 5, 10].find(m => m * power >= rough * 0.999);
  return { min: Math.max(0, Math.floor(min / step) * step), max: Math.ceil(max / step) * step, step: step };
}

// One unit and one number of decimals for the whole axis.
function axisLabels(){
  const top = Math.max(...chart.points.map(p => p.value));
  const [size, unit] = activeMetric().fmt === fmtMultiple ? [1, '×'] : activeMetric().fmt === fmtPercent ? [1, '%']
    : top >= 1e6 ? [1e6, ' MΩ'] : top >= 1e3 ? [1e3, ' kΩ'] : [1, ' Ω'];
  const step = chart.scale.step / size;
  let places = 0;
  while(places < 3 && Math.abs(step - Number(step.toFixed(places))) > step * 1e-6) places++;
  const out = [];
  const count = Math.round((chart.scale.max - chart.scale.min) / chart.scale.step);
  for(let k = 0; k <= count; k++){
    const v = chart.scale.min + k * chart.scale.step;
    out.push({ y: yFor(v), text: (v / size).toFixed(places) + unit });
  }
  return out;
}

function xFor(i){ return chart.points.length === 1 ? chartWidth / 2 : CHART.padLeft + i * chartGap; }
function yFor(v){
  const t = (v - chart.scale.min) / (chart.scale.max - chart.scale.min);
  return CHART.padTop + (1 - t) * (CHART.height - CHART.padTop - CHART.padBottom);
}

// The chart is always drawn finished. The line drawing itself is a CSS animation that
// uncovers it, so a new metric chosen half way through, or a browser that has stopped
// painting, can never leave part of an old chart on screen.
export function renderChart(animate, keepScroll){
  const svg = document.getElementById('dataChartSvg');
  const axis = document.getElementById('dataChartAxis');
  const scroller = document.getElementById('chartScroll');
  if(!svg || !axis || !scroller) return;
  // Someone reading along the chart by keyboard keeps their place when it is redrawn.
  const reading = document.activeElement === svg ? scrubIndex : null;
  if(!keepScroll) chartFromEnd = 0;
  clearScrub();
  const n = chart.points.length;
  if(n === 0){ svg.innerHTML = ''; axis.innerHTML = ''; return; }

  const ticks = axisLabels();
  const axisWidth = Math.ceil(Math.max(...ticks.map(t => t.text.length)) * CHART_CHAR) + 12;
  axis.setAttribute('width', axisWidth);
  axis.setAttribute('height', CHART.height);
  axis.setAttribute('viewBox', `0 0 ${axisWidth} ${CHART.height}`);
  axis.style.setProperty('--print-width', axisWidth);
  axis.innerHTML = ticks.map(t =>
    `<text x="${axisWidth - 8}" y="${t.y + 4}" text-anchor="end" ${CHART_FONT}>${t.text}</text>`).join('');

  // Fill the card, with CHART.pointGap as the minimum -- so a long history still
  // reaches the point where it scrolls instead of cramming.
  const avail = chart.printing ? 640 : scroller.clientWidth, ends = CHART.padLeft + CHART.padRight;
  const least = chart.printing ? 0 : CHART.pointGap;
  chartGap = n > 1 ? Math.max(least, (avail - ends) / (n - 1)) : 0;
  chartView = avail;
  chartWidth = Math.max(avail, Math.round(ends + (n - 1) * chartGap));
  svg.setAttribute('viewBox', `0 0 ${chartWidth} ${CHART.height}`);
  svg.setAttribute('width', chartWidth);
  svg.setAttribute('height', CHART.height);
  scroller.style.setProperty('--print-width', chartWidth);

  let grid = ticks.map(t =>
    `<line x1="0" y1="${t.y}" x2="${chartWidth}" y2="${t.y}" stroke="#e3e9e6" stroke-width="1"/>`).join('');
  // The year goes under the first session of each, once any session is from another year.
  const years = chart.points.some(p => p.year && p.year !== new Date().getFullYear());
  // On paper the sessions close up, so only as many dates as fit, counted back from the newest.
  const every = chart.printing && chartGap ? Math.ceil(50 / chartGap) : 1;
  chart.points.forEach((p, i) => {
    if((n - 1 - i) % every === 0) grid += `<text class="chart-date" x="${xFor(i)}" y="${CHART.height - 18}" text-anchor="middle" ${CHART_FONT}>${p.label}</text>`;
    if(years && p.year && (i === 0 || chart.points[i - 1].year !== p.year)){
      grid += `<text class="chart-date" x="${xFor(i)}" y="${CHART.height - 4}" text-anchor="middle" ${CHART_FONT}>${p.year}</text>`;
    }
  });

  const at = chart.points.map((p, i) => xFor(i).toFixed(1) + ' ' + yFor(p.value).toFixed(1));
  const dots = at.map(xy => { const [x, y] = xy.split(' '); return `<circle cx="${x}" cy="${y}" r="3.4" fill="var(--primary)"/>`; }).join('');
  const dashed = dataView() === 'sample' ? ' stroke-dasharray="5 6"' : '';
  // Only the stretch in view is uncovered; the rest of a long history is off to the left.
  svg.style.setProperty('--draw', Math.min(avail, chartWidth) + 'px');
  svg.innerHTML = grid +
    `<g class="chart-line${animate ? ' is-drawing' : ''}">` +
    `<path d="M${at.join('L')}" fill="none" stroke="var(--primary)" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"${dashed}/>` +
    dots + '</g>';

  scroller.scrollLeft = chartWidth - avail - chartFromEnd;
  hideCutDates();
  svg.setAttribute('aria-label', activeMetric().label + ' chart');
  svg.setAttribute('aria-valuemax', String(n));
  describePoint(n - 1);
  if(reading !== null) drawScrub(Math.min(reading, n - 1));
}

// A date half way past the edge of a scrolled chart reads as another date ("11" for
// "Dec 11"), so it waits until all of it fits.
function hideCutDates(){
  if(chart.printing) return;
  const scroller = document.getElementById('chartScroll');
  const left = scroller.scrollLeft - 1, right = left + scroller.clientWidth + 2;
  scroller.querySelectorAll('.chart-date').forEach(t => {
    const x = Number(t.getAttribute('x')), half = t.textContent.length * CHART_CHAR / 2;
    const cut = x - half < left || x + half > right;
    if(cut !== (t.style.visibility === 'hidden')) t.style.visibility = cut ? 'hidden' : '';
  });
}

// ---- reading one session off the chart ----
//
// After ActivityRibbon in React Bits. Point anywhere along the chart, or focus it and
// use the arrow keys, and the nearest session is marked with its date and value. This
// replaces a <title> on each 3.4px dot, which a phone could not reach at all.
let scrubIndex = null;
function describePoint(i){
  const svg = document.getElementById('dataChartSvg');
  const p = chart.points[i];
  if(!svg || !p) return;
  svg.setAttribute('aria-valuenow', String(i + 1));
  svg.setAttribute('aria-valuetext', p.full + ', ' + activeMetric().fmt(p.value));
}
function removeScrub(){
  const old = document.getElementById('chartScrub');
  if(old) old.remove();
}
function clearScrub(){
  scrubIndex = null;
  removeScrub();
  describePoint(chart.points.length - 1);
}
function drawScrub(i){
  const svg = document.getElementById('dataChartSvg');
  const scroller = document.getElementById('chartScroll');
  if(!svg || !scroller || !chart.points.length) return;
  i = Math.max(0, Math.min(chart.points.length - 1, i));
  removeScrub();
  if(i !== scrubIndex) describePoint(i);
  scrubIndex = i;
  const p = chart.points[i], x = xFor(i), y = yFor(p.value);
  const viewLeft = scroller.scrollLeft, viewRight = viewLeft + scroller.clientWidth;
  // Scrolled out of view. It is drawn again if the chart comes back to it.
  if(x < viewLeft || x > viewRight) return;
  const value = activeMetric().fmt(p.value);
  const boxW = Math.max(84, 22 + Math.max(value.length * 9.6, p.full.length * CHART_CHAR)), boxH = 46;
  const bx = Math.max(viewLeft + 2, Math.min(viewRight - boxW - 2, x - boxW / 2));
  // Above the point unless there is no room, then below.
  const by = y - boxH - 14 >= 0 ? y - boxH - 14 : y + 14;
  const g = document.createElementNS('http://www.w3.org/2000/svg', 'g');
  g.id = 'chartScrub';
  g.setAttribute('pointer-events', 'none');
  g.innerHTML =
    `<line x1="${x}" y1="${CHART.padTop}" x2="${x}" y2="${CHART.height - CHART.padBottom}" stroke="var(--primary)" stroke-width="1" opacity="0.45"/>` +
    `<circle cx="${x}" cy="${y}" r="6" fill="var(--primary)" stroke="#fff" stroke-width="2.5"/>` +
    `<rect x="${bx}" y="${by}" width="${boxW}" height="${boxH}" rx="10" fill="#0f1f1b"/>` +
    `<text x="${bx + 11}" y="${by + 18}" font-family="IBM Plex Mono" font-size="11" fill="#a9c4ba"></text>` +
    `<text x="${bx + 11}" y="${by + 36}" font-family="Space Grotesk" font-weight="600" font-size="16" fill="#f3faf7"></text>`;
  const t = g.querySelectorAll('text');
  t[0].textContent = p.full;
  t[1].textContent = value;
  svg.appendChild(g);
}

export function startChart(){
  (function(){
    const svg = document.getElementById('dataChartSvg');
    const scroller = document.getElementById('chartScroll');
    if(!svg || !scroller) return;
    svg.setAttribute('tabindex', '0');
    svg.setAttribute('role', 'slider');
    svg.setAttribute('aria-valuemin', '1');
    const at = e => {
      if(!chart.points.length) return;
      const x = e.clientX - svg.getBoundingClientRect().left;
      let i = Math.max(0, Math.min(chart.points.length - 1, Math.round((x - CHART.padLeft) / (chartGap || 1))));
      // At the edge of a scrolled chart the nearest point can be just out of sight.
      if(xFor(i) < scroller.scrollLeft) i++;
      else if(xFor(i) > scroller.scrollLeft + scroller.clientWidth) i--;
      if(i !== scrubIndex || !document.getElementById('chartScrub')) drawScrub(i);
    };
    svg.addEventListener('pointermove', at);
    svg.addEventListener('pointerdown', at);
    // A finger lifting also fires leave. Keep the reading up so it can be read.
    svg.addEventListener('pointerleave', e => { if(e.pointerType !== 'touch') clearScrub(); });
    svg.addEventListener('focus', () => { if(svg.matches(':focus-visible')) readAt(chart.points.length - 1); });
    svg.addEventListener('blur', clearScrub);
    scroller.addEventListener('scroll', () => {
      // A resize also moves it, before the redraw. That is not the person scrolling.
      if(scroller.clientWidth === chartView) chartFromEnd = chartWidth - scroller.scrollLeft - chartView;
      hideCutDates();
      // Keeps the reading whole and in view while the chart moves under it.
      if(scrubIndex !== null) drawScrub(scrubIndex);
    }, { passive: true });
    function readAt(i){
      drawScrub(i);
      scroller.scrollTo({ left: xFor(scrubIndex) - scroller.clientWidth / 2, behavior: prefersReducedMotion ? 'auto' : 'smooth' });
    }
    svg.addEventListener('keydown', e => {
      const lastI = chart.points.length - 1, now = scrubIndex === null ? lastI : scrubIndex;
      const to = { ArrowLeft: now - 1, ArrowDown: now - 1, ArrowRight: now + 1, ArrowUp: now + 1, Home: 0, End: lastI }[e.key];
      if(to === undefined || lastI < 0) return;
      e.preventDefault();
      readAt(to);
    });
  })();
}

