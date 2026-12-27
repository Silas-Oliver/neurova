// Builds the site into dist/, then draws the home page into index.html so its text is there
// for search engines and for the first paint.
import { readFile, rm, writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import { build } from 'vite';

const SLOT = '<!--home-->';
const scratch = resolve('node_modules/.prerender');

await build();
await build({
  logLevel: 'warn',
  build: { ssr: 'src/prerender.jsx', outDir: scratch, emptyOutDir: true, copyPublicDir: false }
});

const { render } = await import(pathToFileURL(resolve(scratch, 'prerender.js')));
const page = resolve('dist/index.html');
const html = await readFile(page, 'utf8');
if (html.split(SLOT).length !== 2) throw new Error(`Expected ${SLOT} once in dist/index.html`);
await writeFile(page, html.replace(SLOT, () => render()));
await rm(scratch, { recursive: true, force: true });
console.log('Home page drawn into dist/index.html');
