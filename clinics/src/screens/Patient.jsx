import { useMemo, useState } from 'react';
import { endShare, readChart, valueOf } from '../data.js';
import { say } from '../firebase.js';
import { ago, changeText, day, percent, plural, time } from '../format.js';
import { Button, Problem, Sure, Title } from '../parts/basics.jsx';
import Flowsheet from '../parts/Flowsheet.jsx';
import Notes from '../parts/Notes.jsx';

const SPANS = [['all', 'All tests', Infinity], ['90', 'Last 90 days', 90], ['30', 'Last 30 days', 30]];
const ROWS = 12;          // as many tests as one printed page has room for
const CONTACT = { EXCELLENT: 'Excellent', GOOD: 'Good', MARGINAL: 'Marginal', POOR: 'Poor', NONE: 'None' };

export default function Patient({ id, user, license, desk, tests, drafts, setNotes, setShares, readTests }) {
  const share = desk.shares.find(s => s.owner === id && s.status === 'allowed');
  const notes = desk.notes.filter(n => n.patient === id);
  const found = share ? tests[id] : null;
  const patient = { uid: id, name: share?.ownerName || notes[0]?.patientName || '' };
  const [withNotes, setWithNotes] = useState(false);
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  if (!patient.name) return <main className="narrow"><Title tab="Not found">This patient isn’t on your list</Title><p><a href="#/patients">All patients</a></p></main>;
  const remove = async () => {
    setBusy(true); setError('');
    try {
      await endShare(share.id);
      setShares(all => all.filter(s => s.id !== share.id));
      location.hash = '#/patients';
    } catch (e) { setError(say(e)); setBusy(false); }
  };
  const chart = Array.isArray(found) && found.length > 0;

  return (
    <main className={'chart' + (withNotes ? ' print-notes' : '')}>
      <div className="desk-tools">
        <a href="#/patients">All patients</a>
        {chart && (
          <div className="row">
            {notes.length > 0 && <label className="check"><input type="checkbox" checked={withNotes} onChange={e => setWithNotes(e.target.checked)} /><span>Include my notes</span></label>}
            <Button quiet onClick={() => print()}>Print report</Button>
          </div>
        )}
      </div>
      <div className="folder">
        <Title tab={patient.name} className="tab">{patient.name}</Title>
        <div className="sheet">
          <p className="printed">Neurova for Clinics. Prepared by {license.name}, {license.clinic}, {day(Date.now())}.</p>
          {chart ? <Record tests={found} name={patient.name} />
            : !share ? <p>{patient.name} no longer shares results with you. Your notes are still here.</p>
              : found === 'ended' ? <p>{patient.name} has stopped sharing these results.</p>
                : found === 'failed' ? <><Problem>Couldn’t reach the server. Check your connection and try again.</Problem><Button quiet onClick={() => readTests(id)}>Try again</Button></>
                  : Array.isArray(found) ? <p>Recovery tests appear here as {patient.name} saves them.</p>
                    : <p className="waiting" role="status">Loading the tests…</p>}
        </div>
        <Notes {...{ user, patient, notes, drafts, setNotes }} canAdd={!!share && found !== 'ended'} />
      </div>
      {share && (
        <div className="leave">
          {asking ? <Sure question={`Remove ${patient.name}?`} detail="You will need a new invite to see their results again. Your notes stay." yes="Remove patient" busyText="Removing…" busy={busy} onYes={remove} onNo={() => setAsking(false)} />
            : <button type="button" className="text-button" onClick={() => setAsking(true)}>Remove from my patients</button>}
          <Problem>{error}</Problem>
        </div>
      )}
    </main>
  );
}

function Record({ tests, name }) {
  const [span, setSpan] = useState('all');
  const [every, setEvery] = useState(false);
  const { figures } = useMemo(() => readChart(tests), [tests]);
  const last = tests.at(-1), healthy = last.healthyTakenAtMs;
  const spans = SPANS.filter(([, , days]) => days === Infinity || (tests[0].atMs < Date.now() - days * 864e5 && last.atMs >= Date.now() - days * 864e5));
  const plotted = useMemo(() => {
    const days = SPANS.find(s => s[0] === span)[2];
    return days === Infinity ? tests : tests.filter(t => t.atMs >= Date.now() - days * 864e5);
  }, [tests, span]);
  const contact = tests.some(t => t.contactVerdict);
  const listed = tests.slice().reverse();

  return (
    <>
      <dl className="entries is-row">
        <div><dt>First test</dt><dd>{day(tests[0].atMs)}</dd></div>
        <div><dt>Latest test</dt><dd>{day(last.atMs)} <span className="whole aside">{ago(last.atMs)}</span></dd></div>
        <div><dt>Tests</dt><dd>{tests.length}</dd></div>
        {healthy && <div><dt>Healthy hand measured</dt><dd>{day(healthy)}</dd></div>}
      </dl>
      <table className="scores">
        <caption className="unseen">Latest scores and what has changed</caption>
        <tbody>
          {figures.map(f => (
            <tr key={f.key}>
              <th scope="row">{f.name}</th><td className="figure">{percent(f.latest)}</td>
              <td className={f.change?.state === 'down' ? 'is-down' : ''}>{changeText(f.change)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {spans.length > 1 && (
        <div className="spans" role="group" aria-label="Tests on the chart">
          {spans.map(([key, label]) => <button key={key} type="button" aria-pressed={span === key} onClick={() => setSpan(key)}>{label}</button>)}
        </div>
      )}
      <Flowsheet tests={plotted} label={`${name}'s muscle and movement scores over ${plural(plotted.length, 'test')}. The table below lists them.`} />
      <table className={'tests' + (every ? ' is-every' : '')}>
        <caption>Tests{listed.length > ROWS && <span className="printed"> (latest {ROWS} of {listed.length})</span>}</caption>
        <thead><tr><th scope="col">Date</th><th scope="col">Muscle</th><th scope="col">Movement</th>{contact && <th scope="col">Electrode contact</th>}</tr></thead>
        <tbody>
          {listed.slice(0, every ? undefined : ROWS).map(t => (
            <tr key={t.id}><td><span className="whole">{day(t.atMs)}</span> <span className="whole aside">{time(t.atMs)}</span></td><td>{percent(valueOf(t, 'musclePercent'))}</td><td>{percent(valueOf(t, 'movementPercent'))}</td>{contact && <td>{CONTACT[t.contactVerdict] || '–'}</td>}</tr>
          ))}
        </tbody>
      </table>
      {listed.length > ROWS && <button type="button" className="text-button" onClick={() => setEvery(!every)}>{every ? `Show the latest ${ROWS}` : `Show all ${listed.length} tests`}</button>}
      <p className="hint">Muscle is how strongly the muscle fires in a clench. Movement is how far the finger bends. Both are a share of the same person’s healthy hand.</p>
    </>
  );
}
