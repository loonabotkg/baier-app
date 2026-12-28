import { expect, test } from '@playwright/test'
import { EMAIL, PASSWORD, enterPassword, fakeAuth, logIn, requestCode, session } from './fake-auth'

const screens = [
  ['home', 'Главная'], ['orders', 'Заказы'],
  ['mine', 'Моё'], ['clients', 'Клиенты'],
] as const

for (const path of ['', ...screens.map(([p]) => `#/${p}`), '#/add', '#/plan/new', '#/settings', '#/gallery', '#/net-takogo']) {
  test(`без входа адрес "/${path}" показывает экран входа`, async ({ page }) => {
    await fakeAuth(page)
    await page.goto(`/${path}`)
    await expect(page.getByLabel('Почта')).toBeVisible()
    await expect(page.getByRole('navigation')).toHaveCount(0)
  })
}

test('вход по коду, меню и обновление каждого экрана', async ({ page }) => {
  const bodies = await fakeAuth(page)
  await logIn(page)
  expect(bodies[0]).toMatchObject({ email: EMAIL, create_user: false })
  for (const [path, title] of screens) {
    await page.getByRole('navigation').getByRole('link', { name: title }).click()
    await expect(page).toHaveURL(new RegExp(`#/${path}$`))
    const response = await page.reload()
    expect(response?.status()).toBeLessThan(400)
    await expect(page.getByRole('heading', { name: title, level: 1 })).toBeVisible()
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360)
})

test('вход по ссылке из письма', async ({ page }) => {
  await fakeAuth(page)
  const s = session()
  await page.goto(`/#access_token=${s.access_token}&expires_in=3600&expires_at=${s.expires_at}&refresh_token=r&token_type=bearer&type=magiclink`)
  await expect(page.getByRole('heading', { name: 'Главная', level: 1 })).toBeVisible()
  expect(page.url()).not.toContain('access_token')
})

test('устаревшая ссылка из письма объясняет, что делать', async ({ page }) => {
  await fakeAuth(page)
  await page.goto('/#error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired')
  await expect(page.getByRole('alert')).toHaveText('Ссылка устарела или уже использована. Запросите новое письмо.')
  await expect(page.getByRole('button', { name: 'Получить письмо' })).toBeVisible()
})

test('чужая почта не проходит', async ({ page }) => {
  await fakeAuth(page)
  await page.goto('/')
  await requestCode(page, 'other@example.com')
  await expect(page.getByRole('alert')).toHaveText('Для этой почты вход закрыт.')
  await expect(page.getByLabel('Код из письма')).toHaveCount(0)
})

test('неверный код не пускает', async ({ page }) => {
  await fakeAuth(page)
  await page.goto('/')
  await requestCode(page, EMAIL)
  await page.getByLabel('Код из письма').fill('000000')
  await page.getByRole('button', { name: 'Войти', exact: true }).click()
  await expect(page.getByRole('alert')).toHaveText('Код неверный или устарел. Запросите новый.')
  await expect(page.getByRole('navigation')).toHaveCount(0)
})

test('выход возвращает на экран входа', async ({ page }) => {
  await fakeAuth(page)
  await logIn(page)
  await page.getByRole('link', { name: 'Настройки' }).click()
  await page.getByRole('button', { name: 'Выйти' }).click()
  await expect(page.getByLabel('Почта')).toBeVisible()
})

test('вход по паролю', async ({ page }) => {
  await fakeAuth(page)
  await page.goto('/')
  await enterPassword(page, PASSWORD)
  await expect(page.getByRole('heading', { name: 'Главная', level: 1 })).toBeVisible()
})

test('неверный пароль не пускает, письмо остаётся запасным входом', async ({ page }) => {
  await fakeAuth(page)
  await page.goto('/')
  await enterPassword(page, 'ne-tot-parol')
  await expect(page.getByRole('alert')).toHaveText('Почта или пароль не подходят.')
  await expect(page.getByRole('navigation')).toHaveCount(0)
  await page.getByRole('button', { name: 'Войти по письму' }).click()
  await expect(page.getByRole('alert')).toHaveCount(0)
  await expect(page.getByLabel('Почта')).toHaveValue(EMAIL)
  await page.getByRole('button', { name: 'Войти по паролю' }).click()
  await expect(page.getByLabel('Пароль')).toHaveValue('')
})

test('новый пароль: проверка, сохранение и вход с ним', async ({ page }) => {
  await fakeAuth(page)
  await logIn(page)
  await page.getByRole('link', { name: 'Настройки' }).click()
  const save = async (password: string, repeat = password) => {
    await page.getByLabel('Новый пароль').fill(password)
    await page.getByLabel('Ещё раз').fill(repeat)
    await page.getByRole('button', { name: 'Сохранить пароль' }).click()
  }
  await save('korotkij')
  await expect(page.getByRole('alert')).toHaveText('Нужно не меньше 12 знаков.')
  await save('novyj-dlinnyj-parol', 'novyj-dlinnyj-parop')
  await expect(page.getByRole('alert')).toHaveText('Пароли не совпадают.')
  await save(PASSWORD)
  await expect(page.getByRole('alert')).toHaveText('Это ваш нынешний пароль. Придумайте другой.')
  await save('novyj-dlinnyj-parol')
  await expect(page.getByRole('status')).toContainText('Пароль сохранён')
  await page.getByRole('button', { name: 'Выйти' }).click()
  await enterPassword(page, PASSWORD)
  await expect(page.getByRole('alert')).toBeVisible()
  await enterPassword(page, 'novyj-dlinnyj-parol')
  await expect(page.getByRole('navigation')).toBeVisible()
})
