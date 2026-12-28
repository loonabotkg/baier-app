import { createClient } from '@supabase/supabase-js'
import type { Database } from './db/types'

// Адрес и публичный ключ можно показывать всем: данные защищают правила базы (RLS).
// Секретный ключ сюда добавлять нельзя.
const url = 'https://fcwmsesrpybnboxqzpsi.supabase.co'
const publishableKey = 'sb_publishable_oKRE5YnthkjRIUtwVl2TFA_1IGILf91'

/** Ошибка из ссылки в письме. Читаем и убираем её из адреса до запуска клиента. */
function takeLinkError(): string | null {
  const params = new URLSearchParams(window.location.hash.slice(1))
  if (!params.has('error') && !params.has('error_code')) return null
  window.history.replaceState(null, '', window.location.pathname)
  return 'Ссылка устарела или уже использована. Запросите новое письмо.'
}

export const linkError = takeLinkError()
export const supabase = createClient<Database>(url, publishableKey)
