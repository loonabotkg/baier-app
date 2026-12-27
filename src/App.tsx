import type { Session } from '@supabase/supabase-js'
import { useEffect, useState } from 'react'
import { HashRouter, Navigate, NavLink, Route, Routes } from 'react-router'
import { supabase } from './lib/supabase'
import { Login } from './pages/Login'

const screens = [
  { path: '/purchases', title: 'Покупки', note: 'Здесь появится список покупок.' },
  { path: '/parcels', title: 'Посылки', note: 'Здесь появятся посылки.' },
  { path: '/add', title: 'Добавить', note: 'Здесь появится форма новой покупки.' },
  { path: '/clients', title: 'Клиенты', note: 'Здесь появятся клиенты, их заказы и долги.' },
  { path: '/settings', title: 'Настройки', note: 'Здесь появятся курс и другие настройки.' },
]

export function App() {
  // undefined: ещё не знаем, выполнен ли вход
  const [session, setSession] = useState<Session | null | undefined>(undefined)

  useEffect(() => {
    const { data } = supabase.auth.onAuthStateChange((_event, next) => setSession(next))
    return () => data.subscription.unsubscribe()
  }, [])

  if (session === undefined) return <p className="loading">Загрузка…</p>
  if (session === null) return <Login />

  return (
    <HashRouter>
      <main>
        <Routes>
          {screens.map(({ path, title, note }) => (
            <Route
              key={path}
              path={path}
              element={
                <>
                  <h1>{title}</h1>
                  <p>{note}</p>
                  {path === '/settings' && (
                    <button type="button" className="quiet" onClick={() => void supabase.auth.signOut({ scope: 'local' })}>
                      Выйти
                    </button>
                  )}
                </>
              }
            />
          ))}
          <Route path="*" element={<Navigate to="/purchases" replace />} />
        </Routes>
      </main>
      <nav aria-label="Разделы">
        {screens.map(({ path, title }) => (
          <NavLink key={path} to={path}>{title}</NavLink>
        ))}
      </nav>
    </HashRouter>
  )
}
