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

type OrderRowProps = { client: string; item: string; stage: string; totalTyiyn: number; debtTyiyn: number; cancelled?: boolean; photo?: string; to?: string }

export function OrderRow({ client, item, stage, totalTyiyn, debtTyiyn, cancelled, photo, to }: OrderRowProps) {
  const debt = cancelled ? (debtTyiyn < 0 ? `вернуть ${formatAmount(-debtTyiyn)}` : '') : debtTyiyn > 0 ? `долг ${formatAmount(debtTyiyn)}` : debtTyiyn < 0 ? `аванс ${formatAmount(-debtTyiyn)}` : 'оплачен'
  const body = (
    <>
      <ProductPic src={photo} name={item || client} />
      <div className="who">
        <b>{client}</b>
        {item && <div className="note">{item}</div>}
        <div className="stage">{stage}</div>
      </div>
      <div className="sum">
        {!cancelled && <b>{formatAmount(totalTyiyn)}</b>}
        <span className="note">{debt}</span>
      </div>
    </>
  )
  return to ? <Link className="order-row" to={to}>{body}</Link> : <div className="order-row">{body}</div>
}

export function ClientRow({ name, about, debtTyiyn, to }: { name: string; about: string; debtTyiyn: number; to: string }) {
  return (
    <Link className="order-row" to={to}>
      <ProductPic name={name} />
      <div className="who"><b>{name}</b><div className="note">{about}</div></div>
      {debtTyiyn !== 0 && <div className="sum"><b>{formatAmount(Math.abs(debtTyiyn))}</b><span className="note">{debtTyiyn > 0 ? 'долг' : 'аванс'}</span></div>}
    </Link>
  )
}
