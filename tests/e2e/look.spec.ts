import { expect, test } from '@playwright/test'
import { fakeAuth, logIn } from './fake-auth'
import { problems } from './problems'

for (const [width, height] of [[360, 740], [390, 844], [1280, 800]] as const) {
  test(`внешний вид на ${width} px`, async ({ page }) => {
    await page.setViewportSize({ width, height })
    await fakeAuth(page)
    const check = async (name: string, fullPage = false) => {
      expect(await problems(page), name).toEqual([])
      await page.screenshot({ path: `test-results/look/${name}-${width}.png`, fullPage })
    }
    await page.goto('/')
    await page.getByLabel('Почта').waitFor()
    await check('login')
    await page.getByRole('button', { name: 'Войти по письму' }).click()
    await check('login-email')
    await logIn(page)
    await check('home')
    await page.goto('/#/settings')
    await page.getByLabel('Новый пароль').waitFor()
    await check('settings')
    await page.goto('/#/gallery')
    await expect(page.getByRole('heading', { name: 'Декабрь' })).toBeVisible()
    await check('gallery')
    await check('gallery-full', true)
    await page.getByRole('button', { name: 'Отменить заказ' }).click()
    await expect(page.getByRole('dialog')).toContainText('Ночник-кролик')
    await check('dialog')
    await page.keyboard.press('Escape')
    await expect(page.getByRole('dialog')).toHaveCount(0)
  })
}

test('шрифт Onest и иконка подключены', async ({ page, request }) => {
  await fakeAuth(page)
  await page.goto('/')
  await page.getByLabel('Почта').waitFor()
  expect(await page.evaluate(() => document.fonts.load('700 28px "Onest Variable"', 'Байер').then((f) => f.length))).toBeGreaterThan(0)
  const manifest = await (await request.get('/manifest.webmanifest')).json()
  expect(manifest.icons.map((i: { purpose: string }) => i.purpose).sort()).toEqual(['any', 'any', 'maskable'])
  for (const src of [...manifest.icons.map((i: { src: string }) => i.src), 'icons/apple-touch-icon.png', 'icons/favicon.svg']) {
    const response = await request.get(`/${src}`)
    expect(response.headers()['content-type'], src).toMatch(/^image\//)
  }
})
