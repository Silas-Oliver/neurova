import { fmtOhms } from '../format.js';

// Amber text is a darker amber than amber marks, which are too pale to read on white.
const ACCENTS = { good: 'var(--good)', warn: 'var(--warn-ink)', bad: 'var(--bad)' };

export function setVerdict(text, kind, summary){
  const el = document.getElementById('verdictText');
  const changed = el.textContent !== text;
  el.textContent = text;
  // Only when it actually changed. Re-rendering the same verdict should not make
  // the panel twitch.
  if(changed && window.Neurova.replayLanding) window.Neurova.replayLanding(el);
  el.style.setProperty('--accent', ACCENTS[kind] || 'var(--muted)');
  document.getElementById('summaryText').textContent = summary || '';
}

export function setCalibStatus(text, kind, summary){
  const el = document.getElementById('calibStatusText');
  const changed = el.textContent !== text;
  el.textContent = text;
  if(changed && window.Neurova.replayLanding) window.Neurova.replayLanding(el);
  el.style.setProperty('--accent', ACCENTS[kind] || 'var(--muted)');
  document.getElementById('calibRingProgress').style.stroke =
    kind === 'good' || kind === 'bad' ? ACCENTS[kind] : 'var(--warn)';
  document.getElementById('calibSummaryText').textContent = summary || '';
}

// ---------------- calibration ring ----------------
const RING_CIRC = 327; // 2 * PI * 52
export function setCalibProgress(fraction){
  const el = document.getElementById('calibRingProgress');
  el.style.strokeDashoffset = String(RING_CIRC - Math.min(1, Math.max(0, fraction)) * RING_CIRC);
}
export function setCalibLiveValue(ohms){
  const [value, unit] = fmtOhms(ohms).split(' ');
  document.getElementById('calibLiveValue').textContent = value;
  document.getElementById('calibUnit').textContent = (unit || 'Ω') + ' baseline';
}

// ---------------- shared result icon ----------------
export function setResultIcon(elId, kind, pulsing){
  const el = document.getElementById(elId);
  el.classList.toggle('pulsing', !!pulsing);
  const colors = {
    good: 'rgba(63,143,95,0.85)',
    warn: 'rgba(217,138,61,0.85)',
    bad: 'rgba(194,75,62,0.85)',
    muted: 'rgba(255,255,255,0.08)'
  };
  const symbols = { good: '✓', warn: '!', bad: '✕', muted: pulsing ? '…' : '—' };
  el.style.background = colors[kind] || colors.muted;
  el.textContent = symbols[kind] || symbols.muted;
}

// ---------------- contact-test quality meter ----------------
export const LEVEL_KIND = { NO_CONTACT: 'bad', POOR: 'bad', MARGINAL: 'warn', GOOD: 'good', EXCELLENT: 'good' };

export function setQualityMeter(verdict){
  document.querySelectorAll('.quality-seg').forEach(seg => {
    seg.classList.toggle('active', seg.dataset.level === verdict);
  });
}

export function renderStatPills(good, poor, none, avgResistance){
  const pills = document.getElementById('statPills');
  let html = '';
  html += '<span class="stat-pill"><span class="dot good"></span>Good <b>' + good + '</b></span>';
  html += '<span class="stat-pill"><span class="dot warn"></span>Poor <b>' + poor + '</b></span>';
  html += '<span class="stat-pill"><span class="dot bad"></span>None <b>' + none + '</b></span>';
  if(avgResistance !== null){
    html += '<span class="stat-pill">Avg <b>' + fmtOhms(avgResistance) + '</b></span>';
  }
  pills.innerHTML = html;
}
