import { expect, test } from 'vitest'
import { authMessage, passwordMessage } from '../src/lib/auth-messages'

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
  expect(authMessage({ code: 'over_request_rate_limit' })).toBe('Слишком много попыток. Подождите и попробуйте снова.')
  expect(authMessage({ status: 429 })).toBe('Слишком много попыток. Подождите и попробуйте снова.')
})
test('неверный пароль не подсказывает, что именно не так', () => {
  expect(authMessage({ code: 'invalid_credentials' })).toBe('Почта или пароль не подходят.')
})
test('ошибки при сохранении пароля', () => {
  expect(passwordMessage({ code: 'same_password' })).toBe('Это ваш нынешний пароль. Придумайте другой.')
  expect(passwordMessage({ code: 'weak_password' })).toBe('Пароль слишком простой. Придумайте другой.')
  for (const code of ['reauthentication_needed', 'session_not_found', 'session_expired']) {
    expect(passwordMessage({ code })).toBe('Выйдите, войдите по письму и задайте пароль снова.')
  }
  expect(passwordMessage({ name: 'AuthRetryableFetchError' })).toBe('Нет связи. Проверьте интернет и попробуйте снова.')
  expect(passwordMessage({})).toBe('Не получилось сохранить пароль. Попробуйте ещё раз.')
})
test('нет сети и неизвестная ошибка', () => {
  expect(authMessage({ name: 'AuthRetryableFetchError', status: 0 })).toBe('Нет связи. Проверьте интернет и попробуйте снова.')
  expect(authMessage({})).toBe('Не получилось войти. Попробуйте ещё раз.')
})
