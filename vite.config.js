import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// index.html is the only page built here. Everything in public/ is copied to the site
// untouched, at the same address it has always had.
export default defineConfig({
  plugins: [react()],
  server: { host: '127.0.0.1' },
  preview: { host: '127.0.0.1' }
});
