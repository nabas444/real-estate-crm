import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// The dev server proxies API + upload requests to the Express backend on :4001,
// so the browser can use same-origin relative URLs like /api/... and /uploads/...
export default defineConfig({
  clearScreen: false,
  plugins: [react()],
  server: {
    host: true,
    port: 5174,
    proxy: {
      '/api': { target: 'http://localhost:4001', changeOrigin: true },
      '/uploads': { target: 'http://localhost:4001', changeOrigin: true },
    },
  },
  build: {
    target: 'es2020',
    cssCodeSplit: true,
    rollupOptions: {
      output: {
        manualChunks: {
          'react-vendor': ['react', 'react-dom', 'react-router-dom', 'react-helmet-async'],
          'map-vendor': ['leaflet'],
          'sentry-vendor': ['@sentry/react'],
        },
      },
    },
    chunkSizeWarningLimit: 600,
  },
});
