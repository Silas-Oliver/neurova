import Card from './Card.jsx';
import Closing from './Closing.jsx';
import Hero from './Hero.jsx';
import PageLink from './PageLink.jsx';
import PhoneDashboard from './PhoneDashboard.jsx';
import Showcase from './Showcase.jsx';
import Stat from './Stat.jsx';
import TestList from './TestList.jsx';

const REASONS = [
  { title: 'Personal baseline', text: 'Judged against you, not a fixed number.' },
  { title: 'Runs in the browser', text: 'Open a tab, connect, measure.' },
  { title: 'Session history', text: 'Trend over weeks, not one reading.' }
];

// A finger closing, as percent of its range. The low half passes under the card's number and
// the high half rises beside it, so the first six stay below 50.
const BEND = [10, 15, 21, 28, 36, 45, 60, 75, 89, 100];

const STEPS = [
  {
    title: '01 — Put it on',
    text: 'Electrodes seated, glove pulled over.',
    art: (
      <g transform="translate(11 -5) scale(4.1)" strokeWidth="0.59">
        <path d="M8 13v-7.5a1.5 1.5 0 0 1 3 0v6.5" />
        <path d="M11 5.5v-2a1.5 1.5 0 1 1 3 0v8.5" />
        <path d="M14 5.5a1.5 1.5 0 0 1 3 0v6.5" />
        <path d="M17 7.5a1.5 1.5 0 0 1 3 0v8.5a6 6 0 0 1-6 6h-2a6 6 0 0 1-5.01-2.7c-.062-.095-.13-.195-.196-.3c-.312-.479-1.407-2.388-3.286-5.728a1.5 1.5 0 0 1 .536-2.022a1.867 1.867 0 0 1 2.28 .28l1.47 1.47" />
      </g>
    )
  },
  {
    title: '02 — Calibrate',
    text: 'Capture your own contact baseline.',
    art: (
      <>
        <path d="M24 68a36 36 0 1 1 72 0" />
        <path d="M60 68 82 42" />
        <circle cx="60" cy="68" r="4" fill="currentColor" stroke="none" />
        <path d="M24 68h10M86 68h10M60 28v-8" />
      </>
    )
  },
  {
    title: '03 — Run a test',
    text: 'Contact, EMG or flex, live in the browser.',
    art: <path d="M12 50h18l8-26 10 44 9-30 8 12h43" />
  },
  {
    title: '04 — Track it',
    text: 'Every session logged against the last.',
    art: (
      <>
        <path d="M16 72V22M16 72h92" />
        <path d="M30 60l20-12 18 8 24-26" />
        <circle cx="30" cy="60" r="3.6" fill="currentColor" stroke="none" />
        <circle cx="50" cy="48" r="3.6" fill="currentColor" stroke="none" />
        <circle cx="68" cy="56" r="3.6" fill="currentColor" stroke="none" />
        <circle cx="92" cy="30" r="3.6" fill="currentColor" stroke="none" />
      </>
    )
  }
];

const QUESTIONS = [
  {
    q: 'Why does contact have to be checked first?',
    a: 'Every other reading rides on it. Loose contact produces the same result as no recovery.'
  },
  {
    q: 'Why dry electrodes instead of gel?',
    a: 'Gel works better but is single-use. A glove you wear daily cannot depend on it.'
  },
  {
    q: 'Which devices can connect to the glove?',
    a: 'Chrome or Edge on a computer. Phones can view your data, history and account; the live hardware connection runs from a computer.'
  },
  { q: 'Where does my data go?', a: 'To your account, or nowhere at all if you are not signed in.' }
];

function Heading({ pill, side = 'center', children }) {
  return (
    <div className={`ec-head ec-head-${side}`}>
      <span className="pill">{pill}</span>
      <h2>{children}</h2>
    </div>
  );
}

export default function Home() {
  return (
    <>
      <PhoneDashboard />

      <section className="ec-intro">
        <h1>
          <span className="ec-h-line">Recovery Is Invisible.</span>
          <span className="muted-line">Reach Makes It Visible.</span>
        </h1>
      </section>

      <Hero />

      <section className="ec-sec">
        <Heading pill="Features" side="right">
          Three Signals,
          <br />
          <span className="muted-line">One Recovery Picture</span>
        </Heading>
        <div className="ec-feature-grid">
          <Card tone="light" className="ec-card ec-card-light">
            <h3>AC Contact Check</h3>
            <p>Reads dry electrodes where DC cannot.</p>
            <Stat value={500} unit="Hz" />
          </Card>
          <Card className="ec-card ec-card-trace">
            <svg viewBox="0 0 320 200" width="320" height="140" preserveAspectRatio="none" aria-hidden="true">
              <polyline
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                vectorEffect="non-scaling-stroke"
                points="0,130 40,130 54,70 68,186 82,130 150,130 164,52 178,196 192,130 260,130 274,86 288,172 302,130 320,130"
              />
            </svg>
            <span className="pill pill-sm pill-on-dark">EMG</span>
            <h3>Muscle Activation</h3>
            <p>Reads the muscle firing as it works.</p>
          </Card>
          <Card className="ec-card ec-card-dark">
            <h3>Flex</h3>
            <p>How far your finger bends, live.</p>
            <Stat value={100} unit="%" />
            <svg className="ec-bars" width="100%" height="120" aria-hidden="true">
              {BEND.map((h, i) => (
                <rect key={i} x={`${(i * 92.4) / (BEND.length - 1)}%`} y={`${100 - h}%`} width="7.6%" height={`${h}%`} rx="4" />
              ))}
            </svg>
          </Card>
        </div>
      </section>

      <section className="ec-sec ec-split">
        <div className="ec-split-left">
          <span className="pill">Tests</span>
          <h2>
            What The Glove
            <br />
            <span className="muted-line">Actually Measures</span>
          </h2>
          <PageLink className="btn btn-pill" to="test-menu">
            Open the test menu <span className="btn-arrow">→</span>
          </PageLink>
        </div>
        <TestList />
      </section>

      <Showcase />

      <section className="ec-sec">
        <Heading pill="Why">Measured, Not Guessed</Heading>
        <div className="ec-why">
          <Card tone="light" className="ec-card ec-card-light">
            <h3>Dry electrodes</h3>
            <p>No gel, no single-use pads.</p>
          </Card>
          <Card tone="mid" className="ec-card ec-card-mid">
            <Stat value={103} unit="kΩ" />
            <p>Typical dry contact, measured.</p>
          </Card>
          {REASONS.map(({ title, text }) => (
            <Card key={title} tone="light" className="ec-card ec-card-light">
              <h3>{title}</h3>
              <p>{text}</p>
            </Card>
          ))}
        </div>
      </section>

      <section className="ec-sec">
        <Heading pill="How it works">
          Four Steps,
          <br />
          <span className="muted-line">Start To Reading</span>
        </Heading>
        <div className="ec-steps">
          {STEPS.map(({ title, text, art }) => (
            <div className="ec-step" key={title}>
              <Card className="ec-step-art">
                <svg width="120" height="90" viewBox="0 0 120 90" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  {art}
                </svg>
              </Card>
              <b>{title}</b>
              <span>{text}</span>
            </div>
          ))}
        </div>
      </section>

      <section className="ec-sec">
        <Heading pill="FAQ">Before You Start</Heading>
        <div className="ec-faq">
          {QUESTIONS.map(({ q, a }) => (
            <details key={q}>
              <summary>{q}</summary>
              <p>{a}</p>
            </details>
          ))}
        </div>
      </section>

      <Closing />
    </>
  );
}
