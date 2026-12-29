import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { APP, joinApp } from './scripts/app.mjs';

// `npm run dev` has no built files, so there /js/shared.js is joined when the page asks for
// it, and the page reloads when one of its parts is saved.
const app = {
  name: 'neurova-app',
  apply: 'serve',
  configureServer(server) {
    server.watcher.add(APP);
    server.watcher.on('change', file => { if (file.startsWith(APP)) server.ws.send({ type: 'full-reload' }); });
    server.middlewares.use(async (req, res, next) => {
      if (req.url.split('?')[0] !== '/js/shared.js') return next();
      try {
        const code = await joinApp();
        res.setHeader('Content-Type', 'text/javascript');
        res.end(code);
      } catch (err) { next(err); }
    });
  }
};

// index.html is the only page built here. Everything in public/ is copied to the site at
// the same address it has always had; scripts/build.mjs then finishes those files.
export default defineConfig({
  plugins: [react(), app],
  server: { host: '127.0.0.1' },
  preview: { host: '127.0.0.1' }
});
