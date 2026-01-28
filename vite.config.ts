import path from 'path';
import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, '.', '');
  const frontendPort = parseInt(env.VITE_PORT || '4000', 10);
  return {
    server: {
      port: frontendPort,
      host: '0.0.0.0',
    },
    plugins: [
      react(),
    ],
    define: {
      'import.meta.env.VITE_API_BASE_URL': JSON.stringify(env.VITE_API_BASE_URL || 'http://localhost:4001')
    },
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
        buffer: 'buffer',
      }
    },
    optimizeDeps: {
      include: ['buffer'],
    },
  };
});
