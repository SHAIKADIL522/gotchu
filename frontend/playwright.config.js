const { defineConfig } = require('@playwright/test');
const backend = { PORT: '4911', MOCK_TMS: 'true', DATABASE_URL: '', ADMIN_TOKEN: 'e2e', PHONE_HASH_KEY: 'e'.repeat(32) };
module.exports = defineConfig({
  testDir: 'tests', workers: 1,
  use: { baseURL: 'http://localhost:3111', launchOptions: process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH, args: ['--no-sandbox'] } : {} },
  webServer: [
    { command: 'node src/app.js', cwd: '../server', env: backend, url: 'http://localhost:4911/health' },
    { command: 'npm run build && npm start -- -p 3111', env: { BACKEND_URL: 'http://localhost:4911' }, url: 'http://localhost:3111/dashboard', timeout: 180000 },
  ],
});
