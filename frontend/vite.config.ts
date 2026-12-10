import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';

// The browser talks only to this dev server; /api is passed on to the Express back end.
// Set API_URL in frontend/.env.local when the back end is not on http://127.0.0.1:5000.
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, '.', '');
  return {
    plugins: [react()],
    server: {
      port: 8080,
      host: '127.0.0.1',
      proxy: { '/api': { target: env.API_URL || 'http://127.0.0.1:5000', changeOrigin: true } },
    },
  };
});
