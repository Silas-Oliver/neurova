import { useEffect, useRef, useState } from 'react';
import { authSettled, formatOhms, loadSessions, signedInAs, useNeurova, usePhone } from './neurova.js';
import PageLink from './PageLink.jsx';

const TILES = [
  {
    to: 'test-menu',
    name: 'Calibrate',
    note: 'Set your baseline',
    icon: (
      <>
        <path d="M4 17a8 8 0 1 1 16 0" />
        <path d="M12 17l4.5-5.5" />
        <circle cx="12" cy="17" r="1.1" fill="currentColor" stroke="none" />
      </>
    )
  },
  { to: 'test-menu', name: 'Contact check', note: 'Verify the electrodes', icon: <path d="M4 12h5l2-5 2 10 2-5h5" /> },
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

// NO_CONTACT is "None" on the scale the Specs page gives.
const verdictLabel = verdict =>
  verdict === 'NO_CONTACT' ? 'None' : verdict.charAt(0) + verdict.slice(1).toLowerCase();

const latest = async () => {
  const rows = await loadSessions(50);
  if (!rows) return authSettled() ? { contact: 'Sign in to see' } : {};
  const calibration = rows.findLast(r => r.type === 'calibration' && r.baselineOhms > 0);
  const test = rows.findLast(r => r.type === 'contact' && r.verdict);
  return {
    baseline: calibration?.baselineOhms,
    verdict: test && verdictLabel(String(test.verdict)),
    contact: rows.length ? undefined : 'No tests yet'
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
  const { connected, account, baseline } = useNeurova();
  const phone = usePhone();
  const dash = useRef(null);
  const [visit, setVisit] = useState(0);
  const [last, setLast] = useState({});
  // The saved baseline is the one the glove is given. Older accounts may only have the session.
  const ohms = baseline ?? last.baseline;

  // Coming back to Home, or to the tab, counts as a visit: the test may have been run on a
  // computer in the meantime.
  useEffect(() => {
    const onPage = e => e.detail.page === 'home' && setVisit(v => v + 1);
    const onTab = () => !document.hidden && setVisit(v => v + 1);
    window.addEventListener('neurova:page', onPage);
    document.addEventListener('visibilitychange', onTab);
    return () => {
      window.removeEventListener('neurova:page', onPage);
      document.removeEventListener('visibilitychange', onTab);
    };
  }, []);

  useEffect(() => {
    // Not shown on a computer, nor while another page is open, so nothing is read then.
    if (!phone || !dash.current.offsetHeight) return undefined;
    let current = true;
    const uid = signedInAs();
    latest().then(
      next => current && setLast({ ...next, uid }),
      // The history could not be read. What is on screen stays, if it is this person's.
      () => current && setLast(was => (was.uid === uid ? was : { uid }))
    );
    return () => {
      current = false;
    };
  }, [account, visit, phone]);

  return (
    <section className="ios-dash" ref={dash}>
      <div className="product-lockup">
        <span className="lockup-company">NEUROVA</span>
        {/* Branding, not a heading. The document's one h1 is the hero below. */}
        <div className="dash-title">
          <span className="product-name">Reach</span>
        </div>
        <span className="lockup-descriptor">Nerve recovery glove</span>
      </div>

      <PageLink className="dash-status" to="data">
        <div className="dash-status-row">
          <span className={connected ? 'dash-dot ok' : 'dash-dot'} />
          <span className="dash-status-text">{connected ? 'Glove connected' : 'No glove connected'}</span>
        </div>
        <div className="dash-status-sub">Tap to see your history</div>
      </PageLink>

      <div className="dash-metrics">
        <Metric label="Baseline" value={ohms && formatOhms(ohms)} />
        <Metric label="Last contact" value={last.verdict} prompt={last.contact} />
      </div>

      <div className="dash-grid">
        {TILES.map(({ to, name, note, icon }) => (
          <PageLink key={name} className="dash-tile" to={to}>
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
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
