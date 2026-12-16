import { defineConfig } from '@playwright/test';

const api = 'http://localhost:8787';
const baseURL = 'http://localhost:4321';
process.env.KIROTHON_ENSAYO = '1';

export default defineConfig({
  testDir: './e2e',
  testMatch: 'kirothon-ensayo.spec.ts',
  timeout: 60000,
  use: { baseURL, locale: 'es-CO' },
  webServer: [
    {
      command: 'npm run kirothon:local',
      url: api,
      env: { STAFF_KEY: 'ensayo-local', KIROTHON_FILE: `/tmp/kirothon-ensayo-${crypto.randomUUID()}.json` },
    },
    {
      command: 'npm run build && npx astro preview --host localhost --port 4321',
      url: baseURL,
      timeout: 180000,
      env: { PUBLIC_KIROTHON_FORM_URL: api, ASTRO_PREVIEW_BACKGROUND: '0' },
    },
  ],
});
