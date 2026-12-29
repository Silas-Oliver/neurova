import { useState } from 'react';
import { endShare, readChart } from '../data.js';
import { say } from '../firebase.js';
import { ago, changeWord, day, percent } from '../format.js';
import { linkTo } from '../route.js';
import { Button, Problem, Sure, Title } from '../parts/basics.jsx';
import AddPatient from '../parts/AddPatient.jsx';

const FIND_FROM = 8;      // a list this long gets a search box

export default function Patients({ user, license, desk, tests, setShares, busy, error, refresh, invite, inviteDone }) {
  const [adding, setAdding] = useState(!!invite);
  const [find, setFind] = useState('');
  const [added, setAdded] = useState('');
  const open = desk.shares.filter(s => s.status === 'allowed');
  const waiting = desk.shares.filter(s => s.status !== 'allowed');
  const past = [...new Map(desk.notes.filter(n => !desk.shares.some(s => s.owner === n.patient)).map(n => [n.patient, n.patientName]))];

  const rows = open.filter(s => s.ownerName.toLowerCase().includes(find.trim().toLowerCase()))
    .map(s => ({ share: s, chart: Array.isArray(tests[s.owner]) ? readChart(tests[s.owner]) : null, state: tests[s.owner] }));
  // A score going down comes before a patient who has gone quiet, the longest quiet first.
  const urgent = r => (r.chart?.down.length ? 2 : r.chart?.quiet ? 1 : 0);
  const look = rows.filter(urgent).sort((a, b) => urgent(b) - urgent(a) || b.chart.quietDays - a.chart.quietDays);
  const rest = rows.filter(r => !urgent(r));
  const close = () => { setAdding(false); inviteDone(); };

  return (
    <main>
      <div className="heading">
        <Title tab="Patients">Patients</Title>
        <div className="row">
          {open.length >= FIND_FROM && <><label htmlFor="find" className="unseen">Find a patient</label><input id="find" type="search" placeholder="Find a patient" value={find} onChange={e => setFind(e.target.value)} /></>}
          <Button quiet busy={busy} busyText="Refreshing…" onClick={refresh}>Refresh</Button>
          {!adding && <Button onClick={() => { setAdded(''); setAdding(true); }}>Add a patient</Button>}
        </div>
      </div>
      <Problem>{error}</Problem>
      {added && <p className="said" role="status">{added} has to let you in. Their results appear here once they do.</p>}
      {adding && <AddPatient {...{ user, license }} shares={desk.shares} first={invite}
        onAdded={share => { setShares(all => [...all, share]); setAdded(share.ownerName); close(); }} onClose={close} />}

      {!open.length && !adding && (
        <div className="empty">
          <h2>No patients yet</h2>
          <p>Ask a patient to open the Account page on neurovatech.me and choose Invite someone, under Share your recovery. Then add them here with the link they send you.</p>
        </div>
      )}
      {open.length > 0 && (
        <table className="register">
          <thead><tr><th scope="col">Patient</th><th scope="col">Muscle</th><th scope="col">Movement</th><th scope="col">Last test</th></tr></thead>
          {look.length > 0 && <Group name="Needs a look" rows={look} />}
          {rest.length > 0 && <Group name={look.length ? 'Everyone else' : ''} rows={rest} />}
        </table>
      )}
      {open.length > 0 && !rows.length && <p>No patient’s name matches “{find.trim()}”.</p>}
      {open.length > 0 && <p className="hint">Each score is a share of the patient’s own healthy hand. Up and Down are points since their first week. Steady is a change within their normal variation.</p>}

      {waiting.length > 0 && (
        <section className="others">
          <h2>Waiting to let you in</h2>
          <ul>{waiting.map(s => <Waiting key={s.id} share={s} onGone={() => setShares(all => all.filter(x => x.id !== s.id))} />)}</ul>
        </section>
      )}
      {past.length > 0 && (
        <section className="others">
          <h2>No longer sharing</h2>
          <p className="hint">Your notes on them are still here.</p>
          <ul>{past.map(([id, name]) => <li key={id}><a href={linkTo(id)}>{name}</a></li>)}</ul>
        </section>
      )}
    </main>
  );
}

function Group({ name, rows }) {
  return (
    <tbody>
      {name && <tr className="group"><th colSpan="4" scope="colgroup">{name}</th></tr>}
      {rows.map(({ share, chart, state }) => (
        <tr key={share.id}>
          <th scope="row"><a href={linkTo(share.owner)}>{share.ownerName}</a></th>
          {!chart || !chart.lastMs ? <td colSpan="3" className="aside">{state === 'failed' ? "Couldn’t be loaded. Refresh to try again." : state === 'ended' ? 'Has stopped sharing.' : chart ? 'No recovery tests yet' : 'Loading…'}</td> : <>
            {chart.figures.map(f => (
              <td key={f.key} data-name={f.name}><b>{percent(f.latest)}</b> <span className={f.change?.state === 'down' ? 'is-down' : ''}>{changeWord(f.change)}</span></td>
            ))}
            <td data-name="Last test"><span className={chart.quiet ? 'is-down' : ''}>{ago(chart.lastMs)}</span></td>
          </>}
        </tr>
      ))}
    </tbody>
  );
}

function Waiting({ share, onGone }) {
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const withdraw = async () => {
    setBusy(true); setError('');
    try { await endShare(share.id); onGone(); } catch (e) { setError(say(e)); setBusy(false); }
  };
  return (
    <li>
      <span>{share.ownerName}</span> <span className="aside">since {day(share.atMs)}</span>
      {!asking && <button type="button" className="text-button" onClick={() => setAsking(true)}>Withdraw</button>}
      {asking && <Sure question={`Stop waiting for ${share.ownerName}?`} detail="You will need a new invite to add them again." yes="Withdraw" busyText="Withdrawing…" busy={busy} onYes={withdraw} onNo={() => setAsking(false)} />}
      <Problem>{error}</Problem>
    </li>
  );
}
