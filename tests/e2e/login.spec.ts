import { expect, test, type Page } from '@playwright/test'

// Настоящий Supabase в тестах не вызывается: все ответы подставные.
const EMAIL = 'baier@example.com'
const user = {
  id: '00000000-0000-4000-8000-000000000001', aud: 'authenticated', role: 'authenticated',
  email: EMAIL, app_metadata: {}, user_metadata: {}, created_at: '2026-01-01T00:00:00Z',
}
const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url')
const session = () => {
  const exp = Math.floor(Date.now() / 1000) + 3600
  return {
    access_token: `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: user.id, exp })}.c2ln`,
    token_type: 'bearer', expires_in: 3600, expires_at: exp, refresh_token: 'test-refresh', user,
  }
}
const cors = { 'x-supabase-api-version': '2024-01-01', 'access-control-expose-headers': 'X-Supabase-Api-Version', 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' }

async function fakeAuth(page: Page) {
  const otpBodies: Record<string, unknown>[] = []
  await page.route('https://*.supabase.co/**', async (route) => {
    const req = route.request()
    const reply = (status: number, json: unknown) => route.fulfill({ status, json, headers: cors })
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors })
    const path = new URL(req.url()).pathname
    if (path.endsWith('/otp')) {
      const body = req.postDataJSON()
      otpBodies.push(body)
      return body.email === EMAIL ? reply(200, {}) : reply(422, { code: 'otp_disabled', message: 'Signups not allowed for otp' })
    }
    if (path.endsWith('/verify')) {
      return req.postDataJSON().token === '123456' ? reply(200, session()) : reply(403, { code: 'otp_expired', message: 'expired' })
    }
    if (path.endsWith('/user')) return reply(200, user)
    if (path.endsWith('/logout')) return route.fulfill({ status: 204, headers: cors })
    return route.abort()
  })
  return otpBodies
}

async function requestCode(page: Page, email: string) {
  await page.getByLabel('Почта').fill(email)
  await page.getByRole('button', { name: 'Получить письмо' }).click()
}
async function logIn(page: Page) {
  await page.goto('/')
  await requestCode(page, EMAIL)
  await page.getByLabel('Код из письма').fill('123456')
  await page.getByRole('button', { name: 'Войти' }).click()
  await expect(page.getByRole('navigation')).toBeVisible()
}

const screens = [
  ['purchases', 'Покупки'], ['parcels', 'Посылки'], ['add', 'Добавить'],
  ['clients', 'Клиенты'], ['settings', 'Настройки'],
] as const

for (const path of ['', ...screens.map(([p]) => `#/${p}`), '#/net-takogo']) {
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
  await expect(page.getByRole('heading', { name: 'Покупки', level: 1 })).toBeVisible()
  expect(page.url()).not.toContain('access_token')
})

test('устаревшая ссылка из письма объясняет, что делать', async ({ page }) => {
  await fakeAuth(page)
  await page.goto('/#error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired')
  await expect(page.getByRole('alert')).toHaveText('Ссылка устарела или уже использована. Запросите новое письмо.')
  await expect(page.getByLabel('Почта')).toBeVisible()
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
  await page.getByRole('button', { name: 'Войти' }).click()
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
