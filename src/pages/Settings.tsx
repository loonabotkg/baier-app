import { useState, type FormEvent } from 'react'
import { Backup } from '../components/Backup'
import { Button } from '../components/ui/Button'
import { Field } from '../components/ui/Field'
import { Waiting } from '../components/ui/Screen'
import { passwordMessage } from '../lib/auth-messages'
import { saveSettings } from '../lib/db/purchases'
import type { Tables } from '../lib/db/types'
import { useData } from '../lib/db/useData'
import { MIN_LENGTH, passwordProblem } from '../lib/password'
import { supabase } from '../lib/supabase'
import { formatRate, parseRate } from '../lib/text'

function PasswordForm({ email }: { email: string }) {
  const [password, setPassword] = useState('')
  const [repeat, setRepeat] = useState('')
  const [busy, setBusy] = useState(false)
  const [saved, setSaved] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function save(event: FormEvent) {
    event.preventDefault()
    const problem = passwordProblem(password, repeat)
    setError(problem)
    if (problem) return
    setBusy(true)
    const { error } = await supabase.auth.updateUser({ password })
    setBusy(false)
    if (error) return setError(passwordMessage(error))
    setPassword('')
    setRepeat('')
    setSaved(true)
  }

  if (saved) return <p role="status">Пароль сохранён. Теперь можно входить по нему.</p>
  return (
    <form className="stack" onSubmit={save}>
      <p className="muted">Не меньше {MIN_LENGTH} знаков. Лучше взять тот, что предложит телефон, и сохранить его там же.</p>
      {/* Скрытая почта нужна, чтобы телефон запомнил пароль вместе с ней. */}
      <input className="visually-hidden" type="email" autoComplete="username" value={email} readOnly tabIndex={-1} aria-hidden="true" />
      <Field label="Новый пароль" type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="new-password" required />
      <Field label="Ещё раз" type="password" value={repeat} onChange={(e) => setRepeat(e.target.value)} autoComplete="new-password" required />
      {error && <p role="alert" className="alert">{error}</p>}
      <Button type="submit" wide disabled={busy}>Сохранить пароль</Button>
    </form>
  )
}

function WorkForm({ settings, reload }: { settings: Tables['settings']; reload: () => Promise<unknown> }) {
  const [rate, setRate] = useState(settings.rate === null ? '' : formatRate(settings.rate))
  const [delay, setDelay] = useState(String(settings.delay_days))
  const [wrong, setWrong] = useState<{ rate?: string; delay?: string }>({})
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null)

  async function save(event: FormEvent) {
    event.preventDefault()
    const newRate = parseRate(rate)
    const newDelay = /^\d{1,3}$/.test(delay.trim()) ? Number(delay) : 0
    setMessage(null)
    setWrong({ rate: newRate === null ? 'Введите число, например 12,5' : undefined, delay: newDelay < 1 ? 'Целое число дней от 1' : undefined })
    if (newRate === null || newDelay < 1) return
    setBusy(true)
    try {
      await saveSettings({ rate: newRate, delay_days: newDelay })
      await reload()
      setMessage({ ok: true, text: 'Сохранено. Прежние покупки не изменились.' })
    } catch {
      setMessage({ ok: false, text: 'Не получилось сохранить. Проверьте интернет и повторите.' })
    }
    setBusy(false)
  }
  return (
    <form className="stack" onSubmit={save} noValidate>
      <Field label="Курс, сом за ¥1" inputMode="decimal" value={rate} onChange={(e) => setRate(e.target.value)} error={wrong.rate} />
      <Field label="Посылка задерживается после, дней" inputMode="numeric" value={delay} onChange={(e) => setDelay(e.target.value)} error={wrong.delay} />
      {message && <p role={message.ok ? 'status' : 'alert'} className={message.ok ? undefined : 'alert'}>{message.text}</p>}
      <Button type="submit" wide disabled={busy}>Сохранить</Button>
    </form>
  )
}

export function Settings({ email }: { email: string }) {
  const { data, failed, reload } = useData()
  return (
    <main className="page stack">
      <h1>Настройки</h1>
      <h2>Курс и сроки</h2>
      {data ? <WorkForm settings={data.settings} reload={reload} /> : <Waiting failed={failed} onRetry={() => void reload()} />}
      <h2>Резервная копия</h2>
      <Backup />
      <h2>Пароль для входа</h2>
      <PasswordForm email={email} />
      <Button variant="secondary" wide onClick={() => void supabase.auth.signOut({ scope: 'local' })}>Выйти</Button>
    </main>
  )
}
