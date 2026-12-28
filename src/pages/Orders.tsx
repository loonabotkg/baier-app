import { useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { OrderLine } from '../components/OrderLine'
import { byNeed, PlanCard } from '../components/PlanCard'
import { Empty } from '../components/ui/Empty'
import { Waiting } from '../components/ui/Screen'
import { Tabs } from '../components/ui/Tabs'
import { isActive, type Stage } from '../lib/crm'
import type { Data } from '../lib/db/data'
import { useFileUrls } from '../lib/db/files'
import { orderViews } from '../lib/db/orders'
import { useData } from '../lib/db/useData'
import { clientOf } from '../lib/db/views'

type Tab = 'active' | 'plan' | 'done'
const CHIPS: [Stage, string][] = [['advance', 'Аванс'], ['bought', 'Выкуплен'], ['transit', 'В пути'], ['ready', 'Готов'], ['given', 'Выдан, долг']]

export function Orders() {
  const { data, failed, reload } = useData()
  const [params, setParams] = useSearchParams()
  const tab = params.get('tab')
  const way = data?.parcels.filter((row) => row.arrived_on === null).length ?? 0
  return (
    <main className="page wide stack">
      <header className="top"><h1>Заказы</h1><Link className="link-btn" to="/parcels">Посылки{way > 0 && ` ${way}`}</Link></header>
      {data ? <Lists data={data} tab={tab === 'plan' || tab === 'done' ? tab : 'active'} setTab={(next) => setParams(next === 'active' ? {} : { tab: next }, { replace: true })} />
        : <Waiting failed={failed} onRetry={() => void reload()} />}
      {data && failed && <p role="alert" className="alert">Не получилось обновить. Показано то, что загружено раньше.</p>}
    </main>
  )
}

function Lists({ data, tab, setTab }: { data: Data; tab: Tab; setTab: (tab: Tab) => void }) {
  const [stage, setStage] = useState<Stage | 'all'>('all')
  const views = orderViews(data)
  const active = views.filter((view) => isActive({ stage: view.order.stage, debtTyiyn: view.debtTyiyn }))
  const planned = views.filter((view) => view.order.stage === 'planned').flatMap((view) => view.items).sort(byNeed)
  const done = views.filter((view) => view.order.stage !== 'planned' && !active.includes(view))
  const chips = CHIPS.map(([id, label]) => ({ id, label, count: active.filter((view) => view.order.stage === id).length })).filter((chip) => chip.count > 0)
  // Последний заказ этапа ушёл дальше: показываем все.
  const chosen = chips.some((chip) => chip.id === stage) ? stage : 'all'
  const list = tab === 'done' ? done : active.filter((view) => chosen === 'all' || view.order.stage === chosen)
  const urlOf = useFileUrls([...list.map((view) => view.items[0]?.photo_path ?? null), ...planned.map((item) => item.photo_path)])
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
          {tab === 'active' && chips.length > 1 && <div className="wrap-tabs"><Tabs label="Этап" value={chosen} onChange={setStage} items={[{ id: 'all', label: 'Все' }, ...chips]} /></div>}
          {list.length === 0 && (tab === 'done' ? <Empty text="Здесь будут выданные и оплаченные заказы." />
            : <Empty text="Заказов в работе нет."><Link className="btn primary" to="/add">Добавить заказ</Link></Empty>)}
          <div>{list.map((view) => <OrderLine key={view.order.id} view={view} photo={urlOf(view.items[0]?.photo_path ?? null)} />)}</div>
        </>
      )}
    </>
  )
}
