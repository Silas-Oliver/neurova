import { useRef, useState } from 'react';
import { addNote, deleteNote, editNote } from '../data.js';
import { say } from '../firebase.js';
import { dayAndTime } from '../format.js';
import { Button, Problem, Sure } from './basics.jsx';

const MOST = 5000;

// drafts lives in App, so what has been typed survives looking at another patient.
export default function Notes({ user, patient, notes, canAdd, drafts, setNotes }) {
  const [text, setText] = useState(drafts.get(patient.uid) || '');
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [open, setOpen] = useState(null);           // { id, doing: 'edit' | 'delete', text }
  const id = useRef('');
  const box = useRef(null);
  const type = value => { setText(value); id.current = ''; value.trim() ? drafts.set(patient.uid, value) : drafts.delete(patient.uid); };

  async function run(what, work) {
    setBusy(what); setError('');
    try { await work(); } catch (e) { setError(say(e)); }
    setBusy('');
  }
  const add = e => {
    e.preventDefault();
    if (!text.trim()) { setError('Write the note first.'); box.current.focus(); return; }
    // The same id when a save is tried again, so it can never be there twice.
    id.current = id.current || crypto.randomUUID();
    run('add', async () => {
      const note = await addNote(user.uid, id.current, patient, text.trim());
      setNotes(all => [note, ...all.filter(n => n.id !== note.id)]);
      type('');
      box.current?.focus();
    });
  };
  const change = note => {
    const next = open.text.trim();
    if (!next) { setError("A note can’t be empty. Delete it instead."); return; }
    run('edit', async () => {
      await editNote(user.uid, note.id, next);
      setNotes(all => all.map(n => (n.id === note.id ? { ...n, text: next, editedMs: Date.now() } : n)));
      setOpen(null);
    });
  };
  const remove = note => run('delete', async () => {
    await deleteNote(user.uid, note.id);
    setNotes(all => all.filter(n => n.id !== note.id));
    setOpen(null);
  });

  return (
    <section className="notes" aria-labelledby="notesTitle">
      <h2 id="notesTitle">Your notes</h2>
      <p className="hint">Only you can see these. {patient.name} can’t.</p>
      {canAdd && (
        <form onSubmit={add}>
          <label htmlFor="note" className="unseen">New note</label>
          <textarea id="note" ref={box} rows="4" maxLength={MOST} value={text} onChange={e => type(e.target.value)} readOnly={busy === 'add'} />
          <Button type="submit" small busy={busy === 'add'} busyText="Saving…">Add note</Button>
        </form>
      )}
      <Problem>{error}</Problem>
      {notes.length > 0 && (
        <ol>
          {notes.map(note => {
            const mine = open?.id === note.id ? open : null;
            return (
              <li key={note.id}>
                <p className="when">{dayAndTime(note.atMs)}{note.editedMs ? `, edited ${dayAndTime(note.editedMs)}` : ''}</p>
                {mine?.doing === 'edit' ? (
                  <form onSubmit={e => { e.preventDefault(); change(note); }}>
                    <label htmlFor="edit" className="unseen">Edit note</label>
                    <textarea id="edit" autoFocus rows="4" maxLength={MOST} value={mine.text} onChange={e => setOpen({ ...mine, text: e.target.value })} />
                    <div className="row">
                      <Button type="submit" small busy={busy === 'edit'} busyText="Saving…">Save</Button>
                      <Button quiet small disabled={!!busy} onClick={() => { setOpen(null); setError(''); }}>Cancel</Button>
                    </div>
                  </form>
                ) : <p className="text">{note.text}</p>}
                {!mine && (
                  <div className="row">
                    <button type="button" className="text-button" onClick={() => { setError(''); setOpen({ id: note.id, doing: 'edit', text: note.text }); }}>Edit</button>
                    <button type="button" className="text-button" onClick={() => { setError(''); setOpen({ id: note.id, doing: 'delete' }); }}>Delete</button>
                  </div>
                )}
                {mine?.doing === 'delete' && (
                  <Sure question="Delete this note?" detail="It can’t be brought back." yes="Delete note" busyText="Deleting…"
                    busy={busy === 'delete'} onYes={() => remove(note)} onNo={() => setOpen(null)} />
                )}
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}
