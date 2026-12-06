import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    // The API runs on :4000; proxying keeps the session cookie same-origin.
    proxy: { '/api': 'http://localhost:4000' },
  },
});
