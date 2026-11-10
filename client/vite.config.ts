import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    // Same origin in development: the session cookie and the email tracking pixel both go through here.
    proxy: {
      '/api': 'http://localhost:4000',
      '/t/o': 'http://localhost:4000',
    },
  },
});
