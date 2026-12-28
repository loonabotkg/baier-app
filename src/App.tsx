import type { Session } from '@supabase/supabase-js'
import { useEffect, useState } from 'react'
import { HashRouter, Link, Navigate, Route, Routes, useLocation } from 'react-router'
import { BottomNav } from './components/ui/BottomNav'
import { Button } from './components/ui/Button'
import { Empty } from './components/ui/Empty'
import { supabase } from './lib/supabase'
import { Gallery } from './pages/Gallery'
import { Login } from './pages/Login'

// Разделы пока пустые, их наполняют следующие задачи.
const screens = [
  { path: '/orders', title: 'Заказы', note: 'Здесь появятся заказы клиентов.' },
  { path: '/add', title: 'Добавить', note: 'Здесь появится форма покупки и заказа.' },
  { path: '/mine', title: 'Моё', note: 'Здесь появятся ваши покупки и планы.' },
  { path: '/clients', title: 'Клиенты', note: 'Здесь появятся клиенты и их долги.' },
]

function Layout() {
  const { pathname } = useLocation()
  useEffect(() => {
    // Без возврата значения: в новых браузерах scrollTo возвращает Promise, а React ждёт функцию.
    void window.scrollTo(0, 0)
  }, [pathname])
  return (
    <>
      <div className="with-nav">
        <Routes>
          <Route path="/home" element={
            <main className="page">
              <h1>Главная</h1>
              <Empty text="Здесь появится прибыль месяца и активные заказы.">
                <Link className="btn secondary" to="/gallery">Посмотреть новый дизайн</Link>
                <Link className="btn secondary" to="/settings">Настройки</Link>
              </Empty>
            </main>
          } />
          {screens.map(({ path, title, note }) => (
            <Route key={path} path={path} element={<main className="page"><h1>{title}</h1><Empty text={note} /></main>} />
          ))}
          <Route path="/settings" element={
            <main className="page">
              <h1>Настройки</h1>
              <Empty text="Здесь появится курс и копия данных в Excel.">
                <Button variant="secondary" onClick={() => void supabase.auth.signOut({ scope: 'local' })}>Выйти</Button>
              </Empty>
            </main>
          } />
          <Route path="/gallery" element={<Gallery />} />
          <Route path="*" element={<Navigate to="/home" replace />} />
        </Routes>
      </div>
      <BottomNav active={pathname === '/gallery' ? '/home' : pathname} />
    </>
  )
}

export function App() {
  // undefined: ещё не знаем, выполнен ли вход
  const [session, setSession] = useState<Session | null | undefined>(undefined)

  useEffect(() => {
    const { data } = supabase.auth.onAuthStateChange((_event, next) => setSession(next))
    return () => data.subscription.unsubscribe()
  }, [])

  if (session === undefined) return <p className="page muted">Загрузка…</p>
  if (session === null) return <Login />
  return <HashRouter><Layout /></HashRouter>
}
