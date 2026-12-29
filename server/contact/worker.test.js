// Runs the contact form's server on this computer, with a pretend database and mailbox.
// Nothing here reaches the real ones.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { after, before, beforeEach, test } from 'node:test';
import { Miniflare, convertV4MiniflareOptions } from 'miniflare';

const SITE = 'https://neurovatech.me';
const file = name => readFile(new URL(name, import.meta.url), 'utf8');

// Stands in for the mailbox: keeps what it is given, or fails when told to.
const mailbox = `
import worker from './worker.js';
let sent = [], down = false;
const wrap = env => ({ ...env, EMAIL: { async send(mail) { if (down) throw Object.assign(new Error('down'), { code: 'E_DOWN' }); sent.push(mail); return { messageId: 'x' }; } } });
export default {
  async fetch(request, env, ctx) {
    const { pathname, search } = new URL(request.url);
    if (pathname === '/__sent') return Response.json(sent);
    if (pathname === '/__reset') { sent = []; down = search === '?down'; return new Response(); }
    return worker.fetch(request, wrap(env), ctx);
  },
  scheduled: (event, env) => worker.scheduled(event, wrap(env))
};`;

let mf, db;
before(async () => {
  mf = new Miniflare(convertV4MiniflareOptions({
    modules: [{ type: 'ESModule', path: 'test.js', contents: mailbox }, { type: 'ESModule', path: 'worker.js', contents: await file('worker.js') },
      { type: 'ESModule', path: 'email.js', contents: await file('email.js') }],
    compatibilityDate: '2026-12-01',
    bindings: { SITES: SITE, MOST_PER_VISITOR: 5, MOST_IN_ALL: 12, CONTACT_TO: 'us@example.com' },
    d1Databases: ['DB'],
    ratelimits: { PER_MINUTE: { namespace_id: '7003', simple: { limit: 10, period: 60 } } }
  }));
  db = await mf.getD1Database('DB');
  for (const step of (await file('schema.sql')).replace(/^--.*$/gm, '').split(';')) if (step.trim()) await db.prepare(step).run();
});
after(() => mf?.dispose());
beforeEach(async () => { await db.prepare('DELETE FROM messages').run(); await mf.dispatchFetch('http://x/__reset'); });

const note = more => ({ id: randomUUID(), name: 'Ada', email: 'ada@example.com', message: 'Hello, a question about the glove.', ...more });
let last = 0;
const newVisitor = () => `203.0.113.${++last}`;
const post = (body, { from = newVisitor(), origin = SITE, method = 'POST' } = {}) => mf.dispatchFetch('http://x/', {
  method, headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': from, ...(origin && { Origin: origin }) },
  ...(method === 'POST' && { body: typeof body === 'string' ? body : JSON.stringify(body) })
});
const saved = async () => (await db.prepare('SELECT * FROM messages ORDER BY at').all()).results;
const sent = async () => (await mf.dispatchFetch('http://x/__sent')).json();
const until = async check => { for (let i = 0; i < 50; i++) { if (await check()) return; await new Promise(r => setTimeout(r, 20)); } assert.fail('never happened'); };

test('a message is saved and emailed, ready to reply to', async () => {
  const res = await post(note({ name: ' Ada\nLovelace ', message: 'Hëllo 👋\n\nTwo lines.' }));
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('Access-Control-Allow-Origin'), SITE);
  await until(async () => (await saved())[0]?.emailed);
  const [mail] = await sent();
  assert.equal(mail.to, 'us@example.com');
  assert.equal(mail.replyTo, 'ada@example.com');
  assert.equal(mail.subject, 'Neurova | New Message');
  assert.ok(mail.html.includes('>Ada Lovelace</h1>'));
  assert.match(mail.text, /^Ada Lovelace\nada@example\.com\n\nHëllo 👋\n\nTwo lines\.\n\nSent \w+, \w+ \d+/);
  assert.ok(mail.html.includes('Hëllo 👋<br><br>Two lines.'));
  assert.ok(!(await saved())[0].visitor.includes('203.0.113'));
});

test('what comes from the clinic site says so in the subject', async () => {
  const messages = ['Clinician message\n\nRole: Hand therapist\nClinic: Riverside\n\nHello there.', 'Therapist license to check\n\nName: Ada Lovelace', 'A question about the Clinician message form.'];
  for (const [i, message] of messages.entries()) await post(note({ id: `00000000-0000-4000-8000-00000000000${i}`, message }));
  await until(async () => (await sent()).length === 3);
  const subjects = (await sent()).map(mail => mail.subject).sort();
  assert.deepEqual(subjects, ['Neurova for Clinics | New Message', 'Neurova | New Message', 'Neurova | Therapist License to Check']);
});

