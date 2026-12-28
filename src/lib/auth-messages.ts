type AuthProblem = { code?: string; status?: number; name?: string }

const CLOSED = 'Для этой почты вход закрыт.'
const TOO_OFTEN = 'Слишком много попыток. Подождите и попробуйте снова.'
const SIGN_IN_AGAIN = 'Выйдите, войдите по письму и задайте пароль снова.'

const SIGN_IN: Record<string, string> = {
  otp_disabled: CLOSED,
  signup_disabled: CLOSED,
  user_not_found: CLOSED,
  user_banned: CLOSED,
  email_address_not_authorized: CLOSED,
  invalid_credentials: 'Почта или пароль не подходят.',
  otp_expired: 'Код неверный или устарел. Запросите новый.',
  over_email_send_rate_limit: 'Слишком много писем подряд. Подождите и попробуйте снова.',
}

const NEW_PASSWORD: Record<string, string> = {
  same_password: 'Это ваш нынешний пароль. Придумайте другой.',
  weak_password: 'Пароль слишком простой. Придумайте другой.',
  reauthentication_needed: SIGN_IN_AGAIN,
  session_not_found: SIGN_IN_AGAIN,
  session_expired: SIGN_IN_AGAIN,
}

function translate(error: AuthProblem, byCode: Record<string, string>, unknown: string): string {
  if (error.code && byCode[error.code]) return byCode[error.code]
  if (error.status === 429 || error.code === 'over_request_rate_limit') return TOO_OFTEN
  if (error.name === 'AuthRetryableFetchError') return 'Нет связи. Проверьте интернет и попробуйте снова.'
  return unknown
}

/** Переводит ошибку входа Supabase Auth в понятную фразу. */
export const authMessage = (error: AuthProblem) => translate(error, SIGN_IN, 'Не получилось войти. Попробуйте ещё раз.')

/** То же для сохранения нового пароля. */
export const passwordMessage = (error: AuthProblem) =>
  translate(error, NEW_PASSWORD, 'Не получилось сохранить пароль. Попробуйте ещё раз.')
