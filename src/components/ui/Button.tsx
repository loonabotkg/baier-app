import type { ButtonHTMLAttributes } from 'react'
import { Icon, type IconName } from './Icon'

type Props = ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'primary' | 'secondary'; wide?: boolean }

export function Button({ variant = 'primary', wide, type = 'button', ...rest }: Props) {
  return <button type={type} className={`btn ${variant}${wide ? ' wide' : ''}`} {...rest} />
}

/** Квадратная кнопка со значком. label читает экранный диктор. */
export function IconButton({ icon, label, onClick }: { icon: IconName; label: string; onClick?: () => void }) {
  return (
    <button type="button" className="icon-btn" aria-label={label} onClick={onClick}>
      <Icon name={icon} size={20} />
    </button>
  )
}
