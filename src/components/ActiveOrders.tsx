import { useState } from 'react'
import { isActive, type Stage } from '../lib/crm'
import { useFileUrls } from '../lib/db/files'
import type { OrderView } from '../lib/db/orders'
import { OrderLine } from './OrderLine'
import { Tabs } from './ui/Tabs'

const CHIPS: [Stage, string][] = [['advance', 'Аванс'], ['bought', 'Выкуплен'], ['transit', 'В пути'], ['ready', 'Готов'], ['given', 'Выдан, долг']]
export const activeOnly = (views: OrderView[]) => views.filter((view) => isActive({ stage: view.order.stage, debtTyiyn: view.debtTyiyn }))

/** Заказы в работе с отбором по этапу. */
export function ActiveOrders({ views }: { views: OrderView[] }) {
  const [stage, setStage] = useState<Stage | 'all'>('all')
  const chips = CHIPS.map(([id, label]) => ({ id, label, count: views.filter((view) => view.order.stage === id).length })).filter((chip) => chip.count > 0)
  // Последний заказ этапа ушёл дальше: показываем все.
  const chosen = chips.some((chip) => chip.id === stage) ? stage : 'all'
  return (
    <>
      {chips.length > 1 && <div className="wrap-tabs"><Tabs label="Этап" value={chosen} onChange={setStage} items={[{ id: 'all', label: 'Все' }, ...chips]} /></div>}
      <OrderList views={views.filter((view) => chosen === 'all' || view.order.stage === chosen)} />
    </>
  )
}
export function OrderList({ views }: { views: OrderView[] }) {
  const urlOf = useFileUrls(views.map((view) => view.items[0]?.photo_path ?? null))
  return <div>{views.map((view) => <OrderLine key={view.order.id} view={view} photo={urlOf(view.items[0]?.photo_path ?? null)} />)}</div>
}
