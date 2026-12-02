import { defineConfig, type Plugin } from 'vite';

// Files in public/ that the offline cache keeps as well as the built ones.
const PUBLIC_FILES = ['manifest.webmanifest', 'icon.svg'];

/**
 * Writes sw.js: a small service worker that keeps every built file so the app opens
 * with no connection. The cache name changes whenever any file changes.
 */
function offline(): Plugin {
  return {
    name: 'commonplace-offline',
    apply: 'build',
    generateBundle(_options, bundle) {
      const files = [...Object.keys(bundle), ...PUBLIC_FILES].sort();
      let h = 0;
      for (const ch of files.join('|')) h = (Math.imul(31, h) + ch.charCodeAt(0)) | 0;
      const cache = `commonplace-${(h >>> 0).toString(36)}`;
      const source = `// Generated at build time (vite.config.ts).
const CACHE = ${JSON.stringify(cache)};
const FILES = ${JSON.stringify(files.map((f) => './' + f))};
self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(['./', ...FILES])).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('commonplace-') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});
self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return;
  e.respondWith(
    caches.match(req, { ignoreSearch: req.mode === 'navigate' }).then((hit) => hit || fetch(req)),
  );
});
`;
      this.emitFile({ type: 'asset', fileName: 'sw.js', source });
    },
  };
}

// Relative paths so the built pages work from any folder: GitHub Pages, the
// Android wrapper's bundled assets, or the Windows wrapper.
export default defineConfig({
  base: './',
  server: { host: true, port: 5173 },
  plugins: [offline()],
  // When this copy was built, shown in Settings so you can tell which version a device has.
  define: { __BUILD__: JSON.stringify(new Date().toISOString()) },
  build: {
    rollupOptions: {
      input: {
        app: 'index.html',
        styleguide: 'styleguide.html',
        pentest: 'pen-test.html',
      },
    },
  },
});
