import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import { loadEnv, type Plugin } from 'vite';
import { problemaUrlApi } from './src/shared/api/url-api-compilacion';

/** Detiene la compilación de producción si la web quedaría sin una dirección válida de la API. */
function exigirUrlApi(): Plugin {
  return {
    name: 'gafer-exigir-url-api',
    apply: 'build',
    config(_config, { mode }) {
      if (mode !== 'production') return;
      const url = loadEnv(mode, __dirname, 'VITE_').VITE_API_URL as string | undefined;
      const problema = problemaUrlApi({ url, enVercel: Boolean(process.env.VERCEL) });
      if (!problema) return;
      const error = new Error(problema);
      error.stack = problema; // Vite imprime la pila: sin ella el motivo queda a la vista en el registro de Vercel.
      throw error;
    },
  };
}

export default defineConfig({
  plugins: [react(), exigirUrlApi()],
  // @gafer/contracts se compila a CommonJS: sin esto Vite no resuelve sus exports con nombre (esquemas zod) en el navegador.
  optimizeDeps: {
    include: ['@gafer/contracts'],
  },
  build: {
    commonjsOptions: {
      include: [/packages\/contracts\/dist/, /node_modules/],
    },
  },
  server: {
    proxy: {
      '/api': {
        target: process.env.VITE_API_URL || 'http://localhost:3000',
        changeOrigin: true,
      },
    },
  },
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: './src/test-setup.ts',
  },
});
