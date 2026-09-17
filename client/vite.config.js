import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// The dev server proxies API + upload requests to the Express backend on :4000,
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
});
