import { matchParcel } from '../match'
import { supabase } from '../supabase'
import { loadData, type Data } from './data'
import type { Tables } from './types'
import type { Item } from './views'

export type Parcel = Tables['parcels']
export type ParcelRow = Omit<Parcel, 'created_at' | 'cargo_on'>

/** itemIds: полный список товаров посылки. */
export async function saveParcel(row: ParcelRow, itemIds: string[], isNew: boolean): Promise<void> {
  const { error } = await supabase.rpc('save_parcel', { p: row, p_id: isNew ? null : row.id, p_items: itemIds })
  // Повтор после обрыва связи: посылка уже записана.
  if (error && !(isNew && error.code === '23505')) throw error
}
/** Товары остаются, просто без посылки. */
export async function deleteParcel(id: string): Promise<void> {
  const { error } = await supabase.from('parcels').delete().eq('id', id)
  if (error) throw error
}

/** Покупки, найденные по треку. sure: трек у покупки один, значит в посылке весь заказ. */
export function matchedPurchases(data: Data, tracks: string[]): { id: string; sure: boolean }[] {
  const rows = data.purchases.map((buy) => ({ id: buy.id, tracks: buy.track_numbers }))
  const found = new Set(matchParcel(tracks, rows))
  return rows.filter((row) => found.has(row.id)).map((row) => ({ id: row.id, sure: row.tracks.length === 1 }))
}
export const freeItems = (data: Data, purchaseId: string): Item[] => data.items.filter((item) => item.purchase_id === purchaseId && item.parcel_id === null)

/**
 * После сохранения покупки: находит её посылку. knownIds: товары, которые были в покупке раньше.
 * Новая часть разделённой партии остаётся в посылке остальных, иначе карго поделится неверно.
 */
export async function attachAfterSave(purchaseId: string, knownIds: string[]): Promise<void> {
  const data = await loadData()
  const free = freeItems(data, purchaseId)
  if (!free.length) return
  const known = data.items.filter((item) => item.purchase_id === purchaseId && knownIds.includes(item.id))
  const together = known.length > 0 && known.every((item) => item.parcel_id !== null && item.parcel_id === known[0].parcel_id)
  const parcels = data.parcels.filter((parcel) => matchedPurchases(data, parcel.track_numbers).some((row) => row.id === purchaseId && row.sure))
  const parcelId = together ? known[0].parcel_id : parcels.length === 1 ? parcels[0].id : null
  if (!parcelId) return
  const { error } = await supabase.rpc('attach_items', { p_parcel: parcelId, p_items: free.map((item) => item.id) })
  if (error) throw error
}
