import { expect, test, type Page } from '@playwright/test'
import { fakeAuth, logIn } from './fake-auth'
import { problems } from './problems'

const field = (page: Page, label: string) => page.getByLabel(label, { exact: true })
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const dialog = (page: Page) => page.getByRole('dialog')

async function start(page: Page) {
  await fakeAuth(page)
  await logIn(page)
}
/** Заказ из плана: 12 × 300 = 3 600, себестоимость 1 950. */
async function buy(page: Page, client = 'Айгуль', orderNo = '1') {
  await page.goto('/#/add')
  await field(page, 'Название').fill('Ночник-кролик')
  await field(page, 'Количество').fill('12')
  await field(page, 'Цена за штуку, ¥').fill('12,50')
  await field(page, 'Клиент').fill(client)
  await field(page, 'Цена за штуку, сом').fill('300')
  await field(page, 'Номер заказа').fill(orderNo)
  await field(page, 'Курс, сом за ¥1').fill('12,5')
  await field(page, 'Доставка в Китае, ¥').fill('6')
  await button(page, 'Сохранить заказ').click()
  await expect(page.getByRole('heading', { name: `Заказ: ${client}` })).toBeVisible()
}
async function pay(page: Page, sum: string) {
  await button(page, 'Внести оплату').click()
  await field(page, 'Сумма, сом').fill(sum)
  await button(page, 'Записать').click()
  await expect(dialog(page)).toHaveCount(0)
}

test('цена 0 не сохраняется', async ({ page }) => {
  await start(page)
  await page.goto('/#/add')
  await field(page, 'Цена за штуку, сом').fill('0')
  await button(page, 'Сохранить заказ').click()
  await expect(page.getByText('Цена должна быть больше нуля')).toBeVisible()
})

test('клиент, пожелание с ценой, аванс, «Купил», выдача', async ({ page }) => {
  await start(page)
  await page.getByRole('link', { name: 'Клиенты' }).click()
  await button(page, 'Добавить клиента').click()
  await button(page, 'Сохранить').click()
  await expect(page.getByText('Введите имя')).toBeVisible()
  await field(page, 'Имя').fill('Айгуль')
  await field(page, 'Телефон или контакт').fill('+996 555 010 203')
  await button(page, 'Сохранить').click()
  await expect(page.getByRole('heading', { name: 'Айгуль' })).toBeVisible()

  await page.getByRole('link', { name: 'Пожелание' }).click()
  await expect(field(page, 'Клиент')).toHaveValue('Айгуль')
  await field(page, 'Что купить').fill('Ночник-кролик')
  await field(page, 'Цена клиенту за штуку, сом').fill('3600')
  await button(page, 'Сохранить').click()
  await page.locator('.card a').first().click()
  await pay(page, '2 000')
  await expect(page.locator('.row.marked')).toContainText('1 600 сом')
  await expect(page.getByRole('listitem').filter({ hasText: 'Аванс' })).toHaveClass('done')
  expect(await problems(page)).toEqual([])
  await page.screenshot({ path: 'test-results/look/order-advance-360.png', fullPage: true })
  // Аванс внесён: другому клиенту запись уже не передать
  await page.getByRole('link', { name: 'Изменить' }).click()
  await expect(page.getByText('Для клиента: Айгуль')).toBeVisible()
  await expect(button(page, 'Удалить')).toHaveCount(0)
  await button(page, 'Сохранить').click()

  await page.getByRole('link', { name: 'Купил' }).click()
  await expect(field(page, 'Цена за штуку, сом')).toHaveValue('3600')
  await expect(field(page, 'Предоплата, сом')).toHaveCount(0)
  await field(page, 'Цена за штуку, ¥').fill('100')
  await field(page, 'Курс, сом за ¥1').fill('12,5')
  await button(page, 'Сохранить заказ').click()
  await expect(page.locator('.money')).toContainText('2 350 сом')

  await button(page, 'Этап').click()
  await page.getByRole('radio', { name: 'Выдан' }).check()
  await expect(dialog(page)).toContainText('Клиент ещё должен 1 600 сом')
  expect(await problems(page)).toEqual([])
  await page.screenshot({ path: 'test-results/look/stage-360.png' })
  await button(page, 'Сохранить').click()
  await expect(page.getByText(/^Выдан \d/)).toBeVisible()
  await page.goto('/#/orders')
  await expect(button(page, 'В работе 1')).toBeVisible()
  await page.locator('.order-row').click()
  await pay(page, '1600')
  await expect(page.getByText('Оплачен полностью.')).toBeVisible()
  await page.goto('/#/orders?tab=done')
  await expect(page.locator('.order-row')).toContainText('оплачен')
})

