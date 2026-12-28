import { useState } from 'react'
import { useNavigate } from 'react-router'
import { ClientDialog } from '../components/ClientDialog'
import { Button } from '../components/ui/Button'
import { Empty } from '../components/ui/Empty'
import { ClientRow } from '../components/ui/Row'
import { Waiting } from '../components/ui/Screen'
import type { Data } from '../lib/db/data'
import { clientViews, type ClientView } from '../lib/db/orders'
import { useData } from '../lib/db/useData'
import { matches, plural } from '../lib/text'

export function Clients() {
  const { data, failed, reload } = useData()
  return (
    <main className="page wide stack">
      <h1>Клиенты</h1>
      {data ? <List data={data} reload={reload} /> : <Waiting failed={failed} onRetry={() => void reload()} />}
      {data && failed && <p role="alert" className="alert">Не получилось обновить. Показано то, что загружено раньше.</p>}
    </main>
  )
}

function List({ data, reload }: { data: Data; reload: () => Promise<unknown> }) {
  const navigate = useNavigate()
  const [query, setQuery] = useState('')
  const [adding, setAdding] = useState(false)
  const views = clientViews(data)
  const shown = views.filter(({ client }) => matches(query, [client.name, client.contact, client.note]))
  return (
    <>
      {views.length > 0 && <div className="field"><input type="search" aria-label="Найти" placeholder="Найти" value={query} onChange={(e) => setQuery(e.target.value)} /></div>}
      {views.length === 0 ? <Empty text="Клиентов пока нет."><Button onClick={() => setAdding(true)}>Добавить клиента</Button></Empty>
        : <Button variant="secondary" onClick={() => setAdding(true)}>Добавить клиента</Button>}
      {views.length > 0 && shown.length === 0 && <Empty text="Никого не нашлось." />}
      <div>
        {shown.map((view) => <ClientLine key={view.client.id} view={view} />)}
      </div>
      {adding && <ClientDialog clients={data.clients} reload={reload} onClose={() => setAdding(false)} onSaved={(id) => void navigate(`/client/${id}`)} />}
    </>
  )
}

export function ClientLine({ view: { client, orders, planned, debtTyiyn } }: { view: ClientView }) {
  const about = [orders.length && `${orders.length} ${plural(orders.length, 'заказ', 'заказа', 'заказов')}`, planned.length && `${planned.length} ${plural(planned.length, 'пожелание', 'пожелания', 'пожеланий')}`]
  return <ClientRow to={`/client/${client.id}`} name={client.name} debtTyiyn={debtTyiyn} about={about.filter(Boolean).join(', ') || 'Заказов пока нет'} />
}
