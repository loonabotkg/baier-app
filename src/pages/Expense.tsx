import { useState, type FormEvent } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router'
import { Button } from '../components/ui/Button'
import { Dialog } from '../components/ui/Dialog'
import { Empty } from '../components/ui/Empty'
import { Field, Select } from '../components/ui/Field'
import { Screen, Waiting } from '../components/ui/Screen'
import { Tabs } from '../components/ui/Tabs'
import type { Data } from '../lib/db/data'
import { CATEGORIES, deleteExpense, saveExpense, type Expense as ExpenseRow } from '../lib/db/expenses'
import { orderViews } from '../lib/db/orders'
import type { ExpenseCategory } from '../lib/db/types'
import { useData } from '../lib/db/useData'
import { formatSom, parseMoney } from '../lib/money'
import { today } from '../lib/text'
import { useDraft } from '../lib/useDraft'

/** Новый расход или правка прежнего. ?order: сразу для этого заказа. */
export function Expense() {
  const { id } = useParams()
  const [params] = useSearchParams()
  const { data, failed, reload } = useData()
  const expense = data?.expenses.find((row) => row.id === id)
  const orderId = params.get('order')
  return (
    <Screen title={id ? 'Расход' : 'Новый расход'} back={orderId ? `/order/${orderId}` : '/expenses'}>
      {!data ? <Waiting failed={failed} onRetry={() => void reload()} />
        : id && !expense ? <Empty text="Такого расхода нет." />
          : <ExpenseForm key={id ?? orderId ?? 'new'} data={data} expense={expense} orderId={orderId} reload={reload} />}
    </Screen>
  )
}

type Props = { data: Data; expense?: ExpenseRow; orderId: string | null; reload: () => Promise<unknown> }

function ExpenseForm({ data, expense, orderId, reload }: Props) {
  const navigate = useNavigate()
  const { value: form, restored, change, reset, forget } = useDraft(`expense:${expense?.id ?? orderId ?? 'new'}`, () => ({
    id: expense?.id ?? crypto.randomUUID(), category: expense?.category ?? 'packaging' as ExpenseCategory,
    amount: expense ? String(expense.amount_tyiyn / 100).replace('.', ',') : '', spentOn: expense?.spent_on ?? today(),
    orderId: expense?.order_id ?? orderId ?? '', comment: expense?.comment ?? '',
  }))
  const [tried, setTried] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [asking, setAsking] = useState(false)
  const views = orderViews(data)
  const linked = views.find((view) => view.order.id === form.orderId)
  const cancelled = linked?.order.stage === 'cancelled'
  const orders = views.filter((view) => view === linked || !['planned', 'cancelled'].includes(view.order.stage))
  const amount = parseMoney(form.amount)
  const wrong = !form.amount.trim() ? 'Введите сумму' : amount === null ? 'Введите число, например 150' : amount === 0 ? 'Сумма должна быть больше нуля' : undefined

  async function run(action: () => Promise<void>, message: string) {
    setBusy(true)
    setError(null)
    try {
      await action()
      forget()
      await reload()
      void navigate(orderId ? `/order/${orderId}` : `/expenses?month=${(linked?.order.given_on ?? form.spentOn).slice(0, 7)}`, { replace: true })
    } catch {
      setError(message)
      setBusy(false)
    }
  }
  function submit(event: FormEvent) {
    event.preventDefault()
    if (wrong || !amount || !form.spentOn) return setTried(true)
    void run(() => saveExpense({ id: form.id, category: form.category, amount_tyiyn: amount, spent_on: form.spentOn, order_id: linked?.order.id ?? null, comment: form.comment.trim() || null }, !expense),
      'Не получилось сохранить. Всё введённое осталось здесь. Проверьте интернет и повторите.')
  }
  return (
    <form className="stack" onSubmit={submit} noValidate>
      {restored && <div className="alert">Это незаконченная запись, она сохранилась на устройстве.{' '}<button type="button" className="link-btn" onClick={reset}>Начать заново</button></div>}
      <div className="wrap-tabs">
        <Tabs label="На что" value={form.category} onChange={(category) => change((f) => ({ ...f, category }))}
          items={(Object.keys(CATEGORIES) as ExpenseCategory[]).map((id) => ({ id, label: CATEGORIES[id] }))} />
      </div>
      <div className="btn-pair">
        <Field label="Сумма, сом" inputMode="decimal" autoComplete="off" value={form.amount} onChange={(e) => change((f) => ({ ...f, amount: e.target.value }))} error={tried ? wrong : undefined} />
        <Field label="Дата" type="date" value={form.spentOn} onChange={(e) => change((f) => ({ ...f, spentOn: e.target.value }))} error={tried && !form.spentOn ? 'Укажите дату' : undefined} />
      </div>
      {cancelled ? <p className="note">Отменённый заказ: {linked.client.name}, {linked.title}</p> : (
        <Select label="Заказ, если расход для него" value={linked?.order.id ?? ''} onChange={(e) => change((f) => ({ ...f, orderId: e.target.value }))}>
          <option value="">Без заказа</option>
          {orders.map((view) => <option key={view.order.id} value={view.order.id}>{view.client.name}: {view.title}</option>)}
        </Select>
      )}
      <p className="note">{linked && !cancelled
        ? linked.order.given_on ? 'Расход уменьшит прибыль этого заказа и месяца, когда он выдан.' : 'Расход уменьшит прибыль этого заказа. В итог месяца он войдёт, когда заказ будет выдан.'
        : 'Расход войдёт в месяц своей даты.'}</p>
      <Field label="Комментарий" autoComplete="off" value={form.comment} onChange={(e) => change((f) => ({ ...f, comment: e.target.value }))} />
      {error && !asking && <p role="alert" className="alert">{error}</p>}
      <Button type="submit" wide disabled={busy}>Сохранить</Button>
      {expense && <Button variant="secondary" wide onClick={() => setAsking(true)}>Удалить</Button>}
      {expense && asking && (
        <Dialog title="Удалить расход?" confirm="Удалить" busy={busy} error={error} onClose={() => setAsking(false)}
          text={`${CATEGORIES[expense.category]}, ${formatSom(expense.amount_tyiyn)}. Прибыль пересчитается без него. Вернуть запись будет нельзя.`}
          onConfirm={() => void run(() => deleteExpense(expense.id), 'Не получилось удалить. Проверьте интернет и повторите.')} />
      )}
    </form>
  )
}
