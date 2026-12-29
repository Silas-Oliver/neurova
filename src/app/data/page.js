import { fmtOhms, verdictLabel } from '../format.js';
import { average, spread } from '../tests/recovery.js';
import { loadSharedSessions } from '../sharing/store.js';
import { viewing } from '../sharing/viewing.js';
import { DATA_METRICS, activeMetric, chart, computeScale, fmtPercent, renderChart } from './chart.js';

export const dataPage = {
  chartReady: false
};

let dataEnded = false;   // the person being viewed has stopped sharing

// Raised by every load of the Data page, so that only the newest one is drawn.
let dataLoadToken = 0;

const SAMPLE_SESSIONS = [
  { type:'recovery', musclePercent: 28, movementPercent: 41 },
  { type:'recovery', musclePercent: 31, movementPercent: 45 },
  { type:'recovery', musclePercent: 36, movementPercent: 52 },
  { type:'recovery', musclePercent: 43, movementPercent: 58 },
  { type:'recovery', musclePercent: 51, movementPercent: 66 },
  { type:'contact', goodCount:6, poorCount:3, noneCount:1, avgResistanceOhms: 140000, baselineOhms: 109000 },
  { type:'contact', goodCount:7, poorCount:3, noneCount:0, avgResistanceOhms: 130000, baselineOhms: 109000 },
  { type:'contact', goodCount:7, poorCount:2, noneCount:1, avgResistanceOhms: 124000, baselineOhms: 109000 },
  { type:'contact', goodCount:8, poorCount:2, noneCount:0, avgResistanceOhms: 120000, baselineOhms: 106000 },
  { type:'contact', goodCount:9, poorCount:1, noneCount:0, avgResistanceOhms: 113000, baselineOhms: 106000 },
  { type:'calibration', baselineOhms: 109000 },
  { type:'calibration', baselineOhms: 106000 },
  { type:'calibration', baselineOhms: 107000 }
];

/** 'history', 'loading', 'failed', 'ended', 'sample' or 'empty'. Someone else's history has no
    samples, and it can be closed to us. */
export function dataView(){
  if(chart.dataSessions && chart.dataSessions.length) return 'history';
  if(chart.dataBusy) return 'loading';
  if(chart.dataFailed || !chart.dataSessions) return dataEnded ? 'ended' : 'failed';
  return viewing.uid ? 'empty' : 'sample';
}

// Every session of the kind the chosen metric is measured in, whether or not it has a
// value to plot.
function sessionsForChart(){
  const view = dataView();
  const source = view === 'history' ? chart.dataSessions : view === 'sample' ? SAMPLE_SESSIONS : [];
  return source.filter(s => s.type === activeMetric().from);
}

// Whether a recovery figure has really moved. Three tests on different days inside one week
// show how much it varies by itself, and a change only counts once two test days in a row
// are further than that from those three. Several tests on one day are averaged.
const WEEK_MS = 7 * 864e5;
const MIN_CHANGE = 10;        // points; three days can agree by luck, so never claim less
function recoveryChange(){
  const metric = activeMetric();
  if(metric.from !== 'recovery' || dataView() !== 'history') return '';
  const days = [];
  sessionsForChart().forEach(s => {
    const value = metric.value(s);
    if(value === null || !s.atMs) return;
    const day = new Date(s.atMs).toDateString(), last = days[days.length - 1];
    if(last && last.day === day) last.values.push(value);
    else days.push({ day, atMs: s.atMs, values: [value] });
  });
  if(!days.length) return '';
  const values = days.map(d => average(d.values));
  const first = days.findIndex((d, i) => days[i + 2] && days[i + 2].atMs - d.atMs <= WEEK_MS);
  const whose = viewing.uid ? viewing.name + "'s" : 'your';
  if(first < 0) return viewing.uid ? 'Three tests on different days in one week will show ' + whose + ' normal variation.'
    : 'Test on three different days in one week to learn your normal variation.';
  const start = average(values.slice(first, first + 3));
  // 1.96 × √2 × the standard deviation: the smallest difference that is unlikely to be chance.
  const limit = Math.max(MIN_CHANGE, 2.77 * spread(values.slice(first, first + 3)));
  const normal = Math.ceil(limit) + ' points';
  if(values.length < first + 5) return (viewing.uid ? whose[0].toUpperCase() + whose.slice(1) : 'Your') + ' normal variation is ' + normal + '. A change needs two test days in a row past that.';
  const moved = values.slice(-2).map(v => v - start);
  const up = moved.every(m => m > limit), down = moved.every(m => m < -limit);
  if(!up && !down) return 'Within ' + whose + ' normal variation of ' + normal + '.';
  return (up ? 'Up ' : 'Down ') + Math.round(Math.abs(moved[1])) + ' points since ' + (viewing.uid ? 'the' : 'your') + ' first week, more than ' + whose + ' normal variation of ' + normal + '.';
}

