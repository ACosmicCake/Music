import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';
import { alphaTab } from '@coderline/alphatab-vite';
import contentIndex from './scripts/content-index.mjs';
import { execSync } from 'node:child_process';

// the web build's version, shown beside Today → Check for updates: the build date and commit
const commit = process.env.GITHUB_SHA || (() => { try { return execSync('git rev-parse HEAD', { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim(); } catch (e) { return ''; } })();

// BASE_PATH lets the GitHub Pages build live under /<repo>/; locally it is '/'.
export default defineConfig({
  base: process.env.BASE_PATH || '/',
  build: { target: 'es2020' },
  define: {
    'import.meta.env.WW_BUILT': JSON.stringify(new Date().toISOString()),
    'import.meta.env.WW_COMMIT': JSON.stringify(commit),
    'import.meta.env.WW_REPO': JSON.stringify(process.env.GITHUB_REPOSITORY || 'acosmiccake/music')
  },
  worker: { format: 'es' },
  plugins: [
    contentIndex(),
    // the Library's score reader: bundles alphaTab's worker and audio worklet, and copies its music font
    // (font/) and sound font (soundfont/) next to the app
    alphaTab(),
    VitePWA({
      registerType: 'prompt',
      includeAssets: ['icons/icon.svg', 'icons/apple-touch-icon.png', 'samples/LICENSES.md'], // the sound credits, linked from Train → Display
      manifest: {
        name: 'World Woodshed',
        short_name: 'Woodshed',
        description: 'Practice guitar, ear training, rhythm and world music with a daily routine that adapts to you.',
        theme_color: '#18201c',
        background_color: '#eef0ea',
        display: 'standalone',
        orientation: 'any',
        start_url: '.',
        scope: '.',
        categories: ['music', 'education'],
        icons: [
          { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icons/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' }
        ],
        shortcuts: [
          { name: 'Today', url: '.#today' },
          { name: 'On the go', url: '.#go' },
          { name: 'Transcribe', url: '.#transcribe' }
        ]
      },
      workbox: {
        globPatterns: ['**/*.{js,mjs,css,html,svg,png,woff2}'],
        maximumFileSizeToCacheInBytes: 3 * 1024 * 1024, // pdf.js's worker (the Library's PDF reader), so PDFs open offline
        // The score reader (alphaTab, its worker and audio worklet, music font and sound font) is about 7 MB:
        // kept the first time a score is opened rather than installed with the app.
        globIgnores: ['**/alphaTab.*', '**/alphaTab-*', '**/scoreview-*', 'font/**', 'soundfont/**'],
        navigateFallback: 'index.html',
        cleanupOutdatedCaches: true,
        // Instrument samples are too big to install with the app: each is kept the first time it is
        // fetched (when the instrument first plays, or from Train → Display → Download all sounds).
        // The cache name matches SAMPLE_CACHE in src/samples.js.
        runtimeCaching: [{
          urlPattern: /\/(assets\/(alphaTab[.-]|scoreview-)|font\/Bravura|soundfont\/)/,
          handler: 'CacheFirst',
          options: { cacheName: 'ww-score', expiration: { maxEntries: 30 }, cacheableResponse: { statuses: [200] } }
        }, {
          // Guided score study's starter songs
          urlPattern: /\/scores\/.+\.musicxml$/,
          handler: 'CacheFirst',
          options: { cacheName: 'ww-scores', cacheableResponse: { statuses: [200] } }
        }, {
          urlPattern: /\/samples\/.+\.mp3$/,
          handler: 'CacheFirst',
          options: { cacheName: 'ww-samples', cacheableResponse: { statuses: [200] } }
        }]
      }
    })
  ]
});
