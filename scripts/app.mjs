// Joins the files in src/app into one ordinary script. The page loads it as /js/shared.js,
// after Firebase and at the same address it has always had.
import { resolve } from 'node:path';
import { build } from 'vite';

export const APP = resolve(import.meta.dirname, '../src/app');

/** The script's text. */
export async function joinApp() {
  const { output } = await build({
    configFile: false,
    logLevel: 'warn',
    publicDir: false,
    build: {
      write: false,
      minify: false,
      target: 'esnext',
      rollupOptions: { input: resolve(APP, 'main.js'), output: { format: 'iife', entryFileNames: 'shared.js' } }
    }
  });
  if (output.length !== 1) throw new Error(`src/app came out as ${output.length} files`);
  return output[0].code;
}
