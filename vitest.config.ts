import path from 'path';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: {
    alias: { '@': path.resolve(__dirname, 'src') },
  },
  test: {
    environment: 'node',
    include: ['tests/unit/**/*.test.ts', 'tests/integration/**/*.test.ts'],
    setupFiles: ['tests/setup.ts'],
    coverage: {
      provider: 'v8',
      include: ['src/lib/**/*.ts', 'src/middleware.ts', 'src/app/api/**/*.ts'],
      exclude: ['src/lib/seed-data.ts', 'src/lib/court.ts', 'src/lib/ocr.ts', 'src/lib/mongodb.ts'],
      reporter: ['text-summary', 'html'],
    },
  },
});
