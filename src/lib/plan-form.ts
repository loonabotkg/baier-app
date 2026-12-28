import type { PlanRow } from './db/purchases'
import { variantOf, type Item } from './db/views'
import { parseMoney } from './money'
import { findLink } from './text'

export type PlanFormState = {
  id: string; owner: 'client' | 'mine'; client: string; name: string; wish: string; url: string; variant: string; params: Record<string, string>
  qty: string; budget: string; neededBy: string; note: string; photoPath: string | null
}
type Key = 'client' | 'name' | 'wish' | 'url' | 'variant' | 'qty' | 'budget' | 'neededBy' | 'note'

export const planForm = (owner: PlanFormState['owner'], client = '', item?: Item): PlanFormState => ({
  owner, client,
  id: item?.id ?? crypto.randomUUID(), name: item?.name_ru ?? item?.name_zh ?? '', wish: item?.wish ?? '', url: item?.url ?? '',
  variant: item ? variantOf(item.params) : '', params: item?.params ?? {}, qty: String(item?.qty ?? 1),
  budget: item?.budget_tyiyn == null ? '' : (item.budget_tyiyn / 100).toFixed(2).replace(/\.00$/, '').replace('.', ','),
  neededBy: item?.needed_by ?? '', note: item?.note ?? '', photoPath: item?.photo_path ?? null,
})

/** Обязательно название, а для клиента ещё и имя. */
export function readPlan(form: PlanFormState): { row: PlanRow | null; errors: Partial<Record<Key, string>> } {
  const errors: Partial<Record<Key, string>> = {}
  const clean = (value: string) => value.trim() || null
  const url = clean(form.url) && findLink(form.url)
  const budget = clean(form.budget) && parseMoney(form.budget)
  const qty = /^\d{1,6}$/.test(form.qty.trim()) ? Number(form.qty) : 0
  if (form.owner === 'client' && !clean(form.client)) errors.client = 'Введите имя клиента'
  if (!clean(form.name)) errors.name = 'Введите название'
  if (clean(form.url) && !url) errors.url = 'Нужна ссылка, она начинается с https://'
  if (clean(form.budget) && budget === null) errors.budget = 'Введите число, например 800'
  if (qty < 1) errors.qty = 'Целое число от 1'
  if (Object.keys(errors).length) return { row: null, errors }
  const variant = form.variant.trim()
  return {
    errors,
    row: {
      client_name: form.owner === 'client' ? clean(form.client) : null,
      name_ru: clean(form.name), wish: clean(form.wish), url: url as string | null, qty, budget_tyiyn: budget as number | null,
      params: variant === variantOf(form.params) ? form.params : variant ? { Вариант: variant } : {},
      needed_by: form.neededBy || null, note: clean(form.note), photo_path: form.photoPath,
    },
  }
}
