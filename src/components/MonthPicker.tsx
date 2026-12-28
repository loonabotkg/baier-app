import { monthTitle } from '../lib/text'
import { Icon } from './ui/Icon'

/** Заголовок-месяц. Поверх него невидимый список, поэтому на телефоне открывается обычный выбор. */
export function MonthPicker({ months, value, title, onChange }: { months: string[]; value: string; title: string; onChange: (month: string) => void }) {
  return (
    <div className="month">
      <h1><span className="visually-hidden">{title}, </span>{monthTitle(value)}</h1>
      <Icon name="down" size={20} />
      <select aria-label="Месяц" value={value} onChange={(e) => onChange(e.target.value)}>
        {[...new Set([...months, value])].map((month) => <option key={month} value={month}>{monthTitle(month)}</option>)}
      </select>
    </div>
  )
}
