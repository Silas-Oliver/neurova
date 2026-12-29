# Contact form server

Takes the messages from the site's contact form, saves each one, and emails it to us. It runs on
Cloudflare Workers, on the free plan. One visitor may send 5 messages in 24 hours and everyone
together 100; both numbers are in `wrangler.toml`.

`worker.test.js` tries it on this computer, with a pretend database and mailbox. GitHub runs it
whenever something in this folder changes.

```bash
npm ci && npm test
```

A push does not publish it. The first time, from this folder:

1. `npx wrangler d1 create neurova-contact`, and put the id it gives in `wrangler.toml`
2. `npx wrangler d1 execute neurova-contact --remote --file schema.sql`
3. `npx wrangler secret put CONTACT_TO`, an address verified under Cloudflare's Email Routing

Then, and after every change, `npx wrangler deploy`.
