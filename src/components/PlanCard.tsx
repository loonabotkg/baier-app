import { Link } from 'react-router'
import { itemName, type Item } from '../lib/db/views'
import { formatSom } from '../lib/money'
import { formatDate } from '../lib/text'
import { ProductPic } from './ui/ProductPic'

/** Сначала то, что нужно раньше. Записи без даты в конце, новые выше. */
export const byNeed = (a: Item, b: Item) => (a.needed_by ?? '9').localeCompare(b.needed_by ?? '9') || b.created_at.localeCompare(a.created_at)

/** Запись «Планирую»: своя или пожелание клиента. */
export function PlanCard({ item, photo, client }: { item: Item; photo?: string; client?: string }) {
  return (
    <article className="card">
      <Link className="head link-btn" style={{ color: 'inherit', fontWeight: 'inherit' }} to={item.order_id ? `/order/${item.order_id}` : `/plan/${item.id}`}>
        {photo && <ProductPic src={photo} name={itemName(item)} size={68} />}
        <div>
          {client && <p className="note">{client}</p>}
          <b>{itemName(item)}{item.qty > 1 && `, ${item.qty}\u00a0шт`}</b>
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
