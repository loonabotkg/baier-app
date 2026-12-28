import type { ReactNode } from 'react'
import { Link } from 'react-router'
import { formatAmount } from '../../lib/money'
import { ProductPic } from './ProductPic'

/** Строка данных. Ставится внутри <dl className="rows">. */
export function Row({ label, children, marked }: { label: string; children: ReactNode; marked?: boolean }) {
  return (
    <div className={`row${marked ? ' marked' : ''}`}>
      <dt>{label}</dt>
      <dd>{children}</dd>
    </div>
  )
}

type OrderRowProps = { client: string; item: string; stage: string; totalTyiyn: number; debtTyiyn: number; photo?: string; to?: string }

export function OrderRow({ client, item, stage, totalTyiyn, debtTyiyn, photo, to }: OrderRowProps) {
  const debt = debtTyiyn > 0 ? `долг ${formatAmount(debtTyiyn)}` : debtTyiyn < 0 ? `аванс ${formatAmount(-debtTyiyn)}` : 'оплачен'
  const body = (
    <>
      <ProductPic src={photo} name={item} />
      <div className="who">
        <b>{client}</b>
        <div className="note">{item}</div>
        <div className="stage">{stage}</div>
      </div>
      <div className="sum">
        <b>{formatAmount(totalTyiyn)}</b>
        <span className="note">{debt}</span>
      </div>
    </>
  )
  return to ? <Link className="order-row" to={to}>{body}</Link> : <div className="order-row">{body}</div>
}
