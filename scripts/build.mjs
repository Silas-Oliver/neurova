// Builds the site into dist/, then finishes what Vite leaves alone:
//   src/app is joined into the one script the page loads for everything but the home page;
//   the home page is drawn into index.html, so its text is there for search engines and for
//   the first paint;
//   the pages, scripts and styles lose their comments, which nobody visiting needs;
//   every ?v= gets a stamp of the site's contents, so no change can ship under an old address;
//   the service worker gets the list of files that make up this release;
//   the sitemap gets each page's date.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import { build, minifySync } from 'vite';
import { joinApp } from './app.mjs';

const SLOT = '<!--home-->';
const PAGES = ['index.html', 'privacy.html', 'terms.html', '404.html'];
const SIGN_IN_ART = 'img/login-art.jpg';
const scratch = resolve('dist/.prerender');

const read = file => readFile(resolve('dist', file), 'utf8');
const write = (file, text) => writeFile(resolve('dist', file), text);
const files = async (folder, type) => (await readdir(resolve('dist', folder))).filter(f => f.endsWith(type)).sort().map(f => `${folder}/${f}`);
const swap = (text, from, to, where) => {
  if (text.split(from).length !== 2) throw new Error(`Expected ${from} once in ${where}`);
  return text.replace(from, () => to);
};

const minify = (file, text) => {
  const { code, errors } = minifySync(file, text, { sourcemap: false });
  if (errors.length) throw new Error(`${file}: ${errors[0].message}`);
  return code;
};

await build();
await write('js/shared.js', await joinApp());

// The pages' comments, except the slot. React needs the ones it leaves in the home page, so
// this comes before that is drawn in.
for (const file of [...PAGES, 'desktop.html', 'mobile.html']) {
  const text = await read(file);
  await write(file, text.replace(/^[ \t]*<!--(?!home-->)[\s\S]*?-->[ \t]*\n/gm, '').replace(/<!--(?!home-->)[\s\S]*?-->/g, ''));
}

// The home page.
await build({
  logLevel: 'warn',
  build: { ssr: 'src/prerender.jsx', outDir: scratch, emptyOutDir: true, copyPublicDir: false }
});
const { render } = await import(pathToFileURL(resolve(scratch, 'prerender.js')));
await rm(scratch, { recursive: true, force: true });
await write('index.html', swap(await read('index.html'), SLOT, render(), 'index.html'));

// Scripts and styles. Comments that start with ! are licence notices and stay. The styles
// lose nothing but comments and indentation: a real minifier may drop the first of two
// values for one property, and those are fallbacks for older browsers.
for (const file of await files('js', '.js')) {
  const text = await read(file);
  await write(file, [...text.match(/\/\*![\s\S]*?\*\//g) ?? [], minify(file, text)].join('\n'));
}
for (const file of await files('css', '.css')) {
  const text = await read(file);
  await write(file, text.replace(/\/\*(?!!)[\s\S]*?\*\//g, '').replace(/^\s+/gm, ''));
}

// The hand's pictures carry a stamp of their contents, so new ones are never hidden by a copy
// the browser has kept.
const HAND = 'img/hand-poses.webp';
const stamp = createHash('sha256').update(await readFile(resolve('dist', HAND))).digest('hex').slice(0, 8);
await write('js/shared.js', swap(await read('js/shared.js'), HAND, `${HAND}?v=${stamp}`, 'shared.js'));

// The release. The number typed in the pages stays in front, for people to read.
const assets = await files('assets', '');
const parts = [...PAGES, ...await files('js', '.js'), ...await files('css', '.css'), ...assets, SIGN_IN_ART, 'sw.js'];
const hash = createHash('sha256');
for (const file of parts) hash.update(file).update(await readFile(resolve('dist', file)));
const typed = /shared\.js\?v=([\w-]+)/.exec(await read('index.html'))[1];
const release = `${typed}.${hash.digest('hex').slice(0, 4)}`;

const kept = new Set(['/', '/privacy.html', '/terms.html', `/${SIGN_IN_ART}`, ...assets.map(f => `/${f}`)]);
for (const file of PAGES) {
  const html = (await read(file)).replaceAll(typed, release);
  if (!html.includes(release)) throw new Error(`${file} carries another version than index.html`);
  for (const [, path] of html.matchAll(/(?:src|href)="\/?((?:js|css)\/[^"]+)"/g)) kept.add(`/${path}`);
  await write(file, html);
}
let worker = await read('sw.js');
worker = swap(worker, "const RELEASE = '';", `const RELEASE = '${release}';`, 'sw.js');
worker = swap(worker, 'const FILES = [];', `const FILES = ${JSON.stringify([...kept])};`, 'sw.js');
await write('sw.js', minify('sw.js', worker));

// The developer panel reads the glove's commands from the firmware itself.
const firmware = 'firmware/ContactTest-Final/ContactTest-Final.ino';
await cp(firmware, resolve('dist', firmware));

// The sitemap. A page is as new as the last commit to what is in it.
const SOURCES = { '/': ['index.html', 'src'], '/privacy.html': ['public/privacy.html'], '/terms.html': ['public/terms.html'] };
let sitemap = await read('sitemap.xml');
for (const [path, from] of Object.entries(SOURCES)) {
  const date = execFileSync('git', ['log', '-1', '--format=%cs', '--', ...from], { encoding: 'utf8' }).trim();
  const entry = new RegExp(`(<loc>https://neurovatech\\.me${path}</loc>\\s*<lastmod>)[^<]*`);
  if (!date || !entry.test(sitemap)) throw new Error(`No date for ${path} in sitemap.xml`);
  sitemap = sitemap.replace(entry, `$1${date}`);
}
await write('sitemap.xml', sitemap);

console.log(`Release ${release}, ${kept.size} files kept for offline use`);
