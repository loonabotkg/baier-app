import { Link } from 'react-router'
import { OrderList } from '../components/ActiveOrders'
import { MonthPicker } from '../components/MonthPicker'
import { Empty } from '../components/ui/Empty'
import { Row } from '../components/ui/Row'
import { Screen, Waiting } from '../components/ui/Screen'
import type { Data } from '../lib/db/data'
import { monthsOf, monthView, type ExpenseLine } from '../lib/db/summary'
import { useData } from '../lib/db/useData'
import { formatSom } from '../lib/money'
import { formatDate, today } from '../lib/text'
import { useMonth } from './Home'

/** Из чего сложилась выручка: заказы, выданные в этом месяце. */
export function MonthOrders() {
  const { data, failed, reload } = useData()
  const [month, setMonth] = useMonth()
  return (
    <Screen title="Выручка" back="/home">
      {!data ? <Waiting failed={failed} onRetry={() => void reload()} /> : <Revenue data={data} month={month} setMonth={setMonth} />}
    </Screen>
  )
}
type Props = { data: Data; month: string; setMonth: (month: string) => void }

function Revenue({ data, month, setMonth }: Props) {
  const { summary, orders } = monthView(data, month)
  return (
    <>
      <MonthPicker title="Выручка" value={month} months={monthsOf(data, today())} onChange={setMonth} />
      <dl className="rows">
        <Row label="Клиенты заплатят" marked>{formatSom(summary.revenue)}</Row>
        <Row label={`Товар и карго${summary.approx ? ' примерно' : ''}`}>{formatSom(-summary.goodsAndCargo)}</Row>
        <Row label="Расходы">{formatSom(-summary.expenses)}</Row>
        <Row label={summary.profit < 0 ? 'Убыток' : 'Прибыль'}>{formatSom(Math.abs(summary.profit))}</Row>
      </dl>
      <h2>Выданные заказы</h2>
      {orders.length ? <OrderList views={orders} /> : <Empty text="В этом месяце выданных заказов нет." />}
    </>
  )
}

export function Expenses() {
  const { data, failed, reload } = useData()
  const [month, setMonth] = useMonth()
  return (
    <Screen title="Расходы" back="/home">
      {!data ? <Waiting failed={failed} onRetry={() => void reload()} /> : <ExpenseList data={data} month={month} setMonth={setMonth} />}
    </Screen>
  )
}
function ExpenseList({ data, month, setMonth }: Props) {
  const { summary, expenses, waiting } = monthView(data, month)
  return (
    <>
      <MonthPicker title="Расходы" value={month} months={monthsOf(data, today())} onChange={setMonth} />
      <Link className="btn secondary" to="/expense/new">Записать расход</Link>
      {expenses.length > 0 ? (
        <section>
          <dl><Row label="Всего за месяц" marked>{formatSom(summary.expenses)}</Row></dl>
          <Lines lines={expenses} />
        </section>
      ) : <Empty text="В этом месяце расходов нет." />}
      {waiting.length > 0 && (
        <section>
          <h2>Ждут выдачи заказа</h2>
          <p className="note">Эти расходы войдут в тот месяц, когда заказ будет выдан.</p>
          <Lines lines={waiting} />
        </section>
      )}
      <p className="note">Свои покупки в расходы не входят. Товар и карго заказов считаются отдельно.</p>
    </>
  )
}
function Lines({ lines }: { lines: ExpenseLine[] }) {
  return (
    <div>
      {lines.map((line) => (
        <Link key={line.key} className="row pay" to={line.to}>
          <span>{line.label}<span className="note"><br />{[formatDate(line.on), line.note].filter(Boolean).join(', ')}</span></span>
          <b>{formatSom(line.tyiyn)}</b>
        </Link>
      ))}
    </div>
  )
}
