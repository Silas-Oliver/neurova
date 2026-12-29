import { useEffect, useRef } from 'react';

export const Mark = () => (
  <svg className="mark" viewBox="0 0 24 24" width="26" height="26" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round">
    <circle cx="6" cy="12" r="3" /><circle cx="18" cy="12" r="3" /><path d="M9 12H15" />
  </svg>
);

/** A screen's heading. It takes the focus when the screen opens, so a keyboard or a screen
    reader starts there, and it names the browser tab. */
export function Title({ children, tab, className }) {
  const at = useRef(null);
  useEffect(() => { document.title = (tab ? tab + ' · ' : '') + 'Neurova for Clinics'; }, [tab]);
  useEffect(() => { at.current.focus({ preventScroll: true }); }, []);
  return <h1 ref={at} tabIndex={-1} className={className}>{children}</h1>;
}

export const Problem = ({ children }) => (children ? <p className="problem" role="alert">{children}</p> : null);

export function Button({ busy, busyText, quiet, danger, small, children, ...rest }) {
  const kind = ['button', quiet && 'is-quiet', danger && 'is-danger', small && 'is-small'].filter(Boolean).join(' ');
  return <button type="button" {...rest} className={kind} disabled={busy || rest.disabled}>{busy ? busyText : children}</button>;
}

export function Field({ label, id, hint, ...rest }) {
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <input id={id} aria-describedby={hint ? id + '-hint' : undefined} {...rest} />
      {hint && <p className="hint" id={id + '-hint'}>{hint}</p>}
    </div>
  );
}

/** "Are you sure", in place of the button that asked. */
export function Sure({ question, detail, yes, busyText, busy, onYes, onNo }) {
  const no = useRef(null);
  useEffect(() => { no.current.focus(); }, []);
  return (
    <div className="sure" role="group" aria-label={question} onKeyDown={e => { if (e.key === 'Escape' && !busy) onNo(); }}>
      <p><strong>{question}</strong> {detail}</p>
      <div className="row">
        <Button danger small busy={busy} busyText={busyText} onClick={onYes}>{yes}</Button>
        <button type="button" ref={no} className="button is-quiet is-small" disabled={busy} onClick={onNo}>Cancel</button>
      </div>
    </div>
  );
}
