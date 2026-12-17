import { defineConfig } from 'vite';
import { resolve } from 'node:path';
export default defineConfig({
  server: { host: '0.0.0.0', allowedHosts: true },
  build: {
    rollupOptions: { input: { main: resolve('index.html'), legacy: resolve('legacy.html') } },
    chunkSizeWarningLimit: 2000,
  },
});
