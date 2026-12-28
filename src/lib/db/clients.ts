import { supabase } from '../supabase'
import type { Tables } from './types'

export type ClientRow = Pick<Tables['clients'], 'id' | 'name' | 'contact' | 'note'>

export async function saveClient({ id, ...row }: ClientRow, isNew: boolean): Promise<void> {
  const { error } = isNew ? await supabase.from('clients').insert({ id, ...row }) : await supabase.from('clients').update(row).eq('id', id)
  // Повтор после обрыва связи: клиент уже записан.
  if (error && !(isNew && error.code === '23505')) throw error
}
