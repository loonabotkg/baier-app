import type { OrderView } from '../lib/db/orders'
import { STAGES } from '../lib/db/views'
import { OrderRow } from './ui/Row'

/** Строка заказа в списке. onClientPage: имя клиента и так в заголовке экрана. */
export function OrderLine({ view, photo, onClientPage }: { view: OrderView; photo?: string; onClientPage?: boolean }) {
  const { order, client, title, money, debtTyiyn } = view
  return (
    <OrderRow
      to={`/order/${order.id}`} client={onClientPage ? title : client.name} item={onClientPage ? '' : title} stage={STAGES[order.stage]}
      totalTyiyn={money.totalTyiyn} debtTyiyn={debtTyiyn} cancelled={order.stage === 'cancelled'} photo={photo}
    />
  )
}
