import type { Session } from '@supabase/supabase-js'
import { useEffect, useState } from 'react'
import { HashRouter, Navigate, Route, Routes, useLocation } from 'react-router'
import { BottomNav } from './components/ui/BottomNav'
import { supabase } from './lib/supabase'
import { forgetLinks } from './lib/db/files'
import { forgetData } from './lib/db/useData'
import { Add, EditPurchase } from './pages/Add'
import { Calculator } from './pages/Calculator'
import { Client } from './pages/Client'
import { Clients } from './pages/Clients'
import { Expense } from './pages/Expense'
import { Gallery } from './pages/Gallery'
import { Home } from './pages/Home'
import { Item } from './pages/Item'
import { Login } from './pages/Login'
import { Mine } from './pages/Mine'
import { Expenses, MonthOrders } from './pages/Month'
import { Order } from './pages/Order'
import { Orders } from './pages/Orders'
import { Parcel } from './pages/Parcel'
import { Parcels } from './pages/Parcels'
import { Plan } from './pages/Plan'
import { Repeat } from './pages/Repeat'
import { Search } from './pages/Search'
import { Settings } from './pages/Settings'

function Layout({ email }: { email: string }) {
  const { pathname } = useLocation()
  useEffect(() => {
    // Без возврата значения: в новых браузерах scrollTo возвращает Promise, а React ждёт функцию.
    void window.scrollTo(0, 0)
  }, [pathname])
  // На вложенных экранах меню скрыто, назад ведёт стрелка.
  const nested = /^\/(add|purchase|item|plan|order|parcel|expense|repeat|calculator|search)(\/|$)/.test(pathname)
  return (
    <>
      <div className={nested ? undefined : 'with-nav'}>
        <Routes>
          <Route path="/home" element={<Home />} />
          <Route path="/month" element={<MonthOrders />} />
          <Route path="/expenses" element={<Expenses />} />
          <Route path="/expense/new" element={<Expense />} />
          <Route path="/expense/:id" element={<Expense />} />
          <Route path="/clients" element={<Clients />} />
          <Route path="/client/:id" element={<Client />} />
          <Route path="/repeat/:id" element={<Repeat />} />
          <Route path="/calculator" element={<Calculator />} />
          <Route path="/parcels" element={<Parcels />} />
          <Route path="/parcel/new" element={<Parcel />} />
          <Route path="/parcel/:id" element={<Parcel />} />
          <Route path="/order/:id" element={<Order />} />
          <Route path="/orders" element={<Orders />} />
          <Route path="/add" element={<Add />} />
          <Route path="/purchase/:id" element={<EditPurchase />} />
          <Route path="/mine" element={<Mine />} />
          <Route path="/item/:id" element={<Item />} />
          <Route path="/plan/new" element={<Plan />} />
          <Route path="/plan/:id" element={<Plan />} />
          <Route path="/search" element={<Search />} />
          <Route path="/settings" element={<Settings email={email} />} />
          <Route path="/gallery" element={<Gallery />} />
          <Route path="*" element={<Navigate to="/home" replace />} />
        </Routes>
      </div>
      {!nested && <BottomNav active={['/gallery', '/month', '/expenses', '/settings'].includes(pathname) ? '/home' : pathname.startsWith('/client/') ? '/clients' : pathname === '/parcels' ? '/orders' : pathname} />}
    </>
  )
}

export function App() {
  // undefined: ещё не знаем, выполнен ли вход
  const [session, setSession] = useState<Session | null | undefined>(undefined)

  useEffect(() => {
    const { data } = supabase.auth.onAuthStateChange((_event, next) => {
      if (!next) {
        forgetData()
        forgetLinks()
      }
      setSession(next)
    })
    return () => data.subscription.unsubscribe()
  }, [])

  if (session === undefined) return <p className="page muted">Загрузка…</p>
  if (session === null) return <Login />
  return <HashRouter><Layout email={session.user.email ?? ''} /></HashRouter>
}
