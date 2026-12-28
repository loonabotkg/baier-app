import { useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { Empty } from '../components/ui/Empty'
import { ProductPic } from '../components/ui/ProductPic'
import { Waiting } from '../components/ui/Screen'
import { Tabs } from '../components/ui/Tabs'
import type { Data } from '../lib/db/data'
import { useFileUrls } from '../lib/db/files'
import { useData } from '../lib/db/useData'
import { isMine, itemCosts, itemName, PLATFORMS, variantOf, type Item, type ItemCost } from '../lib/db/views'
import { formatSom, formatYuan } from '../lib/money'
import { days, formatDate, matches } from '../lib/text'

type Tab = 'bought' | 'plan'

export function Mine() {
  const { data, failed, reload } = useData()
  const [params, setParams] = useSearchParams()
  const [query, setQuery] = useState('')
  const tab: Tab = params.get('tab') === 'plan' ? 'plan' : 'bought'
  return (
    <main className="page wide stack">
      <header className="top"><h1>Моё</h1><span className="note">Не входит в расходы</span></header>
      {data ? <Lists data={data} tab={tab} query={query} setQuery={setQuery} setTab={(next) => setParams(next === 'plan' ? { tab: 'plan' } : {}, { replace: true })} />
        : <Waiting failed={failed} onRetry={() => void reload()} />}
      {data && failed && <p role="alert" className="alert">Не получилось обновить. Показано то, что загружено раньше.</p>}
    </main>
  )
}

type ListsProps = { data: Data; tab: Tab; query: string; setQuery: (query: string) => void; setTab: (tab: Tab) => void }

function Lists({ data, tab, query, setQuery, setTab }: ListsProps) {
  const mine = data.items.filter(isMine)
  const buys = new Map(data.purchases.map((buy) => [buy.id, buy]))
  const boughtOn = (item: Item) => buys.get(item.purchase_id!)?.ordered_on ?? item.created_at
  const bought = mine.filter((item) => item.purchase_id !== null).sort((a, b) => boughtOn(b).localeCompare(boughtOn(a)))
  // Сначала то, что нужно раньше. Записи без даты в конце, новые выше.
  const planned = mine.filter((item) => item.purchase_id === null)
    .sort((a, b) => (a.needed_by ?? '9').localeCompare(b.needed_by ?? '9') || b.created_at.localeCompare(a.created_at))
  const list = tab === 'plan' ? planned : bought
  const shown = list.filter((item) => {
    const buy = item.purchase_id ? buys.get(item.purchase_id) : undefined
    return matches(query, [item.name_ru, item.name_zh, variantOf(item.params), item.seller, item.note, item.wish, buy?.order_no ?? null, buy?.track_numbers.join(' ') ?? null])
  })
  const costs = itemCosts(data)
  const urlOf = useFileUrls(shown.map((item) => item.photo_path))
  return (
    <>
      <Tabs label="Раздел" segment value={tab} onChange={setTab}
        items={[{ id: 'bought', label: 'Куплено', count: bought.length }, { id: 'plan', label: 'Планирую', count: planned.length }]} />
      {list.length > 0 && (
        <div className="field"><input type="search" aria-label="Найти" placeholder="Найти" value={query} onChange={(e) => setQuery(e.target.value)} /></div>
      )}
      {list.length > 0 && <Link className="btn secondary" to={tab === 'plan' ? '/plan/new' : '/add?own'}>{tab === 'plan' ? 'Записать' : 'Добавить покупку'}</Link>}
      {list.length === 0 && (tab === 'plan'
        ? <Empty text="Здесь будет то, что вы хотите купить."><Link className="btn primary" to="/plan/new">Записать</Link></Empty>
        : <Empty text="Своих покупок пока нет."><Link className="btn primary" to="/add?own">Добавить покупку</Link></Empty>)}
      {list.length > 0 && shown.length === 0 && <Empty text="Ничего не нашлось." />}
      <div className="cards">
        {shown.map((item) => (tab === 'plan'
          ? <PlanCard key={item.id} item={item} photo={urlOf(item.photo_path)} />
          : <BoughtCard key={item.id} item={item} cost={costs.get(item.id)} photo={urlOf(item.photo_path)} />))}
      </div>
    </>
  )
}

function BoughtCard({ item, cost, photo }: { item: Item; cost?: ItemCost; photo?: string }) {
  return (
    <Link className="card" to={`/item/${item.id}`}>
      <div className="head">
        <ProductPic src={photo} name={itemName(item)} size={68} />
        <div>
          <b>{itemName(item)}</b>
          <p className="note">{item.platform && PLATFORMS[item.platform]}, {formatYuan(item.unit_price_fen ?? 0)}</p>
          {item.note && <p className="note clamp">{item.note}</p>}
        </div>
      </div>
      {cost && (
        <div className="foot">
          <span>{COST_WORD[cost.state]} <b>{formatSom(unitCost(item, cost))}</b> за шт</span>
          {cost.days !== null && <span>{cost.daysExact ? 'Ехал' : '≈'} {days(cost.days)}</span>}
        </div>
      )}
    </Link>
  )
}
const COST_WORD: Record<ItemCost['state'], string> = { exact: 'Вышло', approx: 'Примерно', no_cargo: 'Без карго' }
export const unitCost = (item: Item, cost: ItemCost) => Math.round((cost.goodsTyiyn + (cost.cargoTyiyn ?? 0)) / item.qty)

function PlanCard({ item, photo }: { item: Item; photo?: string }) {
  return (
    <article className="card">
      <Link className="head link-btn" style={{ color: 'inherit', fontWeight: 'inherit' }} to={`/plan/${item.id}`}>
        {photo && <ProductPic src={photo} name={itemName(item)} size={68} />}
        <div>
          <b>{itemName(item)}</b>
          {item.wish && <p className="note clamp">{item.wish}</p>}
        </div>
      </Link>
      {(item.needed_by || item.budget_tyiyn !== null) && (
        <div className="foot">
          <span>{item.needed_by && `Нужно к ${formatDate(item.needed_by)}`}</span>
          {item.budget_tyiyn !== null && <span>Бюджет <b>{formatSom(item.budget_tyiyn)}</b></span>}
        </div>
      )}
      <Link className="btn primary wide" to={`/add?from=${item.id}`} aria-label={`Купил: ${itemName(item)}`}>Купил</Link>
    </article>
  )
}
