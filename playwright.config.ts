import { defineConfig, devices } from '@playwright/test';

const PORT = 3100;
const isCI = Boolean(process.env.CI);

/**
 * Testy E2E uruchamiają aplikację na osobnym porcie i na osobnym katalogu
 * danych (.e2e-data), który jest czyszczony przy starcie serwera —
 * dzięki temu zawsze startują z tych samych danych demo.
 */
export default defineConfig({
  testDir: 'tests/e2e',
  fullyParallel: false,
  workers: 1,
  retries: isCI ? 1 : 0,
  reporter: isCI ? [['github'], ['html', { open: 'never' }]] : 'list',
  timeout: 60_000,
  use: {
    baseURL: `http://localhost:${PORT}`,
    trace: 'retain-on-failure',
  },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'] } },
    { name: 'mobile', use: { ...devices['Pixel 7'] } },
  ],
  webServer: {
    // Czyści dane E2E przed startem serwera, potem uruchamia aplikację
    command: `node -e "require('fs').rmSync('.e2e-data',{recursive:true,force:true})" && ${
      isCI ? `npm run start -- -p ${PORT}` : `npm run dev -- -p ${PORT}`
    }`,
    url: `http://localhost:${PORT}/portal`,
    reuseExistingServer: false,
    timeout: 180_000,
    env: {
      VOLLEY_DATA_DIR: '.e2e-data',
      MONGODB_URI: '',
      JWT_SECRET: 'e2e-secret',
      SUPERADMIN_EMAIL: 'root@e2e.local',
      SUPERADMIN_PASSWORD: 'e2e-super-pass',
    },
  },
});
