import { expect, test, type Page } from '@playwright/test'
import { fakeAuth, logIn } from './fake-auth'
import { problems } from './problems'

const field = (page: Page, label: string) => page.getByLabel(label, { exact: true })
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })

async function buy(page: Page, name: string, client: string | null, orderNo: string, track: string) {
  await page.goto('/#/home')
  await page.goto(client ? '/#/add' : '/#/add?own')
  await field(page, 'Название').fill(name)
  await field(page, 'Цена за штуку, ¥').fill('12,50')
  if (client) {
    await field(page, 'Клиент').fill(client)
    await field(page, 'Цена за штуку, сом').fill('300')
  }
  await field(page, 'Номер заказа').fill(orderNo)
  await field(page, 'Курс, сом за ¥1').fill('12,5')
  await field(page, 'Трек-номера').fill(track)
  await button(page, client ? 'Сохранить заказ' : 'Сохранить покупку').click()
  await expect(page.getByRole('heading', { name: client ? `Заказ: ${client}` : 'Моя покупка' })).toBeVisible()
}

for (const [width, height] of [[360, 740], [1280, 800]] as const) {
  test(`общий поиск на ${width} px`, async ({ page }) => {
    await page.setViewportSize({ width, height })
    await fakeAuth(page)
    await logIn(page)
    await buy(page, 'Ночник-кролик', null, '1', 'SF111222')
    await buy(page, 'Ночник-луна', 'Айгуль', '2', 'YT333444')
    await page.goto('/#/orders')
    expect(await problems(page), 'orders').toEqual([])
    await page.screenshot({ path: `test-results/look/orders-search-${width}.png` })
    await page.goto('/#/home')
    await page.getByRole('link', { name: 'Поиск' }).click()
    const search = page.getByRole('searchbox', { name: 'Поиск' })
    await expect(search).toBeFocused()
    await search.pressSequentially('н')
    await page.waitForTimeout(400)
    await expect(page.locator('.card, .order-row')).toHaveCount(0)
    await search.pressSequentially('оч')
    await expect(button(page, 'Все 2')).toBeVisible()
    await expect(page.locator('.card')).toContainText('Ночник-кролик')
    await expect(page.locator('.order-row')).toContainText('Ночник-луна')
    expect(await problems(page), 'search').toEqual([])
    await page.screenshot({ path: `test-results/look/search-${width}.png`, fullPage: true })
    await button(page, 'Заказы 1').click()
    await expect(page.locator('.card')).toHaveCount(0)
    // Открыть и вернуться: запрос на месте
    await page.locator('.order-row').click()
    await expect(page.getByRole('heading', { name: 'Заказ: Айгуль' })).toBeVisible()
    await button(page, 'Назад').click()
    await expect(page.getByRole('searchbox', { name: 'Поиск' })).toHaveValue('ноч')
    await expect(page.locator('.order-row')).toHaveCount(1)
    await page.getByRole('searchbox', { name: 'Поиск' }).fill('yt 333')
    await expect(button(page, 'Все 1')).toBeVisible()
    await page.getByRole('searchbox', { name: 'Поиск' }).fill('айгуль')
    await expect(page.getByRole('heading', { name: 'Клиенты' })).toBeVisible()
    await page.getByRole('searchbox', { name: 'Поиск' }).fill('самокат')
    await expect(page.getByText('Ничего не нашлось.')).toBeVisible()
    expect(await problems(page), 'empty').toEqual([])
    await page.screenshot({ path: `test-results/look/search-empty-${width}.png` })
    await page.getByRole('link', { name: 'Добавить заказ' }).click()
    await expect(page.getByRole('heading', { name: 'Новая покупка' })).toBeVisible()
  })
}
