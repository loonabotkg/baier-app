import type { ReactNode } from 'react'
import { useLocation, useNavigate } from 'react-router'
import { Button, IconButton } from './Button'
import { Empty } from './Empty'

/** Вложенный экран: стрелка назад и заголовок. back: куда идти, если экран открыт по прямой ссылке. */
export function Screen({ title, back, children }: { title: string; back: string; children: ReactNode }) {
  const navigate = useNavigate()
  const { key } = useLocation()
  return (
    <main className="page stack">
      <header className="top inner">
        <IconButton icon="back" label="Назад" onClick={() => void (key === 'default' ? navigate(back, { replace: true }) : navigate(-1))} />
        <h1>{title}</h1>
      </header>
      {children}
    </main>
  )
}

/** Пока данных нет: серые заготовки или сообщение с кнопкой. */
export function Waiting({ failed, onRetry }: { failed: boolean; onRetry: () => void }) {
  if (failed) return <Empty text="Не получилось загрузить данные. Проверьте интернет."><Button variant="secondary" onClick={onRetry}>Повторить</Button></Empty>
  return <div className="stack" role="status" aria-label="Загрузка">{[1, 2, 3].map((n) => <div key={n} className="skeleton" />)}</div>
}
