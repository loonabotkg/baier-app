import { useState } from 'react'
import { addPayment, cancelOrder, deletePayment, setStage, writeOffCost, type OrderView, type Payment } from '../lib/db/orders'
import type { ItemCost } from '../lib/db/views'
import { STAGES } from '../lib/db/views'
import type { Stage } from '../lib/crm'
import { formatSom, parseMoney } from '../lib/money'
import { formatDate, today } from '../lib/text'
import { Dialog } from './ui/Dialog'
import { Field } from './ui/Field'

type Props = { view: OrderView; reload: () => Promise<unknown>; onClose: () => void }

/** Общее для окон: выполнить, обновить данные, закрыть. При ошибке окно остаётся с введённым. */
function useAction({ reload, onClose }: Pick<Props, 'reload' | 'onClose'>) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  async function run(action: () => Promise<void>) {
    setBusy(true)
    setError(null)
    try {
      await action()
      await reload()
      onClose()
    } catch {
      setError('Не получилось сохранить. Проверьте интернет и повторите.')
      setBusy(false)
    }
  }
  return { busy, error, run }
}

export function PaymentDialog({ view, kind, reload, onClose }: Props & { kind: Payment['kind'] }) {
  const { busy, error, run } = useAction({ reload, onClose })
  // Номер платежа задан заранее: повторное нажатие не запишет его дважды.
  const [id] = useState(() => crypto.randomUUID())
  const [amount, setAmount] = useState('')
  const [paidOn, setPaidOn] = useState(today)
  const [comment, setComment] = useState('')
  const [tried, setTried] = useState(false)
  const refund = kind === 'refund'
  const value = parseMoney(amount)
  const wrong = !value ? 'Введите сумму'
    : refund && value > view.money.paidTyiyn ? `Получено только ${formatSom(view.money.paidTyiyn)}` : undefined
  const hint = refund ? `Получено от клиента ${formatSom(view.money.paidTyiyn)}` : view.debtTyiyn > 0 ? `Осталось доплатить ${formatSom(view.debtTyiyn)}` : undefined
  function save() {
    if (!value || wrong || !paidOn) return setTried(true)
    void run(() => addPayment({ id, order_id: view.order.id, amount_tyiyn: value, kind, paid_on: paidOn, comment: comment.trim() || null }))
  }
  return (
    <Dialog title={refund ? 'Возврат клиенту' : 'Оплата'} text={hint} confirm="Записать" busy={busy} error={error} onConfirm={save} onClose={onClose}>
      <Field label="Сумма, сом" inputMode="decimal" autoComplete="off" value={amount} onChange={(e) => setAmount(e.target.value)} error={tried ? wrong : undefined} />
      <Field label="Дата" type="date" value={paidOn} onChange={(e) => setPaidOn(e.target.value)} error={tried && !paidOn ? 'Укажите дату' : undefined} />
      <Field label="Комментарий" autoComplete="off" value={comment} onChange={(e) => setComment(e.target.value)} />
    </Dialog>
  )
}

export function DeletePaymentDialog({ payment, reload, onClose }: Omit<Props, 'view'> & { payment: Payment }) {
  const { busy, error, run } = useAction({ reload, onClose })
  return (
    <Dialog
      title={payment.kind === 'refund' ? 'Удалить возврат?' : 'Удалить оплату?'} confirm="Удалить" busy={busy} error={error}
      text={`${formatSom(payment.amount_tyiyn)} от ${formatDate(payment.paid_on)}. Удаляйте, только если записали по ошибке.`}
      onConfirm={() => void run(() => deletePayment(payment.id))} onClose={onClose}
    />
  )
}

export function StageDialog({ view, reload, onClose }: Props) {
  const { busy, error, run } = useAction({ reload, onClose })
  const [stage, setNext] = useState<Stage>(view.order.stage)
  const [givenOn, setGivenOn] = useState(view.order.given_on ?? today())
  const bought = view.items.some((item) => item.purchase_id !== null)
  // Некупленный товар нельзя выдать: прибыль считалась бы без себестоимости.
  const stages: Stage[] = bought ? ['advance', 'bought', 'transit', 'ready', 'given'] : ['planned', 'advance']
  return (
    <Dialog title="Этап заказа" confirm="Сохранить" busy={busy} error={error} onClose={onClose}
      onConfirm={() => (stage !== 'given' || givenOn) && void run(() => setStage(view.order.id, stage, givenOn))}>
      <div role="radiogroup" aria-label="Этап заказа">
        {stages.map((id) => (
          <label key={id} className="check"><input type="radio" name="stage" checked={stage === id} onChange={() => setNext(id)} />{STAGES[id]}</label>
        ))}
      </div>
      {!bought && <p className="note">Остальные этапы появятся, когда нажмёте «Купил».</p>}
      {stage === 'given' && (
        <>
          <Field label="Дата выдачи" type="date" value={givenOn} onChange={(e) => setGivenOn(e.target.value)} error={givenOn ? undefined : 'Укажите дату'} />
          <p className="note">По этой дате заказ попадёт в прибыль месяца.{view.debtTyiyn > 0 && ` Клиент ещё должен ${formatSom(view.debtTyiyn)}.`}</p>
        </>
      )}
    </Dialog>
  )
}

export function CancelDialog({ view, costs, reload, onClose }: Props & { costs: Map<string, ItemCost> }) {
  const { busy, error, run } = useAction({ reload, onClose })
  const [itemsTo, setItemsTo] = useState<'own' | 'write_off'>('own')
  const bought = view.items.some((item) => item.purchase_id !== null)
  const cost = formatSom(writeOffCost(view.items, costs))
  const cargo = view.items.reduce((sum, item) => sum + (costs.get(item.id)?.state === 'exact' ? (costs.get(item.id)!.cargoTyiyn ?? 0) : 0), 0)
  return (
    <Dialog
      title="Отменить заказ?" confirm="Отменить заказ" busy={busy} error={error} onClose={onClose}
      text={`${view.client.name}: ${view.title}. Вернуть заказ в работу будет нельзя.`}
      onConfirm={() => void run(() => cancelOrder(view.order.id, bought ? itemsTo : null))}
    >
      {bought && (
        <div role="radiogroup" aria-label="Куда деть товар">
          <label className="check"><input type="radio" name="items" checked={itemsTo === 'own'} onChange={() => setItemsTo('own')} />Оставить товар себе</label>
          <label className="check"><input type="radio" name="items" checked={itemsTo === 'write_off'} onChange={() => setItemsTo('write_off')} />Списать в убыток</label>
          <p className="note">{itemsTo === 'own' ? 'Товар перейдёт в «Моё» и в расходы не попадёт.' : `В расходы запишется ${cost}.${cargo > 0 ? ` Карго ${formatSom(cargo)} тоже останется в расходах.` : ''}`}</p>
        </div>
      )}
      {view.money.paidTyiyn > 0 && <p className="note">Клиент заплатил {formatSom(view.money.paidTyiyn)}. Когда вернёте деньги, запишите возврат в этом заказе.</p>}
    </Dialog>
  )
}
