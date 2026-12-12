const { defineConfig } = require('@playwright/test');

const localURL = 'http://127.0.0.1:4173';
const baseURL = process.env.BASE_URL || localURL;

module.exports = defineConfig({
  testDir: './tests',
  timeout: 60_000,
  forbidOnly: Boolean(process.env.CI),
  workers: 1,
  reporter: [
    ['list'],
    ['html', { open: 'never' }],
  ],
  use: {
    baseURL,
    browserName: 'chromium',
    trace: 'retain-on-failure',
  },
  webServer: process.env.BASE_URL ? undefined : {
    command: 'python3 -m http.server 4173 --bind 127.0.0.1',
    url: localURL,
  },
});
