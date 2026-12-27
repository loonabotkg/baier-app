type AuthProblem = { code?: string; status?: number; name?: string }

const CLOSED = 'Для этой почты вход закрыт.'
const TOO_OFTEN = 'Слишком много писем подряд. Подождите и попробуйте снова.'

const BY_CODE: Record<string, string> = {
  otp_disabled: CLOSED,
  signup_disabled: CLOSED,
  user_not_found: CLOSED,
  user_banned: CLOSED,
  email_address_not_authorized: CLOSED,
  otp_expired: 'Код неверный или устарел. Запросите новый.',
  over_email_send_rate_limit: TOO_OFTEN,
  over_request_rate_limit: TOO_OFTEN,
}

/** Переводит ошибку Supabase Auth в понятную фразу. */
export function authMessage(error: AuthProblem): string {
  if (error.code && BY_CODE[error.code]) return BY_CODE[error.code]
  if (error.status === 429) return TOO_OFTEN
  if (error.name === 'AuthRetryableFetchError') return 'Нет связи. Проверьте интернет и попробуйте снова.'
  return 'Не получилось войти. Попробуйте ещё раз.'
}
