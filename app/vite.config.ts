import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import pkg from './package.json' with { type: 'json' };

// mode 'native' — сборка для Android-приложения (Capacitor): без service worker, в app/dist
export default defineConfig(({ mode }) => ({
  base: './',
  define: { __APP_VERSION__: JSON.stringify(pkg.version) },
  build: { outDir: mode === 'native' ? 'dist' : '../pwa', emptyOutDir: true },
  plugins: [
    react(),
    mode !== 'native' && VitePWA({
      registerType: 'prompt',
      includeAssets: ['favicon.png', 'logo.png', 'icon-192.png', 'icon-512.png', 'icon-maskable.png'],
      manifest: {
        name: 'ScrapOperator — расчёт плавки',
        short_name: 'ScrapOperator',
        description: 'Расчёт шихты, ферросплавов и баланса плавки',
        lang: 'ru',
        start_url: './',
        scope: './',
        display: 'standalone',
        background_color: '#0f1318',
        theme_color: '#0f1318',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icon-maskable.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      // ocr/ — движок и словари распознавания (≈11 МБ) кэшируются целиком, чтобы работать без сети
      workbox: { globPatterns: ['**/*.{js,css,html,svg,png,wasm,traineddata}'], maximumFileSizeToCacheInBytes: 4 * 1024 * 1024 },
    }),
  ],
}));
