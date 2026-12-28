type Tab<T extends string> = { id: T; label: string; count?: number }
type Props<T extends string> = {
  label: string
  items: Tab<T>[]
  value: T
  onChange: (id: T) => void
  /** Две-три вкладки одной ширины, как «Для клиента / Моё». */
  segment?: boolean
}

export function Tabs<T extends string>({ label, items, value, onChange, segment }: Props<T>) {
  return (
    <div className={`tabs${segment ? ' segment' : ''}`} role="group" aria-label={label}>
      {items.map((item) => (
        <button key={item.id} type="button" aria-pressed={item.id === value} onClick={() => onChange(item.id)}>
          {item.label}{item.count === undefined ? '' : ` ${item.count}`}
        </button>
      ))}
    </div>
  )
}
