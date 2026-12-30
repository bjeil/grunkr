import { resolve } from 'node:path';
import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  define: {
    __BUILD_TIME__: JSON.stringify('2026-12-30T12:00:00.000Z'),
    __GIT_SHA__: JSON.stringify('test')
  },
  resolve: {
    alias: {
      'virtual:pwa-register': resolve(__dirname, 'tests/pwa-register-stub.ts')
    }
  },
  test: {
    environment: 'jsdom',
    setupFiles: ['tests/setup.ts'],
    globals: false
  }
});
