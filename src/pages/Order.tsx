import { useState } from 'react'
import { Link, useParams } from 'react-router'
import { MessageDialog } from '../components/MessageDialog'
import { CancelDialog, DeletePaymentDialog, PaymentDialog, StageDialog } from '../components/OrderDialogs'
import { Action } from '../components/ui/Action'
import { Empty } from '../components/ui/Empty'
import { MoneyCard } from '../components/ui/MoneyCard'
import { ProductPic } from '../components/ui/ProductPic'
import { Row } from '../components/ui/Row'
import { Screen, Waiting } from '../components/ui/Screen'
import { StageBar } from '../components/ui/StageBar'
import type { Data } from '../lib/db/data'
import { CATEGORIES } from '../lib/db/expenses'
import { useFileUrls } from '../lib/db/files'
import { orderView, type OrderView, type Payment } from '../lib/db/orders'
import { useData } from '../lib/db/useData'
import { itemCosts, itemName, parcelStatus, PLATFORMS, pricingOf, variantOf, type Item } from '../lib/db/views'
import { KIND_LABELS, messageFor, messageKinds } from '../lib/messages'
import { formatSom } from '../lib/money'
import { formatDate } from '../lib/text'

export function Order() {
  const { id = '' } = useParams()
  const { data, failed, reload } = useData()
  const view = data ? orderView(data, id) : undefined
  return (
    <Screen title={view ? `Заказ: ${view.client.name}` : 'Заказ'} back="/orders">
      {!data ? <Waiting failed={failed} onRetry={() => void reload()} />
        : view ? <Details key={id} data={data} view={view} reload={reload} /> : <Empty text="Такого заказа нет." />}
    </Screen>
  )
}

type Open = 'message' | 'payment' | 'refund' | 'stage' | 'cancel' | Payment | null

function Details({ data, view, reload }: { data: Data; view: OrderView; reload: () => Promise<unknown> }) {
  const [open, setOpen] = useState<Open>(null)
  const { order, client, items, money, parcels, payments, debtTyiyn, profit } = view
  const urlOf = useFileUrls(items.map((item) => item.photo_path))
  const cancelled = order.stage === 'cancelled'
  const spent = cancelled ? [] : data.expenses.filter((row) => row.order_id === order.id)
  const wished = items.filter((item) => item.purchase_id === null)
  const purchaseIds = [...new Set(items.flatMap((item) => item.purchase_id ?? []))]
  const qty = items.reduce((sum, item) => sum + item.qty, 0)
  const cargo = money.cargoTyiyn ?? money.estCargoTyiyn
  // Процент и сумма сверху зависят от себестоимости, а она без карго ещё неполная.
  const approx = money.cargoTyiyn === null && items.some((item) => item.pricing_mode !== 'per_unit')
  const kinds = messageKinds(view)
  const close = { reload, onClose: () => setOpen(null) }

  return (
    <>
      <section className="stack">
        {items.map((item) => <Product key={item.id} data={data} item={item} photo={urlOf(item.photo_path)} linked={!cancelled || item.purchase_id !== null} />)}
        {order.note && <p className="note pre">{order.note}</p>}
      </section>
      <StageBar stage={order.stage} paid={money.totalTyiyn > 0 && debtTyiyn <= 0} />
      {!cancelled && parcels.map((parcel) => (
        <Link key={parcel.id} className="link-btn" to={`/parcel/${parcel.id}`}>Посылка {parcel.track_numbers.join(', ')}: {parcelStatus(data, parcel).toLowerCase()}</Link>
      ))}
      {order.given_on && <p className="note">Выдан {formatDate(order.given_on)}</p>}

      {!cancelled && profit && (
        <MoneyCard
          label={`${profit.tyiyn < 0 ? 'Убыток' : 'Прибыль'}${profit.state === 'approx' ? ' примерно' : profit.state === 'no_cargo' ? ' без учёта карго' : money.refined ? ', уточнено' : ''}`}
          tyiyn={Math.abs(profit.tyiyn)}
          aside={qty > 1 && <>{formatSom(Math.round(Math.abs(profit.tyiyn) / qty))}<br />со штуки</>}
        />
      )}

      {!cancelled && (profit || money.totalTyiyn > 0) && (
        <dl className="rows">
          <Row label={`Клиент платит${approx ? ' примерно' : ''}${perUnit(items)}`}>{formatSom(money.totalTyiyn)}</Row>
          {profit && <Row label="Товар и доставка по Китаю">{formatSom(-money.goodsTyiyn)}</Row>}
          {profit && <Row label={money.cargoTyiyn === null && cargo !== null ? 'Карго примерно' : 'Карго'}>{cargo === null ? 'пока неизвестно' : formatSom(-cargo)}</Row>}
          {money.expensesTyiyn > 0 && <Row label="Расходы">{formatSom(-money.expensesTyiyn)}</Row>}
        </dl>
      )}
      {spent.length > 0 && (
        <div>
          {spent.map((row) => <Link key={row.id} className="row pay" to={`/expense/${row.id}`}><span>{CATEGORIES[row.category]}<span className="note"><br />{formatDate(row.spent_on)}</span></span><b>{formatSom(row.amount_tyiyn)}</b></Link>)}
        </div>
      )}
      {cancelled && money.expensesTyiyn > 0 && <dl className="rows"><Row label="Списано в убыток">{formatSom(money.expensesTyiyn + (money.cargoTyiyn ?? 0))}</Row></dl>}

      <section>
        <h2>Оплата</h2>
        {payments.map((row) => (
          <button key={row.id} type="button" className="row pay" onClick={() => setOpen(row)} aria-label={`${paymentLabel(row)}, ${formatSom(row.amount_tyiyn)}. Удалить`}>
            <span>{paymentLabel(row)}</span><b>{formatSom(row.kind === 'refund' ? -row.amount_tyiyn : row.amount_tyiyn)}</b>
          </button>
        ))}
        <Balance view={view} />
      </section>

      {wished.map((item) => !cancelled && <Link key={item.id} className="btn primary" to={`/add?from=${item.id}`}>Купил{wished.length > 1 && `: ${itemName(item)}`}</Link>)}
      <nav className="actions" aria-label="Действия">
        {!cancelled && <Action icon="flag" label="Этап" short="Этап" onClick={() => setOpen('stage')} />}
        {!cancelled && <Action icon="payment" label="Внести оплату" short="Оплата" primary={wished.length === 0} onClick={() => setOpen('payment')} />}
        {kinds.length > 0 && <Action icon="message" label="Написать клиенту" short="Написать" onClick={() => setOpen('message')} />}
        {!cancelled && wished.map((item) => <Action key={item.id} icon="pencil" short="Изменить" label={`Изменить${wished.length > 1 ? `: ${itemName(item)}` : ''}`} to={`/plan/${item.id}`} />)}
        {!cancelled && purchaseIds.map((id, i) => <Action key={id} icon="pencil" short="Изменить" label={`Изменить${purchaseIds.length > 1 ? ` покупку ${i + 1}` : ''}`} to={`/purchase/${id}`} />)}
        {!cancelled && items.some((item) => item.purchase_id !== null && item.parcel_id === null) && <Action icon="truck" label="Добавить посылку" short="Посылка" to={`/parcel/new?order=${order.id}`} />}
        {!cancelled && order.stage !== 'planned' && <Action icon="receipt" label="Записать расход" short="Расход" to={`/expense/new?order=${order.id}`} />}
        <Action icon="person" label="Карточка клиента" short="Клиент" to={`/client/${client.id}`} />
        {money.paidTyiyn > 0 && <Action icon="refund" label="Записать возврат" short="Возврат" onClick={() => setOpen('refund')} />}
        {!cancelled && <Action icon="cancel" label="Отменить заказ" short="Отменить" onClick={() => setOpen('cancel')} />}
      </nav>

      {(open === 'payment' || open === 'refund') && <PaymentDialog view={view} kind={open} {...close} />}
      {open === 'message' && <MessageDialog contact={client.contact} messages={kinds.map((kind) => ({ id: kind, label: KIND_LABELS[kind], text: messageFor(kind, view) }))} onClose={() => setOpen(null)} />}
      {open === 'stage' && <StageDialog view={view} {...close} />}
      {open === 'cancel' && <CancelDialog view={view} costs={itemCosts(data)} {...close} />}
      {open !== null && typeof open === 'object' && <DeletePaymentDialog payment={open} {...close} />}
    </>
  )
}

