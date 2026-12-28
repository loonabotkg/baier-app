import { expect, test, type Page } from '@playwright/test'
import { fakeAuth, logIn } from './fake-auth'

/** Прокрутка вбок, обрезанный текст, мелкие кнопки и мелкий текст. */
async function problems(page: Page) {
  await page.evaluate(() => document.fonts.ready)
  return page.evaluate(() => {
    const found: string[] = []
    const root = document.documentElement
    for (const el of document.querySelectorAll('.tabs')) if (el.scrollWidth > el.clientWidth) found.push('вкладки не помещаются')
    if (root.scrollWidth > root.clientWidth) found.push(`прокрутка вбок: ${root.scrollWidth}`)
    for (const el of document.querySelectorAll<HTMLElement>('body *')) {
      const box = el.getBoundingClientRect()
      if (!box.width || !box.height || el.closest('svg') || el.closest('.visually-hidden')) continue
      const name = `${el.tagName} «${(el.textContent ?? '').trim().slice(0, 30)}»`
      const style = getComputedStyle(el)
      const ownText = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent?.trim())
      if (box.right > root.clientWidth + 1 || box.left < -1) found.push(`за краем: ${name}`)
      if (ownText && style.display !== 'inline' && el.scrollWidth > el.clientWidth + 1) found.push(`обрезан: ${name}`)
      if (ownText && parseFloat(style.fontSize) < 13) found.push(`мелкий текст: ${name}`)
      if (el.matches('button, a, input') && box.height < 44) found.push(`низкая кнопка ${box.height}: ${name}`)
      if (el.matches('input, textarea') && parseFloat(style.fontSize) < 16) found.push(`мелкое поле: ${name}`)
    }
    return found
  })
}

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
