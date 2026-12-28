// Sends Neurova's password reset email.
//
// Firebase writes its own reset email, and has locked its wording for this project. So the
// site asks this instead: it gets the one-time link from Firebase, points it at the site's own
// new-password page, and sends it in an email of ours. It runs by itself on Cloudflare
// Workers; nobody has to do anything when a request comes in.
//
// Two secrets, set with wrangler and never written in this repository:
//   GOOGLE_KEY   the JSON key of a service account with the role Firebase Authentication Admin
//   RESEND_KEY   an API key from resend.com that may only send
//
// If anything here fails, the site falls back to Firebase's own email.

import { subject, html, text } from './email.js';

const FROM = 'Neurova <noreply@neurovatech.me>';
const TOKEN_URL = 'https://oauth2.googleapis.com/token';

const encode = bytes => btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const encodeText = value => encode(new TextEncoder().encode(value));

// A token lasts an hour and is good for every request, so it is kept between them.
let token = { value: '', until: 0 };

async function accessToken(key) {
  const now = Math.floor(Date.now() / 1000);
  if (token.until > now + 60) return token.value;
  const der = Uint8Array.from(atob(key.private_key.replace(/-----[^-]+-----|\s/g, '')), c => c.charCodeAt(0));
  const signer = await crypto.subtle.importKey('pkcs8', der, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['sign']);
  const claims = { iss: key.client_email, scope: 'https://www.googleapis.com/auth/identitytoolkit', aud: TOKEN_URL, iat: now, exp: now + 3600 };
  const unsigned = `${encodeText(JSON.stringify({ alg: 'RS256', typ: 'JWT' }))}.${encodeText(JSON.stringify(claims))}`;
  const signature = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', signer, new TextEncoder().encode(unsigned));
  const res = await fetch(TOKEN_URL, {
    method: 'POST',
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: `${unsigned}.${encode(signature)}` })
  });
  if (!res.ok) throw new Error(`token ${res.status}`);
  const answer = await res.json();
  token = { value: answer.access_token, until: now + answer.expires_in };
  return token.value;
}

// The one-time code, or '' when the address has no account.
async function resetCode(key, email) {
  const res = await fetch(`https://identitytoolkit.googleapis.com/v1/projects/${key.project_id}/accounts:sendOobCode`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${await accessToken(key)}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ requestType: 'PASSWORD_RESET', email, returnOobLink: true })
  });
  const answer = await res.json().catch(() => ({}));
  // Firebase hides who has an account: for an unknown address it says yes and gives no link.
  if (res.ok) return answer.oobCode || (answer.oobLink ? new URL(answer.oobLink).searchParams.get('oobCode') : '');
  const why = String(answer.error?.message || res.status);
  if (/^(EMAIL_NOT_FOUND|USER_NOT_FOUND|USER_DISABLED)/.test(why)) return '';
  if (/EXCEED_LIMIT|TOO_MANY/.test(why)) throw Object.assign(new Error(why), { status: 429 });
  throw new Error(`code ${why}`);
}

async function send(env, email, link) {
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${env.RESEND_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from: FROM, to: email, subject, html: html(email, link), text: text(email, link) })
  });
  if (!res.ok) throw new Error(`send ${res.status}`);
}

const pause = ms => new Promise(done => setTimeout(done, ms));

async function reset(env, email, site) {
  const key = JSON.parse(env.GOOGLE_KEY);
  const code = await resetCode(key, email);
  if (code) await send(env, email, `${site}/?mode=resetPassword&oobCode=${encodeURIComponent(code)}`);
}

export default {
  async fetch(request, env) {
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

    const asked = await request.json().catch(() => null);
    const email = typeof asked?.email === 'string' ? asked.email.trim().toLowerCase() : '';
    if (email.length > 254 || !/^[^\s@<>",;]+@[^\s@<>",;]+\.[^\s@<>",;]+$/.test(email)) return answer(400, { error: 'email' });

    const visitor = request.headers.get('CF-Connecting-IP') || 'unknown';
    const within = await Promise.all([env.PER_VISITOR.limit({ key: visitor }), env.PER_ADDRESS.limit({ key: email })]);
    if (!within.every(limit => limit.success)) return answer(429, { error: 'limit' });

    // The answer is the same, and takes about as long, whether or not the address has an
    // account, so this cannot be used to find out who has one.
    try {
      await Promise.all([reset(env, email, site), pause(1500)]);
    } catch (err) {
      console.error(err.message);   // never the address
      return err.status === 429 ? answer(429, { error: 'limit' }) : answer(502, { error: 'failed' });
    }
    return answer(200, { ok: true });
  }
};
