import { useEffect, useState } from 'react'
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router'
import { OrderList } from '../components/ActiveOrders'
import { PlanCard } from '../components/PlanCard'
import { IconButton } from '../components/ui/Button'
import { Empty } from '../components/ui/Empty'
import { Waiting } from '../components/ui/Screen'
import { Tabs } from '../components/ui/Tabs'
import type { Data } from '../lib/db/data'
import { useFileUrls } from '../lib/db/files'
import { MIN_QUERY, searchAll } from '../lib/db/search'
import { useData } from '../lib/db/useData'
import { itemCosts } from '../lib/db/views'
import { ClientLine } from './Clients'
import { BoughtCard } from './Mine'

const DELAY = 250
type Tab = 'all' | 'mine' | 'orders'

/** Общий поиск. Запрос хранится в адресе: после возврата из карточки он на месте. */
export function Search() {
  const { data, failed, reload } = useData()
  const navigate = useNavigate()
  const { key } = useLocation()
  const [params, setParams] = useSearchParams()
  const query = params.get('q') ?? ''
  const [text, setText] = useState(query)
  useEffect(() => {
    if (text === query) return
    const timer = setTimeout(() => setParams(text ? { q: text } : {}, { replace: true }), DELAY)
    return () => clearTimeout(timer)
  }, [text, query, setParams])
  return (
    <main className="page stack">
      <header className="top inner">
        <IconButton icon="back" label="Назад" onClick={() => void (key === 'default' ? navigate('/home', { replace: true }) : navigate(-1))} />
        <div className="field" style={{ flex: 1, minWidth: 0 }}>
          <input type="search" aria-label="Поиск" placeholder="Найти" autoComplete="off" autoFocus={!query} value={text} onChange={(e) => setText(e.target.value)} />
        </div>
      </header>
      <h1 className="visually-hidden">Поиск</h1>
      <p className="note">Товар, клиент, продавец, номер заказа или трек</p>
      {!data ? <Waiting failed={failed} onRetry={() => void reload()} /> : query.trim().length >= MIN_QUERY && <Results data={data} query={query} />}
      {data && failed && <p role="alert" className="alert">Не получилось обновить. Показано то, что загружено раньше.</p>}
    </main>
  )
}

function Results({ data, query }: { data: Data; query: string }) {
  const [tab, setTab] = useState<Tab>('all')
  const { mine, orders, clients } = searchAll(data, query)
  const urlOf = useFileUrls(mine.map((item) => item.photo_path))
  const costs = itemCosts(data)
  const total = mine.length + orders.length + clients.length
  if (total === 0) return <Empty text="Ничего не нашлось."><Link className="btn primary" to="/add">Добавить заказ</Link></Empty>
  const showMine = tab !== 'orders' && mine.length > 0
  const showOrders = tab !== 'mine' && orders.length > 0
  return (
    <>
      <Tabs label="Где искать" value={tab} onChange={setTab}
        items={[{ id: 'all', label: 'Все', count: total }, { id: 'mine', label: 'Моё', count: mine.length }, { id: 'orders', label: 'Заказы', count: orders.length }]} />
      {showMine && (
        <section className="stack">
          <h2>Моё</h2>
          {mine.map((item) => (item.purchase_id
            ? <BoughtCard key={item.id} item={item} cost={costs.get(item.id)} photo={urlOf(item.photo_path)} />
            : <PlanCard key={item.id} item={item} photo={urlOf(item.photo_path)} />))}
        </section>
      )}
      {showOrders && <section className="stack"><h2>Заказы клиентов</h2><OrderList views={orders} /></section>}
      {tab === 'all' && clients.length > 0 && <section className="stack"><h2>Клиенты</h2><div>{clients.map((view) => <ClientLine key={view.client.id} view={view} />)}</div></section>}
      {((tab === 'mine' && !showMine) || (tab === 'orders' && !showOrders)) && <p className="note">Здесь ничего не нашлось.</p>}
    </>
  )
}
