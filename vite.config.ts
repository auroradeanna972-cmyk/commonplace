import { defineConfig } from 'vite';

// Relative paths so the built pages work from any folder: a private link, the
// Android wrapper's bundled assets, or the Windows wrapper.
export default defineConfig({
  base: './',
  server: { host: true, port: 5173 },
  build: {
    rollupOptions: {
      input: {
        styleguide: 'index.html',
        pentest: 'pen-test.html',
      },
    },
  },
});
