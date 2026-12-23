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
      includeAssets: ['favicon.svg'],
      manifest: {
        name: 'Ôn Thi Chạy Trạm',
        short_name: 'Chạy Trạm',
        description: 'Ứng dụng ôn thi chạy trạm offline',
        start_url: base,
        scope: base,
        theme_color: '#0f172a',
        background_color: '#f8fafc',
        display: 'standalone',
        lang: 'vi',
        icons: [
          {
            src: 'favicon.svg',
            sizes: 'any',
            type: 'image/svg+xml',
            purpose: 'any maskable',
          },
        ],
      },
      workbox: {
        maximumFileSizeToCacheInBytes: 15 * 1024 * 1024,
        globPatterns: ['**/*.{js,css,html,svg,png,jpg,webp,gif,ico,woff2}'],
        globIgnores: ['clawd-gifs/**'],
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
        ],
      },
    }),
  ],
  define: {
    'process.env.IS_PREACT': JSON.stringify('false'),
  },
  test: {
    environment: 'jsdom',
    globals: true,
  },
});
