import { expect, test, type Page } from '@playwright/test'
import { fakeAuth, logIn } from './fake-auth'
import { problems } from './problems'

const field = (page: Page, label: string) => page.getByLabel(label, { exact: true })
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const now = new Date()
const thisMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`
const lastMonth = new Date(now.getFullYear(), now.getMonth() - 1, 15, 12).toISOString().slice(0, 7)

/** 12 × 300 = 3 600, себестоимость 1 950, ожидаемое карго 450. */
async function buy(page: Page, client: string, orderNo: string) {
  await page.goto('/#/add')
  await field(page, 'Название').fill('Ночник-кролик')
  await field(page, 'Количество').fill('12')
  await field(page, 'Цена за штуку, ¥').fill('12,50')
  await field(page, 'Клиент').fill(client)
  await field(page, 'Цена за штуку, сом').fill('300')
  await page.getByText('Вес, карго, ссылка, заметка').click()
  await field(page, 'Вес штуки, г').fill('100')
  await field(page, 'Карго за 1 кг, сом').fill('375')
  await field(page, 'Номер заказа').fill(orderNo)
  await field(page, 'Курс, сом за ¥1').fill('12,5')
  await field(page, 'Доставка в Китае, ¥').fill('6')
  await button(page, 'Сохранить заказ').click()
  await expect(page.getByRole('heading', { name: `Заказ: ${client}` })).toBeVisible()
}

for (const [width, height] of [[360, 740], [1280, 800]] as const) {
  test(`главная, расходы и месяц на ${width} px`, async ({ page }) => {
    await page.setViewportSize({ width, height })
    await fakeAuth(page)
    await logIn(page)
    const check = async (name: string) => {
      expect(await problems(page), name).toEqual([])
      await page.screenshot({ path: `test-results/look/${name}-${width}.png`, fullPage: true })
    }
    await expect(page.locator('.month-profit .sum')).toHaveText('0 сом')
    await expect(page.getByText('Прибыль появится, когда выдадите первый заказ.')).toBeVisible()
    await check('home-empty')

    await buy(page, 'Айгуль', '1')
    await buy(page, 'Нурбек', '2')
    await button(page, 'Этап').click()
    await page.getByRole('radio', { name: 'Выдан' }).check()
    await button(page, 'Сохранить').click()
    // Расход из карточки заказа
    await page.getByRole('link', { name: 'Записать расход' }).click()
    await button(page, 'Сохранить').click()
    await expect(page.getByText('Введите сумму')).toBeVisible()
    await field(page, 'Сумма, сом').fill('100')
    await button(page, 'Такси').click()
    await check('expense')
    await button(page, 'Сохранить').click()
    await expect(page.locator('.money')).toContainText('1 100 сом')
    await check('order-expense')

    // Расход без заказа
    await page.goto('/#/home')
    await expect(page.locator('.month-profit')).toContainText('Прибыль примерно')
    await expect(page.locator('.month-profit .sum')).toHaveText('1 100 сом')
    await page.getByRole('link', { name: 'Записать расход' }).click()
    await field(page, 'Сумма, сом').fill('1500')
    await button(page, 'Сохранить').click()
    await expect(page.locator('.row.marked')).toContainText('1 600 сом')
    await check('expenses')

    await page.goto('/#/home')
    await expect(page.locator('.month-profit')).toContainText('Убыток примерно')
    await expect(page.locator('.month-profit .sum')).toHaveText('400 сом')
    await expect(page.locator('.order-row')).toHaveCount(2)
    await check('home-month')
    await button(page, 'Выкуплен 1').click()
    await expect(page.locator('.order-row')).toHaveCount(1)
    await page.getByRole('link', { name: /Выручка/ }).click()
    await expect(page.locator('.order-row')).toHaveCount(1)
    await expect(page.locator('.order-row')).toContainText('Нурбек')
    await check('month')

    // Расход прошлого месяца виден только в нём
    await page.goto('/#/expense/new')
    await field(page, 'Сумма, сом').fill('50')
    await field(page, 'Дата').fill(`${lastMonth}-15`)
    await button(page, 'Сохранить').click()
    await expect(page.locator('.row.marked')).toContainText('50 сом')
    await page.goto('/#/home')
    await expect(page.locator('.month-profit .sum')).toHaveText('400 сом')
    await field(page, 'Месяц').selectOption(lastMonth)
    await expect(page.locator('.month-profit .sum')).toHaveText('50 сом')
    await expect(page.getByText('В этом месяце выданных заказов нет.')).toBeVisible()
    await field(page, 'Месяц').selectOption(thisMonth)

    // Удаление расхода
    await page.getByRole('link', { name: /^Расходы/ }).click()
    await page.getByRole('link', { name: /1 500/ }).click()
    await button(page, 'Удалить').click()
    await page.getByRole('dialog').getByRole('button', { name: 'Удалить' }).click()
    await expect(page.locator('.row.marked')).toContainText('100 сом')
  })
}