// The year is left out while it is the current one.
function fmtWhen(ms, alwaysYear){
  const d = new Date(ms);
  return d.toLocaleString(undefined, {
    year: alwaysYear || d.getFullYear() !== new Date().getFullYear() ? 'numeric' : undefined,
    month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit'
  });
}

function rebuildChartPoints(){
  const metric = activeMetric();
  chart.points = sessionsForChart().map((s, i) => {
    const when = s.atMs ? new Date(s.atMs) : null;
    return {
      value: metric.value(s),
      label: when ? when.toLocaleDateString(undefined, { month:'short', day:'numeric' }) : 'S' + (i + 1),
      year: when && when.getFullYear(),
      full: when ? fmtWhen(s.atMs) : 'Sample ' + (i + 1)
    };
  }).filter(p => p.value !== null && isFinite(p.value));
  chart.scale = computeScale(chart.points.map(p => p.value));
}

// The chart sizes itself from the card, so it has to be redrawn when the card changes
// width -- rotating a tablet, or dragging a desktop window narrower. Debounced, and only
// while the Data page is the one on screen.
let chartResizeTimer = null;

function redrawForPrint(printing){
  chart.printing = printing;
  if(chart.points.length) renderChart(false, true);
}

// Built once and then only updated, so choosing a metric leaves the focus on its button.
function renderMetricTabs(){
  const wrap = document.getElementById('dataMetricTabs');
  if(!wrap) return;
  if(!wrap.children.length) DATA_METRICS.forEach(m => {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = m.label;
    b.addEventListener('click', () => {
      if(activeMetric() === m){ chart.dataMetricKey = m.key; return; }
      chart.dataMetricKey = m.key;
      renderMetricTabs();
      renderDataChart(true);
    });
    wrap.appendChild(b);
  });
  DATA_METRICS.forEach((m, i) => {
    const on = m === activeMetric();
    wrap.children[i].hidden = !!viewing.uid && m.from !== 'recovery';
    wrap.children[i].className = 'btn ' + (on ? 'btn-primary' : 'btn-ghost');
    wrap.children[i].setAttribute('aria-pressed', String(on));
  });
}

function renderSessionLog(){
  const block = document.getElementById('dataLogBlock');
  const el = document.getElementById('dataLog');
  if(!block || !el) return;
  const view = dataView();
  block.hidden = view === 'failed' || view === 'ended' || view === 'empty';
  el.classList.toggle('is-loading', view === 'loading');
  el.innerHTML = '';
  if(view === 'sample'){
    const none = document.createElement('div');
    none.className = 'log-none';
    none.textContent = 'No sessions yet — run one from the Test menu and it will appear here.';
    el.appendChild(none);
  }
  const count = document.getElementById('dataLogCount');
  if(count) count.textContent = view !== 'history' ? ''
    : ' · ' + chart.dataSessions.length + ' session' + (chart.dataSessions.length === 1 ? '' : 's');
  if(view !== 'history') return;
  chart.dataSessions.slice().reverse().forEach(s => {
    const said = s.type === 'calibration' ? ['calibration', '', 'baseline ' + fmtOhms(s.baselineOhms)]
      : s.type === 'recovery' ? ['recovery', 'muscle ' + fmtPercent(s.musclePercent), 'movement ' + fmtPercent(s.movementPercent)]
      : ['contact', s.verdict ? verdictLabel(s.verdict).toLowerCase() : '—', 'avg ' + fmtOhms(s.avgResistanceOhms)];
    const row = document.createElement('div');
    row.className = 'log-row';
    [s.atMs ? fmtWhen(s.atMs, true) : '—', ...said].forEach(text => {
      const part = document.createElement('span');
      part.textContent = text;
      row.appendChild(part);
    });
    el.appendChild(row);
  });
  el.scrollTop = 0;
}

const SESSION_KIND = { calibration: 'calibration', contact: 'contact test', recovery: 'recovery test' };

// The line above the chart and the Refresh button: everything that can change without
// the chart itself changing.
function renderDataStatus(){
  const view = dataView();
  const src = document.getElementById('dataSourceLabel');
  if(src){
    const total = sessionsForChart().length;
    const kind = SESSION_KIND[activeMetric().from] + (total === 1 ? '' : 's');
    src.textContent = view === 'loading' ? (viewing.uid ? 'loading…' : 'loading your sessions…')
      : view === 'failed' ? (viewing.uid ? 'the results could not be loaded' : 'your sessions could not be loaded')
      : view === 'ended' ? 'no longer shared'
      : view === 'empty' ? 'no recovery tests saved'
      : view === 'sample' ? 'sample data — nothing logged yet'
      : chart.points.length === total ? total + ' ' + kind
      : chart.points.length + ' of ' + total + ' ' + kind + ' plotted';
    src.classList.toggle('is-bad', view === 'failed');
  }
  // A refresh that failed under a history that is still on screen.
  const stale = document.getElementById('dataStale');
  if(stale) stale.hidden = !(chart.dataFailed && view === 'history');

  const btn = document.getElementById('refreshDataBtn');
  if(btn){
    // aria-disabled rather than disabled, which would drop the keyboard focus.
    btn.setAttribute('aria-disabled', String(chart.dataBusy));
    btn.textContent = chart.dataBusy && refreshPressed ? 'Refreshing…' : chart.dataFailed ? 'Try again' : 'Refresh';
  }
}

