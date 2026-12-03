import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  return {
    plugins: [react(), tailwindcss()],
    server: {
      port: 5173,
      // In development, /api is proxied to the Express server so the browser
      // never needs to know the backend URL (and never sees any API key).
      proxy: {
        '/api': env.DEV_API_PROXY_TARGET || 'http://localhost:8787',
      },
    },
  };
});
