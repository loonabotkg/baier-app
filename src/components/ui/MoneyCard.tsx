import type { ReactNode } from 'react'
import { Link } from 'react-router'
import type { monthSummary } from '../../lib/crm'
import { formatAmount, formatSom } from '../../lib/money'

type Props = { label: string; tyiyn: number; soft?: boolean; small?: boolean; aside?: ReactNode }

export function MoneyCard({ label, tyiyn, soft, small, aside }: Props) {
  return (
    <section className={`money ${small ? 'small' : 'big'}${soft ? ' soft' : ''}`}>
      <div className="foot">
        <div>
          <div className="label">{label}</div>
          <div className="sum">{formatSom(tyiyn)}</div>
        </div>
        {aside && <div className="aside">{aside}</div>}
      </div>
    </section>
  )
}

/** Прибыль месяца с полосой: товар и карго, расходы, прибыль. */
export function ProfitCard({ revenue, goodsAndCargo, expenses, profit, approx, refined, links }: ReturnType<typeof monthSummary> & { links?: { revenue: string; expenses: string } }) {
  const parts = [['goods', goodsAndCargo], ['expenses', expenses], ['profit', profit]] as const
  const label = `${profit < 0 ? 'Убыток' : 'Прибыль'}${approx ? ' примерно' : refined ? ', уточнено' : ''}`
  return (
    <section className="money month-profit">
      <div className="label">{label}</div>
      <div className="sum">{formatSom(Math.abs(profit))}</div>
      {parts.some(([, value]) => value > 0) && (
        <div className="bar" aria-hidden="true">
          {parts.map(([name, value]) => value > 0 && <i key={name} className={name} style={{ flex: `${value} 1 0` }} />)}
        </div>
      )}
      <div className="parts">
        <Part label="Выручка" tyiyn={revenue} to={links?.revenue} />
        <Part label="Товар и карго" tyiyn={goodsAndCargo} />
        <Part label="Расходы" tyiyn={expenses} to={links?.expenses} />
      </div>
    </section>
  )
}

function Part({ label, tyiyn, to }: { label: string; tyiyn: number; to?: string }) {
  const body = <><span className="name">{label}</span> <b>{formatAmount(tyiyn)}</b></>
  return to ? <Link to={to}>{body}</Link> : <div>{body}</div>
}
