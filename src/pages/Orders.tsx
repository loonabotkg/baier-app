import { Link, useSearchParams } from 'react-router'
import { ActiveOrders, activeOnly, OrderList } from '../components/ActiveOrders'
import { byNeed, PlanCard } from '../components/PlanCard'
import { Empty } from '../components/ui/Empty'
import { Icon } from '../components/ui/Icon'
import { Waiting } from '../components/ui/Screen'
import { Tabs } from '../components/ui/Tabs'
import type { Data } from '../lib/db/data'
import { useFileUrls } from '../lib/db/files'
import { orderViews } from '../lib/db/orders'
import { useData } from '../lib/db/useData'
import { clientOf } from '../lib/db/views'

type Tab = 'active' | 'plan' | 'done'

export function Orders() {
  const { data, failed, reload } = useData()
  const [params, setParams] = useSearchParams()
  const tab = params.get('tab')
  const way = data?.parcels.filter((row) => row.arrived_on === null).length ?? 0
  return (
    <main className="page wide stack">
      <header className="top">
        <h1>Заказы</h1>
        <div className="icons">
          <Link className="link-btn" to="/parcels">Посылки{way > 0 && ` ${way}`}</Link>
          <Link className="icon-btn" to="/search" aria-label="Поиск"><Icon name="search" size={20} /></Link>
        </div>
      </header>
      {data ? <Lists data={data} tab={tab === 'plan' || tab === 'done' ? tab : 'active'} setTab={(next) => setParams(next === 'active' ? {} : { tab: next }, { replace: true })} />
        : <Waiting failed={failed} onRetry={() => void reload()} />}
      {data && failed && <p role="alert" className="alert">Не получилось обновить. Показано то, что загружено раньше.</p>}
    </main>
  )
}

function Lists({ data, tab, setTab }: { data: Data; tab: Tab; setTab: (tab: Tab) => void }) {
  const views = orderViews(data)
  const active = activeOnly(views)
  const planned = views.filter((view) => view.order.stage === 'planned').flatMap((view) => view.items).sort(byNeed)
  const done = views.filter((view) => view.order.stage !== 'planned' && !active.includes(view))
  const list = tab === 'done' ? done : active
  const urlOf = useFileUrls(planned.map((item) => item.photo_path))
  return (
    <>
      <Tabs label="Раздел" segment value={tab} onChange={setTab}
        items={[{ id: 'active', label: 'В работе', count: active.length }, { id: 'plan', label: 'Планы', count: planned.length }, { id: 'done', label: 'Завершены', count: done.length }]} />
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
          {list.length === 0 && (tab === 'done' ? <Empty text="Здесь будут выданные и оплаченные заказы." />
            : <Empty text="Заказов в работе нет."><Link className="btn primary" to="/add">Добавить заказ</Link></Empty>)}
          {tab === 'done' ? <OrderList views={done} /> : <ActiveOrders views={active} />}
        </>
      )}
    </>
  )
}
