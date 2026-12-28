import { Link } from 'react-router'
import { Icon, type IconName } from './Icon'

type Props = { icon: IconName; label: string } & ({ to: string } | { onClick: () => void })

/** Плитка второстепенного действия: значок и подпись. Ставится внутри <nav className="actions">. */
export function Action({ icon, label, ...rest }: Props) {
  const body = <><Icon name={icon} /><span>{label}</span></>
  return 'to' in rest ? <Link to={rest.to}>{body}</Link> : <button type="button" onClick={rest.onClick}>{body}</button>
}
