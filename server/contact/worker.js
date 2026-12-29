// Takes the messages sent through the contact form.
//
// Each one is saved first and then emailed to us, so a message is never lost to an email that
// fails: the hourly run sends whatever is still waiting. The limits are counted in the database,
// in the same step as the save, so messages sent all at once cannot slip past them.
//
// One secret, set with wrangler and never written in this repository:
//   CONTACT_TO   where the messages go, an address verified under Cloudflare's Email Routing

const FROM = { email: 'noreply@neurovatech.me', name: 'Neurova' };
const DAY = 24 * 60 * 60 * 1000;
const MOST_BYTES = 20000;      // the longest message the form allows, in any script, fits well inside

const ID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const EMAIL = /^[^\s@<>",;]+@[^\s@<>",;]+\.[^\s@<>",;]+$/;

// The four fields, tidied, or null when anything about them is not what the form sends.
function read(asked) {
  const field = name => typeof asked?.[name] === 'string' ? asked[name].trim() : '';
  const id = field('id'), name = field('name').replace(/\s+/g, ' '), email = field('email'), message = field('message');
  const sound = ID.test(id) && name && name.length <= 80 && email.length <= 120 && EMAIL.test(email)
    && message.length >= 10 && message.length <= 2000;
  return sound ? { id, name, email, message } : null;
}

// One home or phone line is handed a whole block of the newer, longer addresses, so those
// count by the block.
async function visitorOf(request) {
  let from = request.headers.get('CF-Connecting-IP') || 'unknown';
  if (from.includes(':')) {
    const [head, tail] = from.split('::');
    const parts = head.split(':').filter(Boolean), end = (tail || '').split(':').filter(Boolean);
    if (tail !== undefined) while (parts.length + end.length < 8) parts.push('0');
    from = [...parts, ...end].slice(0, 4).map(part => part.replace(/^0+(?=.)/, '').toLowerCase()).join(':');
  }
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`neurova-contact ${from}`));
  return [...new Uint8Array(digest)].map(byte => byte.toString(16).padStart(2, '0')).join('');
}

// 'saved', 'repeat' when this very message is already here, or 'limit'.
async function save(env, visitor, { id, name, email, message }) {
  const now = Date.now();
  const done = await env.DB.prepare(`
    INSERT INTO messages (id, at, name, email, message, visitor)
    SELECT ?1, ?2, ?3, ?4, ?5, ?6
    WHERE (SELECT COUNT(*) FROM messages WHERE visitor = ?6 AND at > ?7) < ?8
      AND (SELECT COUNT(*) FROM messages WHERE at > ?7) < ?9
    ON CONFLICT (id) DO NOTHING`)
    .bind(id, now, name, email, message, visitor, now - DAY, env.MOST_PER_VISITOR, env.MOST_IN_ALL).run();
  if (done.meta.changes) return 'saved';
  return await env.DB.prepare('SELECT 1 FROM messages WHERE id = ?').bind(id).first() ? 'repeat' : 'limit';
}

async function deliver(env, { id, name, email, message }) {
  await env.EMAIL.send({
    from: FROM, to: env.CONTACT_TO, replyTo: email,
    subject: `Message from ${name}`,
    text: `${message}\n\n${name}\n${email}\n\nSent through the contact form at neurovatech.me. Reply to this email to answer.`
  });
  await env.DB.prepare('UPDATE messages SET emailed = ? WHERE id = ?').bind(Date.now(), id).run();
}

// Never the message or who sent it.
const report = err => console.error('email not sent:', err.code || err.name);

export default {
  async fetch(request, env, ctx) {
    const site = request.headers.get('Origin') || '';
    const allowed = env.SITES.split(' ').includes(site);
    const headers = { 'Cache-Control': 'no-store', Vary: 'Origin' };
    if (allowed) headers['Access-Control-Allow-Origin'] = site;
    const answer = (status, body) => Response.json(body, { status, headers });

    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: { ...headers, 'Access-Control-Allow-Methods': 'POST', 'Access-Control-Allow-Headers': 'Content-Type', 'Access-Control-Max-Age': '86400' } });
    }
    if (request.method !== 'POST') return answer(405, { error: 'method' });
    if (!allowed) return answer(403, { error: 'origin' });

    const visitor = await visitorOf(request);
    if (!(await env.PER_MINUTE.limit({ key: visitor })).success) return answer(429, { error: 'limit' });

    if (!(Number(request.headers.get('Content-Length')) <= MOST_BYTES)) return answer(413, { error: 'size' });
    const note = read(await request.json().catch(() => null));
    if (!note) return answer(400, { error: 'fields' });

    let result;
    try {
      result = await save(env, visitor, note);
    } catch (err) {
      console.error('not saved:', err.name);
      return answer(502, { error: 'failed' });
    }
    if (result === 'limit') return answer(429, { error: 'limit' });
    if (result === 'saved') ctx.waitUntil(deliver(env, note).catch(report));
    return answer(200, { ok: true });
  },

  async scheduled(event, env) {
    const now = Date.now();
    await env.DB.prepare('UPDATE messages SET visitor = NULL WHERE visitor IS NOT NULL AND at <= ?').bind(now - DAY).run();
    // A few minutes' grace, so this never sends one that is on its way already.
    const { results } = await env.DB.prepare('SELECT id, name, email, message FROM messages WHERE emailed IS NULL AND at < ? ORDER BY at LIMIT 20').bind(now - 5 * 60 * 1000).all();
    for (const note of results) await deliver(env, note).catch(report);
  }
};
