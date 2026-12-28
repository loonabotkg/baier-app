import { Link } from 'react-router'
import { Empty } from '../components/ui/Empty'
import { OrderRow } from '../components/ui/Row'
import { Waiting } from '../components/ui/Screen'
import { useFileUrls } from '../lib/db/files'
import { useData } from '../lib/db/useData'
import { itemName, ordersMoney, STAGES } from '../lib/db/views'

/** Пока простой список, чтобы сохранённые заказы было видно. Вкладки по этапам и карточка заказа: задача 7. */
export function Orders() {
  const { data, failed, reload } = useData()
  const orders = [...(data?.orders ?? [])].sort((a, b) => b.created_at.localeCompare(a.created_at)).flatMap((order) => {
    const items = data!.items.filter((item) => item.order_id === order.id)
    return items.length ? [{ order, items }] : []
  })
  const money = data && ordersMoney(data)
  const urlOf = useFileUrls(orders.map(({ items }) => items[0].photo_path))
  return (
    <main className="page wide stack">
      <h1>Заказы</h1>
      {!data ? <Waiting failed={failed} onRetry={() => void reload()} /> : orders.length === 0 && (
        <Empty text="Заказов пока нет."><Link className="btn primary" to="/add">Добавить заказ</Link></Empty>
      )}
      <div>
        {orders.map(({ order, items }) => {
          const sum = money!.get(order.id)!
          const rest = items.length > 1 ? ` и ещё ${items.length - 1}` : ''
          return (
            <OrderRow
              key={order.id} to={`/item/${items[0].id}`} client={data!.clients.find((row) => row.id === order.client_id)?.name ?? ''}
              item={`${itemName(items[0])}, ${items[0].qty}\u00a0шт${rest}`} stage={STAGES[order.stage]}
              totalTyiyn={sum.totalTyiyn} debtTyiyn={sum.totalTyiyn - sum.paidTyiyn} photo={urlOf(items[0].photo_path)}
            />
          )
        })}
      </div>
    </main>
  )
}
