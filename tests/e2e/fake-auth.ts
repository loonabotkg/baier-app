import { expect, type Page } from '@playwright/test'

// Настоящий Supabase в тестах не вызывается: все ответы подставные.
export const EMAIL = 'baier@example.com'
/** Выдуманный пароль, только для подставного сервера. */
export const PASSWORD = 'vydumannyj-parol'
const user = {
  id: '00000000-0000-4000-8000-000000000001', aud: 'authenticated', role: 'authenticated',
  email: EMAIL, app_metadata: {}, user_metadata: {}, created_at: '2026-01-01T00:00:00Z',
}
const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url')
export const session = () => {
  const exp = Math.floor(Date.now() / 1000) + 3600
  return {
    access_token: `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: user.id, exp })}.c2ln`,
    token_type: 'bearer', expires_in: 3600, expires_at: exp, refresh_token: 'test-refresh', user,
  }
}
const cors = { 'x-supabase-api-version': '2024-01-01', 'access-control-expose-headers': 'X-Supabase-Api-Version', 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' }

export async function fakeAuth(page: Page) {
  const otpBodies: Record<string, unknown>[] = []
  let password = PASSWORD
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
    if (path.endsWith('/token')) {
      const body = req.postDataJSON()
      return body.email === EMAIL && body.password === password
        ? reply(200, session()) : reply(400, { code: 'invalid_credentials', message: 'Invalid login credentials' })
    }
    if (path.endsWith('/user') && req.method() === 'PUT') {
      const next = req.postDataJSON().password
      if (next === password) return reply(422, { code: 'same_password', message: 'same' })
      password = next
      return reply(200, user)
    }
    if (path.endsWith('/user')) return reply(200, user)
    if (path.endsWith('/logout')) return route.fulfill({ status: 204, headers: cors })
    return route.abort()
  })
  return otpBodies
}

export async function requestCode(page: Page, email: string) {
  await page.getByRole('button', { name: 'Войти по письму' }).click()
  await page.getByLabel('Почта').fill(email)
  await page.getByRole('button', { name: 'Получить письмо' }).click()
}
export async function enterPassword(page: Page, password: string, email = EMAIL) {
  await page.getByLabel('Почта').fill(email)
  await page.getByLabel('Пароль').fill(password)
  await page.getByRole('button', { name: 'Войти', exact: true }).click()
}
export async function logIn(page: Page) {
  await page.goto('/')
  await requestCode(page, EMAIL)
  await page.getByLabel('Код из письма').fill('123456')
  await page.getByRole('button', { name: 'Войти', exact: true }).click()
  await expect(page.getByRole('navigation')).toBeVisible()
}
