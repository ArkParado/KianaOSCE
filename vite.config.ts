import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';

const base = process.env.VITE_BASE_PATH || '/';

export default defineConfig({
  base,
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['favicon.png', 'apple-touch-icon.png', 'icon-512.png'],
      manifest: {
        name: 'KianaOSCE',
        short_name: 'KianaOSCE',
        description: 'KianaOSCE — Ứng dụng ôn thi chạy trạm Offline & Thi đấu Online',
        start_url: base,
        scope: base,
        theme_color: '#b91c1c',
        background_color: '#fffdf9',
        display: 'standalone',
        lang: 'vi',
        icons: [
          {
            src: 'favicon.png',
            sizes: '64x64',
            type: 'image/png',
          },
          {
            src: 'apple-touch-icon.png',
            sizes: '192x192',
            type: 'image/png',
            purpose: 'any',
          },
          {
            src: 'icon-512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'any maskable',
          },
        ],
      },
      workbox: {
        maximumFileSizeToCacheInBytes: 15 * 1024 * 1024,
        globPatterns: ['**/*.{js,css,html,svg,png,jpg,webp,gif,ico,woff2}'],
        globIgnores: [
          'clawd-gifs/**',
          'assets/vendor-excalidraw*.js',
          'assets/*Diagram-*.js',
          'assets/subset-shared*.js',
          'assets/percentages-*.js',
          'assets/cytoscape*.js',
          'assets/cynefin*.js',
          'assets/katex-*.js',
          'assets/cose-bilkent-*.js',
          'assets/swimlanes-*.js',
          'assets/pica-*.js',
          'assets/image-blob-reduce*.js',
          'assets/??-??-*.js',
        ],
        runtimeCaching: [
          {
            urlPattern: /clawd-gifs\/.*\.gif$/i,
            handler: 'CacheFirst',
            options: {
              cacheName: 'clawd-gifs-cache',
              expiration: {
                maxEntries: 120,
                maxAgeSeconds: 7 * 24 * 60 * 60,
              },
              cacheableResponse: {
                statuses: [0, 200],
              },
            },
          },
          {
            urlPattern: /assets\/.*\.js$/i,
            handler: 'CacheFirst',
            options: {
              cacheName: 'lazy-js-chunks-cache',
              expiration: {
                maxEntries: 80,
                maxAgeSeconds: 14 * 24 * 60 * 60,
              },
              cacheableResponse: {
                statuses: [0, 200],
              },
            },
          },
        ],
      },
    }),
  ],
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (
            id.includes('node_modules/@excalidraw') ||
            id.includes('node_modules/roughjs') ||
            id.includes('node_modules/perfect-freehand')
          ) {
            return 'vendor-excalidraw';
          }
          if (id.includes('node_modules/dexie')) return 'vendor-dexie';
          if (id.includes('node_modules/lucide-react')) return 'vendor-icons';
          if (id.includes('node_modules/@material/web')) return 'vendor-md3';
        },
      },
    },
  },
  define: {
    'process.env.IS_PREACT': JSON.stringify('false'),
  },
  test: {
    environment: 'jsdom',
    globals: true,
  },
});
