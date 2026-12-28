import { monthSummary } from '../crm'
import type { Data } from './data'
import { CATEGORIES, type Expense } from './expenses'
import { orderViews, type OrderView } from './orders'
import { monthInput } from './views'

export type ExpenseLine = { key: string; label: string; note: string; on: string; tyiyn: number; to: string }
export type MonthView = {
  summary: ReturnType<typeof monthSummary>
  /** Выданные в этом месяце: из них складывается выручка. */
  orders: OrderView[]
  /** Складываются ровно в summary.expenses. */
  expenses: ExpenseLine[]
  /** Расходы заказов, которые ещё не выданы. Войдут в месяц выдачи. */
  waiting: ExpenseLine[]
}

export function monthView(data: Data, month: string): MonthView {
  const input = monthInput(data)
  const views = orderViews(data)
  const byId = new Map(views.map((view) => [view.order.id, view]))
  const inMonth = (date: string | null) => date !== null && date.startsWith(`${month}-`)
  const latest = (a: { on: string }, b: { on: string }) => b.on.localeCompare(a.on)
  const line = (row: Expense): ExpenseLine => ({
    key: row.id, label: CATEGORIES[row.category], on: row.spent_on, tyiyn: row.amount_tyiyn, to: `/expense/${row.id}`,
    note: [row.order_id && byId.get(row.order_id)?.client.name, row.comment].filter(Boolean).join(', '),
  })
  const expenses = new Map(data.expenses.map((row) => [row.id, row]))
  const loose = input.loose.filter((row) => inMonth(row.on)).map((row): ExpenseLine => {
    const expense = expenses.get(row.expenseId ?? '')
    return expense ? line(expense) : { key: `cargo-${row.itemId}`, label: 'Карго списанного товара', note: '', on: row.on, tyiyn: row.tyiyn, to: `/parcel/${row.parcelId}` }
  })
  const ofOrders = data.expenses.filter((row) => inMonth(byId.get(row.order_id ?? '')?.order.given_on ?? null)).map(line)
  return {
    summary: monthSummary(input.orders, input.loose, month),
    orders: views.filter((view) => inMonth(view.order.given_on)).sort((a, b) => b.order.given_on!.localeCompare(a.order.given_on!)),
    expenses: [...loose, ...ofOrders].sort(latest),
    waiting: data.expenses.filter((row) => {
      const order = byId.get(row.order_id ?? '')?.order
      return order && order.stage !== 'given' && order.stage !== 'cancelled'
    }).map(line).sort(latest),
  }
}

/** Месяцы для выбора, новые сверху: от первого с деньгами до текущего. */
export function monthsOf(data: Data, today: string): string[] {
  const { orders, loose } = monthInput(data)
  const used = [today, ...orders.flatMap((order) => order.givenOn ?? []), ...loose.map((row) => row.on)].map((date) => date.slice(0, 7)).sort()
  const months: string[] = []
  let [year, month] = used[0].split('-').map(Number)
  for (;;) {
    const current = `${year}-${String(month).padStart(2, '0')}`
    months.unshift(current)
    if (current >= used[used.length - 1]) return months
    if (month === 12) { year += 1; month = 1 } else month += 1
  }
}
