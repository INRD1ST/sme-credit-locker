import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: {
    host: true,
    port: 5173,
  },
  preview: {
    host: true,
    port: 4173,
  },
  build: {
    // Recharts + React + icon set are intentionally bundled into the single app chunk
    // for this zero-backend demo; gzip size stays reasonable (~330 KB).
    chunkSizeWarningLimit: 1500,
  },
});