test('nothing typed in the form can add to the page of the email', async () => {
  await post(note({ name: '<b>Ada</b>', message: 'A <script>alert(1)</script> & a "quote" <img src=x>' }));
  await until(async () => (await sent()).length);
  const [mail] = await sent();
  assert.ok(!/<script|<b>|<img src=x/.test(mail.html));
});

test('sending the same message twice keeps one', async () => {
  const same = note(), from = newVisitor();
  for (let i = 0; i < 3; i++) assert.equal((await post(same, { from })).status, 200);
  await until(async () => (await saved())[0]?.emailed);
  assert.equal((await saved()).length, 1);
  assert.equal((await sent()).length, 1);
});

test('the longest message the form allows gets through', async () => {
  assert.equal((await post(note({ name: '名'.repeat(80), message: '名'.repeat(2000) }))).status, 200);
});

test('one visitor gets five a day, even all at once', async () => {
  const from = newVisitor();
  const answers = await Promise.all(Array.from({ length: 9 }, () => post(note(), { from })));
  assert.deepEqual(answers.map(r => r.status).sort(), [...Array(5).fill(200), ...Array(4).fill(429)]);
  assert.equal((await saved()).length, 5);
  assert.equal((await post(note())).status, 200, 'someone else is not held up');
});

test('the newer, longer addresses count by the block', async () => {
  const from = ['2001:db8:1:2::1', '2001:db8:1:2:ffff::9', '2001:0db8:0001:0002:a:b:c:d', '2001:DB8:1:2::3', '2001:db8:1:2::4'];
  for (const address of from) assert.equal((await post(note(), { from: address })).status, 200);
  assert.equal((await post(note(), { from: '2001:db8:1:2::5' })).status, 429);
  assert.equal((await post(note(), { from: '2001:db8:1:3::5' })).status, 200);
});

test('everyone together is limited too', async () => {
  for (let i = 0; i < 12; i++) assert.equal((await post(note())).status, 200);
  assert.equal((await post(note())).status, 429);
});

test('a flood is turned away before it reaches the database', async () => {
  const from = newVisitor();
  const answers = await Promise.all(Array.from({ length: 30 }, () => post('{}', { from })));
  assert.ok(answers.filter(r => r.status === 429).length >= 15);
});

test('a day later the limit is lifted and the address is wiped', async () => {
  const from = newVisitor();
  for (let i = 0; i < 5; i++) await post(note(), { from });
  assert.equal((await post(note(), { from })).status, 429);
  await db.prepare('UPDATE messages SET at = at - 86400001').run();
  assert.equal((await post(note(), { from })).status, 200);
  await (await mf.getWorker()).scheduled({ cron: '7 * * * *' });
  assert.deepEqual((await saved()).map(m => !!m.visitor), [false, false, false, false, false, true]);
});

test('a message whose email failed is sent by the hourly run, once', async () => {
  await mf.dispatchFetch('http://x/__reset?down');
  assert.equal((await post(note())).status, 200);
  await new Promise(r => setTimeout(r, 100));
  assert.equal((await saved())[0].emailed, null);
  await mf.dispatchFetch('http://x/__reset');
  const hourly = async () => (await mf.getWorker()).scheduled({ cron: '7 * * * *' });
  await hourly();
  assert.equal((await sent()).length, 0, 'not while it may still be on its way');
  await db.prepare('UPDATE messages SET at = at - 600000').run();
  await hourly(); await hourly();
  assert.equal((await sent()).length, 1);
});

test('anything the form would not send is refused and not kept', async () => {
  for (const change of [{ id: '1' }, { id: undefined }, { name: '' }, { name: 'x'.repeat(81) }, { email: 'nobody' }, { email: 'a@b.c,d@e.f' },
    { email: `${'x'.repeat(120)}@example.com` }, { message: 'Short' }, { message: 'x'.repeat(2001) }, { message: 5 }]) {
    assert.equal((await post(note(change))).status, 400, JSON.stringify(change).slice(0, 60));
  }
  for (const body of ['', 'null', '[]', '{', '"text"']) assert.equal((await post(body)).status, 400, body);
  assert.equal((await post(note({ message: 'x'.repeat(30000) }))).status, 413);
  for (const origin of ['https://example.com', 'https://neurovatech.me.example.com', null]) assert.equal((await post(note(), { origin })).status, 403);
  assert.equal((await post(null, { method: 'GET' })).status, 405);
  assert.equal((await saved()).length, 0);
});

test('the browser may ask first', async () => {
  const yes = await post(null, { method: 'OPTIONS' }), no = await post(null, { method: 'OPTIONS', origin: 'https://example.com' });
  assert.equal(yes.status, 204);
  assert.equal(yes.headers.get('Access-Control-Allow-Origin'), SITE);
  assert.equal(no.headers.get('Access-Control-Allow-Origin'), null);
});
