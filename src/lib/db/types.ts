import type { Pricing } from '../calc'
import type { Stage } from '../crm'

// Повторяет supabase/migrations. Совпадение проверяет tests/db.test.ts.
export type Platform = '1688' | 'alibaba' | 'pinduoduo' | 'other'
export type PaymentKind = 'payment' | 'refund'
export type ExpenseCategory = 'packaging' | 'taxi' | 'transfer_fee' | 'defects' | 'other'

export type Tables = {
  clients: {
    id: string
    created_at: string
    name: string
    contact: string | null
    note: string | null
  }
  orders: {
    id: string
    created_at: string
    client_id: string
    stage: Stage
    created_on: string
    given_on: string | null
    quote_rate: number | null
    note: string | null
  }
  purchases: {
    id: string
    created_at: string
    platform: Platform
    order_no: string | null
    ordered_on: string | null
    seller: string | null
    url: string | null
    domestic_fen: number
    discount_fen: number
    total_fen: number | null
    rate: number
    track_numbers: string[]
  }
  parcels: {
    id: string
    created_at: string
    track_numbers: string[]
    weight_g: number | null
    cargo_tyiyn: number | null
    cargo_on: string | null
    sent_on: string | null
    arrived_on: string | null
  }
  items: {
    id: string
    created_at: string
    purchase_id: string | null
    order_id: string | null
    parcel_id: string | null
    copied_from: string | null
    name_ru: string | null
    name_zh: string | null
    params: Record<string, string>
    platform: Platform | null
    seller: string | null
    url: string | null
    qty: number
    unit_price_fen: number | null
    weight_g: number | null
    est_cargo_tyiyn: number | null
    est_days: number | null
    wish: string | null
    budget_tyiyn: number | null
    needed_by: string | null
    pricing_mode: Pricing['mode'] | null
    pricing_value: number | null
    percent_with_cargo: boolean | null
    photo_path: string | null
    note: string | null
  }
  payments: {
    id: string
    created_at: string
    order_id: string
    amount_tyiyn: number
    kind: PaymentKind
    paid_on: string
    comment: string | null
  }
  expenses: {
    id: string
    created_at: string
    order_id: string | null
    category: ExpenseCategory
    amount_tyiyn: number
    spent_on: string
    comment: string | null
  }
  shots: {
    id: string
    created_at: string
    path: string
    purchase_id: string | null
    parcel_id: string | null
  }
  settings: {
    id: boolean
    rate: number | null
    delay_days: number
  }
}

/** Описание базы для клиента Supabase. Обязательные поля и числа проверяет сама база. */
export type Database = {
  public: {
    Tables: {
      [Name in keyof Tables]: {
        Row: Tables[Name]
        Insert: Partial<Tables[Name]>
        Update: Partial<Tables[Name]>
        Relationships: []
      }
    }
    Views: { [_ in never]: never }
    Functions: {
      save_purchase: { Args: { p: object; p_id: string | null }; Returns: string }
      save_plan: { Args: { p: object; p_id: string | null }; Returns: string }
      delete_plan: { Args: { p_id: string }; Returns: undefined }
      add_payment: { Args: { p: object }; Returns: string }
      set_stage: { Args: { p_id: string; p_stage: Stage; p_given_on: string | null }; Returns: undefined }
      cancel_order: { Args: { p_id: string; p_items: 'own' | 'write_off' | null; p_cost_tyiyn: number }; Returns: undefined }
      save_parcel: { Args: { p: object; p_id: string | null; p_items: string[] }; Returns: string }
      attach_items: { Args: { p_parcel: string; p_items: string[] }; Returns: undefined }
      delete_purchase: { Args: { p_id: string }; Returns: undefined }
    }
  }
}
