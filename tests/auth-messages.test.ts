import { expect, test } from 'vitest'
import { authMessage } from '../src/lib/auth-messages'

test('чужая почта: понятное сообщение', () => {
  expect(authMessage({ code: 'otp_disabled' })).toBe('Для этой почты вход закрыт.')
  expect(authMessage({ code: 'signup_disabled' })).toBe('Для этой почты вход закрыт.')
  expect(authMessage({ code: 'user_not_found' })).toBe('Для этой почты вход закрыт.')
  expect(authMessage({ code: 'email_address_not_authorized' })).toBe('Для этой почты вход закрыт.')
})
test('неверный или старый код', () => {
  expect(authMessage({ code: 'otp_expired' })).toBe('Код неверный или устарел. Запросите новый.')
})
test('слишком часто', () => {
  expect(authMessage({ code: 'over_email_send_rate_limit' })).toBe('Слишком много писем подряд. Подождите и попробуйте снова.')
  expect(authMessage({ status: 429 })).toBe('Слишком много писем подряд. Подождите и попробуйте снова.')
})
test('нет сети и неизвестная ошибка', () => {
  expect(authMessage({ name: 'AuthRetryableFetchError', status: 0 })).toBe('Нет связи. Проверьте интернет и попробуйте снова.')
  expect(authMessage({})).toBe('Не получилось войти. Попробуйте ещё раз.')
})
