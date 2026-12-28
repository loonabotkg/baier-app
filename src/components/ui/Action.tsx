import { Link } from 'react-router'
import { Icon, type IconName } from './Icon'

type Props = {
  icon: IconName
  /** Полное название действия, его читает экранный диктор. */
  label: string
  /** Одно слово под значком. */
  short: string
  /** Главное действие экрана, одно. */
  primary?: boolean
} & ({ to: string } | { onClick: () => void })

/** Маленький значок действия с подписью. Ставится внутри <nav className="actions">. */
export function Action({ icon, label, short, primary, ...rest }: Props) {
  const body = <><i className={primary ? 'primary' : undefined}><Icon name={icon} size={20} /></i><span>{short}</span></>
  return 'to' in rest ? <Link to={rest.to} aria-label={label} title={label}>{body}</Link> : <button type="button" aria-label={label} title={label} onClick={rest.onClick}>{body}</button>
}