export const paymentLabel = (row: Payment) => `${row.kind === 'refund' ? 'Возврат' : row.comment || 'Оплата'}, ${formatDate(row.paid_on)}${row.kind === 'refund' && row.comment ? `, ${row.comment}` : ''}`

/** ', 12 × 300 сом', если в заказе один товар с ценой за штуку. */
function perUnit(items: Item[]): string {
  const pricing = items.length === 1 ? pricingOf(items[0]) : null
  return pricing?.mode === 'per_unit' ? `, ${items[0].qty} × ${formatSom(pricing.unitPriceTyiyn).replace(/\u00a0сом$/, '')}` : ''
}

function Balance({ view: { order, money, debtTyiyn, payments } }: { view: OrderView }) {
  if (debtTyiyn > 0) return <dl><Row label="Осталось доплатить" marked>{formatSom(debtTyiyn)}</Row></dl>
  if (debtTyiyn < 0) return <dl><Row label={order.stage === 'cancelled' ? 'Вернуть клиенту' : 'Аванс клиента'} marked>{formatSom(-debtTyiyn)}</Row></dl>
  if (payments.length === 0) return <p className="note">Оплат пока нет.</p>
  return <p className="note" style={{ paddingTop: 12 }}>{money.totalTyiyn > 0 ? 'Оплачен полностью.' : 'Расчёт закрыт.'}</p>
}

function Product({ data, item, photo, linked }: { data: Data; item: Item; photo?: string; linked: boolean }) {
  const buy = data.purchases.find((row) => row.id === item.purchase_id)
  const body = (
    <>
      <ProductPic src={photo} name={itemName(item)} size={84} />
      <div style={{ minWidth: 0 }}>
        <h3 className="pre">{itemName(item)}</h3>
        <p className="note">{[variantOf(item.params), `${item.qty}\u00a0шт`].filter(Boolean).join(', ')}</p>
        {buy && <p className="note">{PLATFORMS[buy.platform]}{buy.ordered_on && `, ${formatDate(buy.ordered_on)}`}</p>}
        {item.wish && <p className="note clamp">{item.wish}</p>}
        {!buy && item.needed_by && <p className="note">Нужно к {formatDate(item.needed_by)}</p>}
        {!buy && item.budget_tyiyn !== null && <p className="note">Бюджет {formatSom(item.budget_tyiyn)}</p>}
      </div>
    </>
  )
  const className = 'top inner product'
  return linked ? <Link className={className} to={buy ? `/item/${item.id}` : `/plan/${item.id}`}>{body}</Link> : <div className={className}>{body}</div>
}
