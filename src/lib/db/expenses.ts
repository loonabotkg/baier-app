import { supabase } from '../supabase'
import type { ExpenseCategory, Tables } from './types'

export type Expense = Tables['expenses']
export const CATEGORIES: Record<ExpenseCategory, string> = {
  packaging: 'Упаковка', taxi: 'Такси', transfer_fee: 'Комиссия за перевод', defects: 'Брак и отказы', other: 'Другое',
}

export async function saveExpense({ id, ...row }: Omit<Expense, 'created_at'>, isNew: boolean): Promise<void> {
  const { error } = isNew ? await supabase.from('expenses').insert({ id, ...row }) : await supabase.from('expenses').update(row).eq('id', id)
  // Повтор после обрыва связи: расход уже записан.
  if (error && !(isNew && error.code === '23505')) throw error
}
export async function deleteExpense(id: string): Promise<void> {
  const { error } = await supabase.from('expenses').delete().eq('id', id)
  if (error) throw error
}
