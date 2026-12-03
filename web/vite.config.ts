import { defineConfig } from 'vitest/config';

export default defineConfig({
  build: {
    outDir: '../server/static/dist',
    emptyOutDir: true,
    chunkSizeWarningLimit: 800,
    rollupOptions: {
      input: { index: 'index.html', phone: 'phone.html' },
    },
  },
  server: {
    proxy: {
      '/ws': { target: 'ws://127.0.0.1:8080', ws: true },
      '/api': 'http://127.0.0.1:8080',
      '/qr.png': 'http://127.0.0.1:8080',
    },
  },
  test: { globals: true, environment: 'node' },
});
