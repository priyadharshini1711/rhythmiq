import react from '@vitejs/plugin-react';
import { defineConfig, loadEnv, type Plugin } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

/** Logic.js is a plain script for Apps Script; this gives the browser build an ES module export of the same file. */
function sharedLogic(): Plugin {
  return {
    name: 'rhythmiq-shared-logic',
    enforce: 'pre',
    transform(code, id) {
      if (id.split('?')[0].endsWith('apps-script/Logic.js')) return { code: `${code}\nexport default Logic;`, map: null };
      return null;
    }
  };
}

/** Production builds get a Content-Security-Policy. Vite's dev server needs inline scripts, so it is skipped there. */
function csp(extraConnect: string): Plugin {
  const policy = [
    "default-src 'self'",
    "script-src 'self' https://accounts.google.com/gsi/client",
    "style-src 'self' 'unsafe-inline' https://accounts.google.com/gsi/style",
    "img-src 'self' data:",
    "font-src 'self' data:",
    `connect-src 'self' https://script.google.com https://script.googleusercontent.com https://accounts.google.com/gsi/ ${extraConnect}`.trim(),
    'frame-src https://accounts.google.com/gsi/',
    "base-uri 'self'",
    "form-action 'none'"
  ].join('; ');
  return {
    name: 'rhythmiq-csp',
    apply: 'build',
    transformIndexHtml: () => [{ tag: 'meta', attrs: { 'http-equiv': 'Content-Security-Policy', content: policy }, injectTo: 'head-prepend' }]
  };
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), 'VITE_');
  return {
    base: env.VITE_BASE_PATH || './',
    server: { port: 5173, host: '127.0.0.1' },
    preview: { port: 4173, host: '127.0.0.1' },
    build: { target: 'es2019', chunkSizeWarningLimit: 900 },
    plugins: [
      sharedLogic(),
      react(),
      csp(env.VITE_EXTRA_CONNECT_SRC || ''),
      VitePWA({
        registerType: 'autoUpdate',
        includeAssets: ['icons/*.png', 'icons/*.svg'],
        manifest: {
          id: './',
          name: 'Rhythmiq',
          short_name: 'Rhythmiq',
          description: 'Your personal operating system for routines, money and health.',
          start_url: './',
          scope: './',
          display: 'standalone',
          orientation: 'any',
          background_color: '#0e0a20',
          theme_color: '#7c3aed',
          categories: ['productivity'],
          icons: [
            { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
            { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
            { src: 'icons/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' }
          ],
          shortcuts: [
            { name: 'Today', url: './#/', icons: [{ src: 'icons/icon-192.png', sizes: '192x192' }] },
            { name: 'Money', url: './#/money', icons: [{ src: 'icons/icon-192.png', sizes: '192x192' }] },
            { name: 'Health', url: './#/health', icons: [{ src: 'icons/icon-192.png', sizes: '192x192' }] }
          ]
        },
        workbox: {
          globPatterns: ['**/*.{js,css,html,png,svg,woff2}'],
          navigateFallback: 'index.html',
          // API traffic must never come from a cache; the app's own store decides what is confirmed.
          runtimeCaching: []
        }
      })
    ]
  };
});
