import { useEffect, useRef } from 'react';
import { connectGlove, replayLanding, useNeurova } from './neurova.js';

export default function Hero() {
  const { connected, connecting, reading } = useNeurova();
  const read = useRef(null);
  const text = reading && reading.value + reading.unit;

  // The number settles into place when a new one arrives.
  useEffect(() => {
    if (text) replayLanding(read.current);
  }, [text]);

  return (
    <section className="ec-hero" id="heroScope">
      <svg className="ec-hero-trace" viewBox="0 0 1200 420" width="600" height="140" preserveAspectRatio="none" aria-hidden="true">
        <polyline
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          points="0,260 90,260 110,170 128,350 148,260 300,260 318,140 338,370 356,260 520,260 540,205 558,320 576,260 760,260 780,100 800,390 820,260 1000,260 1020,190 1038,340 1056,260 1200,260"
        />
      </svg>
      <div className="ec-hero-body">
        <span className="ec-hero-brand">
          Neurova <b>Reach</b>
        </span>
        <p className="ec-hero-lead">A compression glove that tracks nerve recovery in your hand.</p>
        <p className="ec-hero-note">
          It calibrates to <em>your</em> body first, then logs every session over time.
        </p>
        <button className="btn btn-pill" type="button" id="heroConnectBtn" disabled={connected || connecting} onClick={connectGlove}>
          {connected ? 'Glove connected' : connecting ? 'Connecting…' : 'Connect your glove'}
        </button>
      </div>
      {/* Only ever a value the board has reported. Until there is one, a dash. */}
      <div className="ec-hero-card">
        <div className="ec-hero-card-label">{reading?.label ?? 'Contact impedance'}</div>
        <div className="ec-hero-card-read" ref={read}>
          <span>{reading?.value ?? '—'}</span>
          <small>{reading?.unit}</small>
        </div>
        <div className="ec-hero-card-meta">
          <span className={connected ? 'status-dot on' : 'status-dot'} />
          <span>{connected ? 'Connected' : 'Not connected'}</span>
        </div>
      </div>
    </section>
  );
}
