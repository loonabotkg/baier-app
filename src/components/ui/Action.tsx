import { Link } from 'react-router'
import { Icon, type IconName } from './Icon'

type Props = { icon: IconName; label: string; /** Главное действие экрана, одно. */ primary?: boolean } & ({ to: string } | { onClick: () => void })

/** Плитка действия: значок и подпись. Ставится внутри <nav className="actions">. */
export function Action({ icon, label, primary, ...rest }: Props) {
  const body = <><Icon name={icon} /><span>{label}</span></>
  const className = primary ? 'primary' : undefined
  return 'to' in rest ? <Link className={className} to={rest.to}>{body}</Link> : <button type="button" className={className} onClick={rest.onClick}>{body}</button>
}
