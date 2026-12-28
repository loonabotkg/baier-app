import { defineConfig } from '@playwright/test'

export default defineConfig({
  testDir: 'tests/e2e',
  fullyParallel: true,
  use: {
    baseURL: 'http://localhost:4173',
    channel: 'chrome', // уже установленный Chrome, отдельный браузер не скачивается
    // Сразу после запуска Chrome иногда переставал рисовать кадры, и первые проверки застывали. Без видеокарты рисует процессор.
    launchOptions: { args: ['--disable-gpu'] },
    viewport: { width: 360, height: 740 },
    locale: 'ru-RU',
  },
  webServer: {
    command: 'npm run preview -- --port 4173 --strictPort',
    url: 'http://localhost:4173',
    reuseExistingServer: false,
  },
})
