import { useState } from 'react'
import { Link, useParams } from 'react-router'
import { ClientDialog } from '../components/ClientDialog'
import { MessageDialog } from '../components/MessageDialog'
import { OrderLine } from '../components/OrderLine'
import { byNeed, PlanCard } from '../components/PlanCard'
import { Button } from '../components/ui/Button'
import { Empty } from '../components/ui/Empty'
import { MoneyCard } from '../components/ui/MoneyCard'
import { ProductPic } from '../components/ui/ProductPic'
import { Row } from '../components/ui/Row'
import { Screen, Waiting } from '../components/ui/Screen'
import type { Data } from '../lib/db/data'
import { useFileUrls } from '../lib/db/files'
import { clientView, type ClientView } from '../lib/db/orders'
import { useData } from '../lib/db/useData'
import { reminder } from '../lib/messages'
import { formatSom } from '../lib/money'
import { paymentLabel } from './Order'

export function Client() {
  const { id = '' } = useParams()
  const { data, failed, reload } = useData()
  const view = data ? clientView(data, id) : undefined
  return (
    <Screen title="Клиент" back="/clients">
      {!data ? <Waiting failed={failed} onRetry={() => void reload()} />
        : view ? <Details key={id} data={data} view={view} reload={reload} /> : <Empty text="Такого клиента нет." />}
    </Screen>
  )
}

function Details({ data, view, reload }: { data: Data; view: ClientView; reload: () => Promise<unknown> }) {
  const [editing, setEditing] = useState(false)
  const [writing, setWriting] = useState(false)
  const { client, orders, planned, payments, debtTyiyn, totalTyiyn, earned } = view
  const wishes = planned.flatMap((row) => row.items).sort(byNeed)
  const urlOf = useFileUrls([...orders.map((row) => row.items[0]?.photo_path ?? null), ...wishes.map((item) => item.photo_path)])
  const counted = orders.filter((row) => row.order.stage !== 'cancelled').length
  return (
    <>
      <div className="top inner">
        <ProductPic name={client.name} size={68} />
        <div style={{ minWidth: 0 }}>
          <h2 className="pre">{client.name}</h2>
          {client.contact && <p className="note pre">{client.contact}</p>}
          <button type="button" className="link-btn" onClick={() => setEditing(true)}>Изменить</button>
        </div>
      </div>
      {client.note && <p className="pre">{client.note}</p>}
      <div className="btn-pair">
        <MoneyCard small label={debtTyiyn < 0 ? 'Аванс клиента' : 'Долг'} tyiyn={Math.abs(debtTyiyn)} />
        <MoneyCard small soft label={`${earned.tyiyn < 0 ? 'Убыток' : 'Заработано'}${earned.approx ? ' ≈' : ''}`} tyiyn={Math.abs(earned.tyiyn)} />
      </div>
      {debtTyiyn > 0 && <Button variant="secondary" wide onClick={() => setWriting(true)}>Напомнить о долге</Button>}
      {earned.approx && <p className="note">Заработок предварительный: у части заказов ещё нет точного карго.</p>}

      <section>
        <div className="top"><h2>Заказы</h2>{counted > 0 && <span className="note">{counted} на {formatSom(totalTyiyn)}</span>}</div>
        {orders.length === 0 && <p className="note">Заказов пока нет.</p>}
        <div style={{ paddingTop: 12 }}>{orders.map((row) => <OrderLine key={row.order.id} view={row} onClientPage photo={urlOf(row.items[0]?.photo_path ?? null)} />)}</div>
      </section>
      {wishes.length > 0 && (
        <section className="stack">
          <h2>Пожелания</h2>
          {wishes.map((item) => <PlanCard key={item.id} item={item} photo={urlOf(item.photo_path)} />)}
        </section>
      )}
      {payments.length > 0 && (
        <section>
          <h2>Платежи</h2>
          <dl className="rows">{payments.map((row) => <Row key={row.id} label={paymentLabel(row)}>{formatSom(row.kind === 'refund' ? -row.amount_tyiyn : row.amount_tyiyn)}</Row>)}</dl>
        </section>
      )}
      <div className="btn-pair">
        <Link className="btn secondary" to={`/plan/new?client=${client.id}`}>Пожелание</Link>
        <Link className="btn primary" to={`/add?client=${client.id}`}>Новый заказ</Link>
      </div>
      {writing && <MessageDialog contact={client.contact} messages={[{ id: 'debt', label: 'Долг', text: reminder(client.name, orders, debtTyiyn) }]} onClose={() => setWriting(false)} />}
      {editing && <ClientDialog client={client} clients={data.clients} reload={reload} onClose={() => setEditing(false)} />}
    </>
  )
}
