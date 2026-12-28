import { expect, test, type Page } from '@playwright/test'
import { fakeAuth, logIn } from './fake-auth'
import { problems } from './problems'

const field = (page: Page, label: string) => page.getByLabel(label, { exact: true })
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })

async function start(page: Page, width: number, height: number) {
  await page.setViewportSize({ width, height })
  await fakeAuth(page)
  await logIn(page)
  return async (name: string) => {
    expect(await problems(page), name).toEqual([])
    await page.screenshot({ path: `test-results/look/${name}-${width}.png`, fullPage: true })
  }
}
/** Своя покупка: 12 шт, себестоимость с карго 200 за штуку. */
async function buyOwn(page: Page) {
  await page.goto('/#/add?own')
  await field(page, 'Название').fill('Ночник-кролик')
  await field(page, 'Цвет, размер').fill('Белый')
  await field(page, 'Количество').fill('12')
  await field(page, 'Цена за штуку, ¥').fill('12,50')
  await page.getByText('Вес, карго, ссылка, заметка').click()
  await field(page, 'Вес штуки, г').fill('100')
  await field(page, 'Карго за 1 кг, сом').fill('375')
  await field(page, 'Едет, дней').fill('18')
  await field(page, 'Курс, сом за ¥1').fill('12,5')
  await field(page, 'Доставка в Китае, ¥').fill('6')
  await button(page, 'Сохранить покупку').click()
  await expect(page.getByRole('heading', { name: 'Моя покупка' })).toBeVisible()
}
async function setContact(page: Page, contact: string) {
  await page.getByRole('link', { name: 'Карточка клиента' }).click()
  await button(page, 'Изменить').click()
  await field(page, 'Телефон или контакт').fill(contact)
  await button(page, 'Сохранить').click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
}

for (const [width, height] of [[360, 740], [1280, 800]] as const) {
  test(`заказ по своей покупке и сообщение, ${width} px`, async ({ page }) => {
    const check = await start(page, width, height)
    await buyOwn(page)
    await page.goto('/#/mine')
    await check('mine-repeat')
    await page.getByRole('link', { name: 'Заказать для клиента: Ночник-кролик' }).click()
    await button(page, 'Создать заказ').click()
    await expect(page.getByText('Введите имя клиента')).toBeVisible()
    await field(page, 'Клиент').fill('Нурбек')
    await field(page, 'Количество').fill('10')
    await field(page, 'Цена за штуку, сом').fill('320')
    await expect(page.locator('.money')).toContainText('1 200 сом')
    await expect(page.locator('.money')).toContainText('3 200 сом')
    await check('repeat')
    // Номера ещё нет: только копирование
    await button(page, 'Отправить цену').click()
    await expect(field(page, 'Текст, можно исправить')).toHaveValue(/Цена за штуку 320 сом, всего 3 200 сом\.\nДоставка займёт примерно 18 дней/)
    await expect(page.getByRole('link', { name: 'WhatsApp' })).toHaveCount(0)
    await expect(button(page, 'Скопировать')).toBeVisible()
    await page.getByRole('dialog').getByRole('button', { name: 'Назад' }).click()
    await button(page, 'Создать заказ').click()
    await expect(page.getByRole('heading', { name: 'Заказ: Нурбек' })).toBeVisible()

    await setContact(page, '0555 010 203')
    await page.goBack()
    await button(page, 'Написать клиенту').click()
    await field(page, 'Текст, можно исправить').fill('Привет & пока')
    await expect(page.getByRole('link', { name: 'WhatsApp' })).toHaveAttribute('href', `https://wa.me/996555010203?text=${encodeURIComponent('Привет & пока')}`)
    await check('message')
    await page.getByRole('dialog').getByRole('button', { name: 'Назад' }).click()
    // «Купил» получает цену, карго и срок из прошлой покупки
    await page.getByRole('link', { name: 'Купил' }).click()
    await expect(field(page, 'Цена за штуку, ¥')).toHaveValue('12,50')
    await expect(page.getByText('Для клиента: Нурбек')).toBeVisible()
    // Своя покупка на месте
    await page.goto('/#/mine')
    await expect(page.locator('.card')).toHaveCount(1)
  })

  test(`калькулятор и напоминание о долге, ${width} px`, async ({ page }) => {
    const check = await start(page, width, height)
    await page.getByRole('link', { name: 'Посчитать цену' }).click()
    await expect(button(page, 'Создать заказ')).toBeDisabled()
    await field(page, 'Количество').fill('10')
    await field(page, 'Цена за штуку, ¥').fill('12,50')
    await field(page, 'Доставка в Китае, ¥').fill('5')
    await field(page, 'Курс, сом за ¥1').fill('12,5')
    await field(page, 'Вес штуки, г').fill('100')
    await field(page, 'Карго за 1 кг, сом').fill('375')
    await field(page, 'Прибыль со всего заказа, сом').fill('1200')
    await expect(page.locator('.money')).toContainText('320 сом')
    await check('calculator')
    await button(page, 'Создать заказ').click()
    await expect(page.locator('.money')).toContainText('1 200 сом')
    await field(page, 'Название').fill('Плед')
    await field(page, 'Клиент').fill('Айгуль')
    await button(page, 'Создать заказ').click()
    await expect(page.getByRole('heading', { name: 'Заказ: Айгуль' })).toBeVisible()
    await button(page, 'Внести оплату').click()
    await field(page, 'Сумма, сом').fill('1000')
    await page.getByRole('dialog').locator('.btn.primary').click()
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await check('order-message')
    await setContact(page, 'инстаграм aigul')
    await button(page, 'Напомнить о долге').click()
    await expect(field(page, 'Текст, можно исправить')).toHaveValue('Айгуль, здравствуйте!\nПлед, 10 шт.\nОсталось доплатить 2 200 сом из 3 200 сом.')
    await expect(page.getByText('Не получилось распознать номер')).toBeVisible()
    await check('reminder')
    // Расчёт использован: калькулятор снова пустой
    await page.goto('/#/calculator')
    await expect(field(page, 'Прибыль со всего заказа, сом')).toHaveValue('')
  })
}
