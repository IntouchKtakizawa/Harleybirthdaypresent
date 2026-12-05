import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Served from https://intouchktakizawa.github.io/Harleybirthdaypresent/
export default defineConfig({
  base: '/Harleybirthdaypresent/',
  plugins: [react()],
  build: {
    target: 'es2022',
    chunkSizeWarningLimit: 2000,
  },
  server: { port: 5193 },
  preview: { port: 5194 },
});
