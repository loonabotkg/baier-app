export const MIN_LENGTH = 12
const MAX_BYTES = 72 // больше Supabase не принимает

/** Что не так с новым паролем. null: всё в порядке. */
export function passwordProblem(password: string, repeat: string): string | null {
  if (password.length < MIN_LENGTH) return `Нужно не меньше ${MIN_LENGTH} знаков.`
  if (new TextEncoder().encode(password).length > MAX_BYTES) return 'Пароль слишком длинный.'
  if (password !== repeat) return 'Пароли не совпадают.'
  return null
}