function renderDataChart(animate){
  rebuildChartPoints();
  renderDataStatus();
  const blurb = document.getElementById('dataMetricBlurb');
  if(blurb) blurb.textContent = viewing.uid ? activeMetric().blurb.replace('your healthy hand', 'the healthy hand') : activeMetric().blurb;
  const change = document.getElementById('dataChange');
  change.textContent = recoveryChange();
  change.hidden = !change.textContent;

  // The note stands exactly where the chart would, so nothing below it moves.
  const view = dataView();
  const frame = document.getElementById('chartFrame');
  const note = document.getElementById('dataNote');
  if(frame) frame.hidden = chart.points.length === 0;
  if(note){
    note.hidden = chart.points.length > 0;
    note.textContent = view === 'ended' ? viewing.name + ' has stopped sharing these results.'
      : view === 'empty' ? 'Recovery tests appear here as ' + viewing.name + ' saves them.'
      : view === 'failed' ? "Couldn't reach the server — check your connection and try again."
      : view !== 'history' ? ''
      : sessionsForChart().length ? 'There are no readings to plot from ' + (viewing.uid ? 'the ' : 'your ') + SESSION_KIND[activeMetric().from] + 's yet.'
      : 'No sessions of this kind yet — run one from the Test menu and it will appear here.';
  }
  renderChart(animate);
}

// Auth changes, page visits and Refresh can all start a load, so two can be in flight at
// once — and whichever finishes last would otherwise win regardless of which was asked
// for last. The token means a superseded load discards its own result.
let refreshPressed = false;
export async function initDataChart(pressed){
  const token = ++dataLoadToken;
  const user = window.Neurova.getUser ? window.Neurova.getUser() : null;
  const owner = viewing.uid || (user ? user.uid : null);
  if(owner !== chart.dataOwner){ chart.dataOwner = owner; chart.dataSessions = null; chart.dataFailed = dataEnded = false; }
  chart.dataBusy = true;
  refreshPressed = !!pressed;
  renderMetricTabs();
  if(pressed && dataView() === 'history') renderDataStatus();
  else { renderDataChart(false); renderSessionLog(); }

  let rows = null, failed = false, ended = false;
  try{
    // As many as the account page counts, so the two agree.
    if(viewing.uid) rows = await loadSharedSessions(viewing.uid);
    else if(window.Neurova.loadSessions) rows = await window.Neurova.loadSessions(5000);
  }catch(e){
    failed = true;
    ended = !!viewing.uid && !!e && e.code === 'permission-denied';
    if(viewing.uid) console.error('Loading shared results failed:', e);
  }
  if(token !== dataLoadToken) return;

  if(!failed && rows === null){
    // Nobody to read for. While sign-in has not answered that only means wait: it calls
    // refreshDataPage when it does. Without the accounts script it never will.
    if(window.firebase && !window.Neurova.authSettled) return;
    failed = true;
  }
  const key = list => JSON.stringify((list || []).map(s => [s.id, s.atMs]));
  const unchanged = !ended && dataView() === 'history' && (failed || key(rows) === key(chart.dataSessions));
  chart.dataBusy = false;
  chart.dataFailed = failed;
  dataEnded = ended;
  // What was on screen goes too: it is not ours to show any more.
  if(ended) chart.dataSessions = null;
  if(!failed) chart.dataSessions = rows;
  if(unchanged) renderDataStatus();
  else { renderMetricTabs(); renderDataChart(true); renderSessionLog(); }
}
window.Neurova.refreshDataPage = () => { if(dataPage.chartReady) initDataChart(); };

const refreshBtn = document.getElementById('refreshDataBtn');

export function startDataPage(){
  window.addEventListener('resize', () => {
    if(chartResizeTimer) clearTimeout(chartResizeTimer);
    chartResizeTimer = setTimeout(() => {
      const page = document.getElementById('page-data');
      if(page && page.classList.contains('page-active') && chart.points.length) renderChart(false, true);
    }, 150);
  });
  window.addEventListener('beforeprint', () => redrawForPrint(true));
  window.addEventListener('afterprint', () => redrawForPrint(false));
  if(refreshBtn) refreshBtn.addEventListener('click', () => {
    if(chart.dataBusy) return;
    // With no accounts script there is nothing to ask again; only a reload can fetch it.
    if(!window.firebase) location.reload();
    else initDataChart(true);
  });
}

