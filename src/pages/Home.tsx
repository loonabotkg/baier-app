import { useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { ActiveOrders, activeOnly } from '../components/ActiveOrders'
import { Backup } from '../components/Backup'
import { MonthPicker } from '../components/MonthPicker'
import { Empty } from '../components/ui/Empty'
import { Icon } from '../components/ui/Icon'
import { ProfitCard } from '../components/ui/MoneyCard'
import { Waiting } from '../components/ui/Screen'
import { backupDue, lastBackup } from '../lib/backup'
import type { Data } from '../lib/db/data'
import { orderViews } from '../lib/db/orders'
import { monthsOf, monthView } from '../lib/db/summary'
import { useData } from '../lib/db/useData'
import { today } from '../lib/text'

/** Месяц из адреса или текущий. */
export function useMonth(): [string, (month: string) => void] {
  const [params, setParams] = useSearchParams()
  const now = today().slice(0, 7)
  const asked = params.get('month') ?? ''
  return [/^\d{4}-(0[1-9]|1[0-2])$/.test(asked) ? asked : now, (month) => setParams(month === now ? {} : { month }, { replace: true })]
}

export function Home() {
  const { data, failed, reload } = useData()
  const [month, setMonth] = useMonth()
  return (
    <main className="page stack">
      <header className="top">
        <MonthPicker title="Главная" value={month} months={data ? monthsOf(data, today()) : []} onChange={setMonth} />
        <div className="icons">
          <Link className="icon-btn" to="/settings" aria-label="Настройки"><Icon name="sliders" size={20} /></Link>
          <Link className="icon-btn" to="/search" aria-label="Поиск"><Icon name="search" size={20} /></Link>
        </div>
      </header>
      {data ? <Summary data={data} month={month} /> : <Waiting failed={failed} onRetry={() => void reload()} />}
      {data && failed && <p role="alert" className="alert">Не получилось обновить. Показано то, что загружено раньше.</p>}
    </main>
  )
}

function Summary({ data, month }: { data: Data; month: string }) {
  const { summary, orders } = monthView(data, month)
  const active = activeOnly(orderViews(data))
  // Решаем один раз при открытии: после скачивания на месте карточки остаётся подтверждение.
  const [due] = useState(() => backupDue(data, lastBackup(), today()))
  const everGiven = data.orders.some((order) => order.stage === 'given')
  return (
    <>
      <ProfitCard {...summary} links={{ revenue: `/month?month=${month}`, expenses: `/expenses?month=${month}` }} />
      {orders.length === 0 && <p className="note">{everGiven ? 'В этом месяце выданных заказов нет.' : 'Прибыль появится, когда выдадите первый заказ.'}</p>}
      {summary.approx && <p className="note">Примерно, потому что у части заказов ещё нет точного карго.</p>}
      <div className="btn-pair">
        <Link className="btn secondary" to="/calculator">Посчитать цену</Link>
        <Link className="btn secondary" to="/expense/new">Записать расход</Link>
      </div>
      {due && <Backup reminder />}
      <div className="top"><h2>Активные заказы</h2>{active.length > 0 && <b style={{ color: 'var(--accent-text)' }}>{active.length}</b>}</div>
      {active.length > 0 ? <ActiveOrders views={active} /> : <Empty text="Заказов в работе нет."><Link className="btn primary" to="/add">Добавить заказ</Link></Empty>}
    </>
  )
}