test('возврат не больше полученного, ошибочная оплата удаляется', async ({ page }) => {
  await start(page)
  await buy(page)
  await pay(page, '1000')
  await button(page, 'Записать возврат').click()
  await field(page, 'Сумма, сом').fill('1001')
  await button(page, 'Записать').click()
  await expect(dialog(page)).toContainText('Получено только 1 000 сом')
  await field(page, 'Сумма, сом').fill('500')
  await button(page, 'Записать').click()
  await expect(page.locator('.row.marked')).toContainText('3 100 сом')
  await page.getByRole('button', { name: /^Возврат/ }).click()
  await dialog(page).getByRole('button', { name: 'Удалить' }).click()
  await expect(page.locator('.row.marked')).toContainText('2 600 сом')
})

test('отмена: оставить себе и списать', async ({ page }) => {
  await start(page)
  await buy(page)
  await pay(page, '1000')
  await button(page, 'Отменить заказ').click()
  expect(await problems(page)).toEqual([])
  await page.screenshot({ path: 'test-results/look/cancel-360.png' })
  await dialog(page).getByRole('button', { name: 'Отменить заказ' }).click()
  await expect(page.getByText('Оставлено себе: Ночник-кролик, 12 шт')).toBeVisible()
  await expect(page.locator('.row.marked')).toContainText('Вернуть клиенту')
  expect(await problems(page)).toEqual([])
  await page.screenshot({ path: 'test-results/look/cancelled-360.png', fullPage: true })
  await page.goto('/#/mine')
  await expect(page.locator('.card')).toHaveCount(1)

  await buy(page, 'Нурбек', '2')
  await button(page, 'Отменить заказ').click()
  await page.getByRole('radio', { name: 'Списать в убыток' }).check()
  await expect(dialog(page)).toContainText('1 950 сом')
  await dialog(page).getByRole('button', { name: 'Отменить заказ' }).click()
  await expect(page.getByText('Списано в убыток')).toBeVisible()
  await page.goto('/#/orders?tab=done')
  await expect(page.locator('.order-row')).toHaveCount(2)
  await expect(page.locator('.order-row').last()).toContainText('вернуть 1 000')
})

test('нет связи: оплата остаётся введённой', async ({ page }) => {
  await start(page)
  await buy(page)
  await page.route('**/rest/v1/rpc/**', (route) => route.abort())
  await button(page, 'Внести оплату').click()
  await field(page, 'Сумма, сом').fill('500')
  await button(page, 'Записать').click()
  await expect(page.getByRole('alert')).toContainText('Проверьте интернет')
  await expect(field(page, 'Сумма, сом')).toHaveValue('500')
})

for (const [width, height] of [[360, 740], [1280, 800]] as const) {
  test(`заказы и клиенты на ${width} px`, async ({ page }) => {
    await page.setViewportSize({ width, height })
    await start(page)
    const check = async (name: string) => {
      expect(await problems(page), name).toEqual([])
      await page.screenshot({ path: `test-results/look/${name}-${width}.png`, fullPage: true })
    }
    for (const [i, stage] of ['Аванс', 'Выкуплен', 'В пути', 'Готов к выдаче', 'Выдан'].entries()) {
      await buy(page, i < 2 ? 'Айгуль' : `Клиент с длинным именем ${i}`, String(i))
      await button(page, 'Этап').click()
      await page.getByRole('radio', { name: stage }).check()
      await button(page, 'Сохранить').click()
      await expect(dialog(page)).toHaveCount(0)
      if (i === 0) await pay(page, '2000')
      if (i === 2) await check('order')
    }
    await page.goto('/#/orders')
    await expect(page.locator('.order-row')).toHaveCount(5)
    await check('orders')
    await button(page, 'В пути 1').click()
    await expect(page.locator('.order-row')).toHaveCount(1)
    await page.goto('/#/clients')
    await expect(page.locator('.order-row')).toHaveCount(4)
    await check('clients')
    await page.getByRole('link', { name: /Айгуль/ }).click()
    await expect(page.getByText('5 200 сом')).toBeVisible()
    await check('client')
  })
}
