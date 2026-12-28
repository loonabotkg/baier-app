import { supabase } from '../supabase'
import type { Tables } from './types'

export type Data = { [Name in Exclude<keyof Tables, 'settings'>]: Tables[Name][] } & { settings: Tables['settings'] }

const PAGE = 1000 // больше за один раз сервер не отдаёт

async function all<Name extends keyof Tables>(table: Name): Promise<Tables[Name][]> {
  const rows: Tables[Name][] = []
  for (;;) {
    const { data, error } = await supabase.from(table).select('*').order('id').range(rows.length, rows.length + PAGE - 1)
    if (error) throw error
    rows.push(...(data as unknown as Tables[Name][]))
    if (data.length < PAGE) return rows
  }
}

/** Все записи сразу: пользователь один, их немного, а расчётам нужны соседние строки. */
export async function loadData(): Promise<Data> {
  const [clients, orders, purchases, items, parcels, payments, expenses, shots, settings] = await Promise.all([
    all('clients'), all('orders'), all('purchases'), all('items'), all('parcels'), all('payments'), all('expenses'), all('shots'), all('settings'),
  ])
  if (!settings[0]) throw new Error('Нет доступа к настройкам')
  return { clients, orders, purchases, items, parcels, payments, expenses, shots, settings: settings[0] }
}
