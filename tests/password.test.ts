import { expect, test } from 'vitest'
import { passwordProblem } from '../src/lib/password'

test('пароль короче 12 знаков не подходит', () => {
  expect(passwordProblem('a'.repeat(11), 'a'.repeat(11))).toBe('Нужно не меньше 12 знаков.')
  expect(passwordProblem('a'.repeat(12), 'a'.repeat(12))).toBeNull()
})
test('повтор должен совпасть', () => {
  expect(passwordProblem('a'.repeat(12), 'a'.repeat(13))).toBe('Пароли не совпадают.')
})
test('длиннее 72 байт сервер не принимает, русская буква занимает два', () => {
  expect(passwordProblem('a'.repeat(73), 'a'.repeat(73))).toBe('Пароль слишком длинный.')
  expect(passwordProblem('я'.repeat(37), 'я'.repeat(37))).toBe('Пароль слишком длинный.')
  expect(passwordProblem('я'.repeat(36), 'я'.repeat(36))).toBeNull()
})
