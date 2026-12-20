import fs from 'fs';
import os from 'os';
import path from 'path';
import { afterAll, vi } from 'vitest';
import { cookieJar } from './helpers/cookie-jar';

/**
 * Każdy plik testowy dostaje własny, pusty katalog roboczy, więc lokalna
 * baza JSON (data/) jest tworzona od zera z danych demo i nigdy nie dotyka
 * prawdziwych danych projektu. MongoDB jest wyłączone.
 */
const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'volley-test-'));
vi.spyOn(process, 'cwd').mockReturnValue(tmpRoot);

delete process.env.MONGODB_URI;
process.env.JWT_SECRET = 'test-secret';
process.env.SUPERADMIN_EMAIL = 'root@test.local';
process.env.SUPERADMIN_PASSWORD = 'super-secret-pass';

// Trasy API czytają sesję przez cookies() z next/headers — w testach
// podstawiamy prosty słoik ciasteczek sterowany przez helpers/api.ts.
vi.mock('next/headers', () => ({
  cookies: () => ({
    get: (name: string) => (cookieJar.has(name) ? { name, value: cookieJar.get(name)! } : undefined),
    has: (name: string) => cookieJar.has(name),
  }),
}));

afterAll(() => {
  fs.rmSync(tmpRoot, { recursive: true, force: true });
});
