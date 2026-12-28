import { Link, useSearchParams } from 'react-router'
import { byNeed, PlanCard } from '../components/PlanCard'
import { Empty } from '../components/ui/Empty'
import { OrderRow } from '../components/ui/Row'
import { Waiting } from '../components/ui/Screen'
import { Tabs } from '../components/ui/Tabs'
import type { Data } from '../lib/db/data'
import { useFileUrls } from '../lib/db/files'
import { useData } from '../lib/db/useData'
import { clientOf, itemName, ordersMoney, STAGES } from '../lib/db/views'

type Tab = 'orders' | 'plan'

/** Пока простой список и пожелания клиентов. Вкладки по этапам и карточка заказа: задача 7. */
export function Orders() {
  const { data, failed, reload } = useData()
  const [params, setParams] = useSearchParams()
  return (
    <main className="page wide stack">
      <h1>Заказы</h1>
      {data ? <Lists data={data} tab={params.get('tab') === 'plan' ? 'plan' : 'orders'} setTab={(tab) => setParams(tab === 'plan' ? { tab } : {}, { replace: true })} />
        : <Waiting failed={failed} onRetry={() => void reload()} />}
      {data && failed && <p role="alert" className="alert">Не получилось обновить. Показано то, что загружено раньше.</p>}
    </main>
  )
}

function Lists({ data, tab, setTab }: { data: Data; tab: Tab; setTab: (tab: Tab) => void }) {
  const orders = data.orders.filter((order) => order.stage !== 'planned').sort((a, b) => b.created_at.localeCompare(a.created_at)).flatMap((order) => {
    const items = data.items.filter((item) => item.order_id === order.id)
    return items.length ? [{ order, items }] : []
  })
  const plannedIds = new Set(data.orders.filter((order) => order.stage === 'planned').map((order) => order.id))
  const planned = data.items.filter((item) => item.order_id !== null && plannedIds.has(item.order_id) && item.purchase_id === null).sort(byNeed)
  const money = ordersMoney(data)
  const urlOf = useFileUrls([...orders.map(({ items }) => items[0].photo_path), ...planned.map((item) => item.photo_path)])
  return (
    <>
      <Tabs label="Раздел" segment value={tab} onChange={setTab}
        items={[{ id: 'orders', label: 'Заказы', count: orders.length }, { id: 'plan', label: 'Планируется', count: planned.length }]} />
      {tab === 'plan' ? (
        <>
          {planned.length === 0
            ? <Empty text="Здесь будут пожелания клиентов, пока заказ не оформлен."><Link className="btn primary" to="/plan/new">Записать пожелание</Link></Empty>
            : <Link className="btn secondary" to="/plan/new">Записать пожелание</Link>}
          <div className="cards">
            {planned.map((item) => <PlanCard key={item.id} item={item} client={clientOf(data, item)?.name} photo={urlOf(item.photo_path)} />)}
          </div>
        </>
      ) : (
        <>
          {orders.length === 0 && <Empty text="Заказов пока нет."><Link className="btn primary" to="/add">Добавить заказ</Link></Empty>}
          <div>
            {orders.map(({ order, items }) => {
              const sum = money.get(order.id)!
              const rest = items.length > 1 ? ` и ещё ${items.length - 1}` : ''
              return (
                <OrderRow
                  key={order.id} to={`/item/${items[0].id}`} client={clientOf(data, items[0])?.name ?? ''}
                  item={`${itemName(items[0])}, ${items[0].qty}\u00a0шт${rest}`} stage={STAGES[order.stage]}
                  totalTyiyn={sum.totalTyiyn} debtTyiyn={sum.totalTyiyn - sum.paidTyiyn} photo={urlOf(items[0].photo_path)}
                />
              )
            })}
          </div>
        </>
      )}
    </>
  )
}
