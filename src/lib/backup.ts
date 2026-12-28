import type { Data } from './db/data'

const KEY = 'backup:last'
const EVERY_DAYS = 7

/** Когда файл скачивали на этом устройстве. */
export function lastBackup(): string | null {
  try {
    const saved = localStorage.getItem(KEY)
    return saved && /^\d{4}-\d{2}-\d{2}$/.test(saved) ? saved : null
  } catch { return null }
}
export function rememberBackup(day: string) {
  try { localStorage.setItem(KEY, day) } catch { /* нет места: напомним ещё раз */ }
}

/** Пора ли напомнить: прошла неделя с прошлой копии, а если её не было, то с первой записи. */
export function backupDue(data: Pick<Data, 'orders' | 'items' | 'clients'>, last: string | null, today: string): boolean {
  const first = [...data.orders, ...data.items, ...data.clients].map((row) => row.created_at.slice(0, 10)).sort()[0]
  if (!first) return false
  return Date.parse(today) - Date.parse(last ?? first) >= EVERY_DAYS * 86_400_000
}
