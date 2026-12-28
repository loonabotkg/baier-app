import { readdirSync, readFileSync } from 'node:fs'
import { expect, test } from 'vitest'

test('цвета заданы только в tokens.css', () => {
  const files = readdirSync('src', { recursive: true, encoding: 'utf8' })
    .filter((name) => /\.(tsx?|css)$/.test(name) && !name.endsWith('tokens.css'))
  expect(files.length).toBeGreaterThan(5)
  const found = files.filter((name) => /#[0-9a-f]{3,8}\b|\b(rgb|hsl|oklch)a?\(/i.test(readFileSync(`src/${name}`, 'utf8')))
  expect(found).toEqual([])
})
