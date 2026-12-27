import { useEffect, useState } from 'react';
import { formatOhms, loadSessions, useIsPhone, useNeurova } from './neurova.js';
import PageLink from './PageLink.jsx';

const TILES = [
  { to: 'test-menu', name: 'Contact check', note: 'Verify the electrodes', icon: <path d="M4 12h5l2-5 2 10 2-5h5" /> },
  {
    to: 'test-menu',
    name: 'Calibrate',
    note: 'Set your baseline',
    icon: (
      <>
        <circle cx="12" cy="12" r="8.5" />
        <path d="M12 7.5V12l3 2" />
      </>
    )
  },
  { to: 'data', name: 'Sessions', note: 'Your history', icon: <path d="M4 19V11M10 19V5M16 19v-6" /> },
  {
    to: 'specs',
    name: 'About',
    note: 'How it works',
    icon: (
      <>
        <circle cx="12" cy="12" r="8.5" />
        <path d="M12 11v5.5" />
        <circle cx="12" cy="7.8" r="0.9" fill="currentColor" stroke="none" />
      </>
    )
  }
];

// loadSessions gives the oldest first, and null when signed out.
const summarise = rows => {
  if (!rows) return { contact: 'Sign in to see' };
  if (!rows.length) return { contact: 'No tests yet' };
  const calibration = rows.findLast(r => r.type === 'calibration' && r.baselineOhms > 0);
  const test = rows.findLast(r => r.type === 'contact' && r.verdict);
  const verdict = test && String(test.verdict);
  return {
    baseline: calibration && formatOhms(calibration.baselineOhms),
    verdict: verdict && verdict.charAt(0) + verdict.slice(1).toLowerCase()
  };
};

// A prompt is not a reading, so it is not set like one.
function Metric({ label, value, prompt = '—' }) {
  return (
    <div className="dash-metric">
      <span className="dash-metric-label">{label}</span>
      <b className={value ? undefined : 'is-placeholder'}>{value ?? prompt}</b>
    </div>
  );
}

/** What a phone opens on: the glove's status and the last thing it measured. */
export default function PhoneDashboard() {
  const { connected, account } = useNeurova();
  const phone = useIsPhone();
  const [last, setLast] = useState({});

  // Wider screens never show this, so they do not fetch for it either.
  useEffect(() => {
    if (!phone) return undefined;
    let current = true;
    loadSessions(50).then(rows => current && setLast(summarise(rows)), () => {});
    return () => {
      current = false;
    };
  }, [account, phone]);

  return (
    <section className="ios-dash">
      <div className="product-lockup">
        <span className="lockup-company">NEUROVA</span>
        {/* Branding, not a heading. The document's one h1 is the hero below. */}
        <div className="dash-title">
          <span className="product-name">Reach</span>
        </div>
        <span className="lockup-descriptor">Nerve recovery glove</span>
      </div>

      <PageLink className="dash-status" to="test-menu">
        <div className="dash-status-row">
          <span className={connected ? 'dash-dot ok' : 'dash-dot'} />
          <span className="dash-status-text">{connected ? 'Glove connected' : 'No glove connected'}</span>
        </div>
        <div className="dash-status-sub">{connected ? 'Tap to run a test' : 'Tap to connect and run a test'}</div>
      </PageLink>

      <div className="dash-metrics">
        <Metric label="Baseline" value={last.baseline} />
        <Metric label="Last contact" value={last.verdict} prompt={last.contact} />
      </div>

      <div className="dash-grid">
        {TILES.map(({ to, name, note, icon }) => (
          <PageLink key={name} className="dash-tile" to={to}>
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
              {icon}
            </svg>
            <b>{name}</b>
            <span>{note}</span>
          </PageLink>
        ))}
      </div>
    </section>
  );
}
