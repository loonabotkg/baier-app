import { Link } from 'react-router'
import { Icon, type IconName } from './Icon'

const ITEMS: { path: string; label: string; icon: IconName }[] = [
  { path: '/home', label: 'Главная', icon: 'home' },
  { path: '/orders', label: 'Заказы', icon: 'box' },
  { path: '/add', label: 'Добавить', icon: 'plus' },
  { path: '/mine', label: 'Моё', icon: 'bookmark' },
  { path: '/clients', label: 'Клиенты', icon: 'person' },
]

export function BottomNav({ active }: { active: string }) {
  return (
    <nav className="nav" aria-label="Разделы">
      <div>
        {ITEMS.map(({ path, label, icon }) => (
          <Link key={path} to={path} className={icon === 'plus' ? 'plus' : undefined} aria-current={path === active ? 'page' : undefined}>
            <Icon name={icon} />
            <span className={icon === 'plus' ? 'visually-hidden' : undefined}>{label}</span>
          </Link>
        ))}
      </div>
    </nav>
  )
}
