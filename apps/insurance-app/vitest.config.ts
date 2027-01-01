import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./', import.meta.url)),
    },
  },
  test: {
    environment: 'node',
    include: ['**/*.test.ts'],
    exclude: ['node_modules/**', '.next/**'],
    // DB のテストは実ファイルの SQLite を作り直して移行を通す。CI のディスクが遅いと標準の5秒を超える
    testTimeout: 30_000,
  },
});
