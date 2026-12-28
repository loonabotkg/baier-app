import type { ReactNode } from 'react'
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
export function ProfitCard({ revenue, goodsAndCargo, expenses, profit, approx, refined }: ReturnType<typeof monthSummary>) {
  const parts = [['goods', goodsAndCargo], ['expenses', expenses], ['profit', profit]] as const
  const label = `${profit < 0 ? 'Убыток' : 'Прибыль'}${approx ? ' примерно' : refined ? ', уточнено' : ''}`
  return (
    <section className="money month-profit">
      <div className="label">{label}</div>
      <div className="sum">{formatSom(Math.abs(profit))}</div>
      <div className="bar" aria-hidden="true">
        {parts.map(([name, value]) => value > 0 && <i key={name} className={name} style={{ flex: `${value} 1 0` }} />)}
      </div>
      <dl className="parts">
        <div><dt>Выручка</dt><dd>{formatAmount(revenue)}</dd></div>
        <div><dt>Товар и карго</dt><dd>{formatAmount(goodsAndCargo)}</dd></div>
        <div><dt>Расходы</dt><dd>{formatAmount(expenses)}</dd></div>
      </dl>
    </section>
  )
}
