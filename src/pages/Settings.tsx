import { useState, type FormEvent } from 'react'
import { Button } from '../components/ui/Button'
import { Field } from '../components/ui/Field'
import { passwordMessage } from '../lib/auth-messages'
import { MIN_LENGTH, passwordProblem } from '../lib/password'
import { supabase } from '../lib/supabase'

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

export function Settings({ email }: { email: string }) {
  return (
    <main className="page stack">
      <h1>Настройки</h1>
      <h2>Пароль для входа</h2>
      <PasswordForm email={email} />
      <Button variant="secondary" wide onClick={() => void supabase.auth.signOut({ scope: 'local' })}>Выйти</Button>
    </main>
  )
}
