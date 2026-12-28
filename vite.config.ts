import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  // Относительные пути: сайт работает и в подпапке GitHub Pages.
  base: './',
  plugins: [react()],
  // Временная база на медленном ноутбуке иногда отвечает дольше обычных 5 секунд.
  test: { include: ['tests/*.test.ts'], testTimeout: 20_000 },
})
