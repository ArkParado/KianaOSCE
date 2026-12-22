import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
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
        globPatterns: ['**/*.{js,css,html,svg,png,jpg,webp,ico,woff2}'],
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
