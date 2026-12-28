export function plural(n: number, one: string, few: string, many: string): string {
  const tens = n % 100
  const ones = n % 10
  if (tens >= 11 && tens <= 14) return many
  return ones === 1 ? one : ones >= 2 && ones <= 4 ? few : many
}
export const days = (n: number) => `${n}\u00a0${plural(n, 'день', 'дня', 'дней')}`

/** '2026-12-18' → '18 декабря', для другого года с годом. */
export function formatDate(date: string): string {
  const [year, month, day] = date.split('-').map(Number)
  const sameYear = year === new Date().getFullYear()
  return new Intl.DateTimeFormat('ru', { day: 'numeric', month: 'long', ...(sameYear ? {} : { year: 'numeric' }) }).format(new Date(year, month - 1, day)).replace(/\s?г\.$/, '')
}
/** Сегодня по часам телефона, '2026-12-28'. */
export function today(): string {
  const now = new Date()
  return [now.getFullYear(), String(now.getMonth() + 1).padStart(2, '0'), String(now.getDate()).padStart(2, '0')].join('-')
}

/** '12,5' → 12.5. До четырёх знаков после запятой, больше нуля. */
export function parseRate(text: string): number | null {
  if (!/^\d{1,6}([.,]\d{1,4})?$/.test(text.trim())) return null
  return Number(text.trim().replace(',', '.')) || null
}
export const formatRate = (rate: number) => String(rate).replace('.', ',')

/** Маркетплейсы копируют ссылку вместе с текстом. Берём только ссылку. */
export const findLink = (text: string) => /https?:\/\/[^\s<>"'，。】]+/i.exec(text)?.[0] ?? null

const normal = (text: string) => text.toLowerCase().replaceAll('ё', 'е')
/** Все слова запроса есть в одном из полей. */
export function matches(query: string, fields: (string | null)[]): boolean {
  const text = normal(fields.filter(Boolean).join('\n'))
  return normal(query).split(/\s+/).every((word) => text.includes(word))
}

/** '2026-12' → 'Декабрь', для другого года 'Декабрь 2025'. */
export function monthTitle(month: string): string {
  const [year, number] = month.split('-').map(Number)
  const name = new Intl.DateTimeFormat('ru', { month: 'long' }).format(new Date(year, number - 1, 1))
  return `${name[0].toUpperCase()}${name.slice(1)}${year === new Date().getFullYear() ? '' : ` ${year}`}`
}
