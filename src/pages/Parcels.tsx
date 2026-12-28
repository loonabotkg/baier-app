import { Link, useSearchParams } from 'react-router'
import { Empty } from '../components/ui/Empty'
import { Screen, Waiting } from '../components/ui/Screen'
import { Tabs } from '../components/ui/Tabs'
import type { Data } from '../lib/db/data'
import type { Parcel } from '../lib/db/parcels'
import { useData } from '../lib/db/useData'
import { clientOf, itemName, parcelStatus } from '../lib/db/views'
import { isDelayed } from '../lib/match'
import { formatSom } from '../lib/money'
import { today } from '../lib/text'

export function Parcels() {
  const { data, failed, reload } = useData()
  const [params, setParams] = useSearchParams()
  const tab = params.get('tab') === 'arrived' ? 'arrived' : 'way'
  if (!data) return <Screen title="Посылки" back="/orders"><Waiting failed={failed} onRetry={() => void reload()} /></Screen>
  const arrived = data.parcels.filter((row) => row.arrived_on !== null).sort((a, b) => b.arrived_on!.localeCompare(a.arrived_on!))
  // Дольше всех едущие сверху, неотправленные в конце.
  const way = data.parcels.filter((row) => row.arrived_on === null).sort((a, b) => (a.sent_on ?? '9').localeCompare(b.sent_on ?? '9'))
  const list = tab === 'arrived' ? arrived : way
  return (
    <Screen title="Посылки" back="/orders">
      <Tabs label="Раздел" segment value={tab} onChange={(next) => setParams(next === 'arrived' ? { tab: next } : {}, { replace: true })}
        items={[{ id: 'way', label: 'Едут', count: way.length }, { id: 'arrived', label: 'Прибыли', count: arrived.length }]} />
      {list.length > 0 && <Link className="btn secondary" to="/parcel/new">Добавить посылку</Link>}
      {list.length === 0 && (tab === 'arrived' ? <Empty text="Прибывших посылок пока нет." />
        : <Empty text="Сейчас посылок в пути нет."><Link className="btn primary" to="/parcel/new">Добавить посылку</Link></Empty>)}
      <div className="cards">{list.map((row) => <Card key={row.id} data={data} parcel={row} />)}</div>
      {failed && <p role="alert" className="alert">Не получилось обновить. Показано то, что загружено раньше.</p>}
    </Screen>
  )
}

function Card({ data, parcel }: { data: Data; parcel: Parcel }) {
  const items = data.items.filter((item) => item.parcel_id === parcel.id)
  const delayed = isDelayed({ sentOn: parcel.sent_on, arrivedOn: parcel.arrived_on }, data.settings.delay_days, today())
  return (
    <Link className="card" to={`/parcel/${parcel.id}`}>
      <div>
        <b className="pre">{parcel.track_numbers.join(', ')}</b>
        <p className={delayed ? 'late' : 'note'}>{parcelStatus(data, parcel)}</p>
      </div>
      {items.length === 0 ? <p className="late">Не привязано</p>
        : <p className="note clamp">{items.map((item) => `${itemName(item)}, ${item.qty}\u00a0шт (${clientOf(data, item)?.name ?? 'моё'})`).join('; ')}</p>}
      <div className="foot">
        <span>{parcel.weight_g !== null && `${String(parcel.weight_g / 1000).replace('.', ',')}\u00a0кг`}</span>
        <span>Карго <b>{parcel.cargo_tyiyn === null ? 'не указано' : formatSom(parcel.cargo_tyiyn)}</b></span>
      </div>
    </Link>
  )
}
