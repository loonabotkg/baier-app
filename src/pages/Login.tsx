import { useState, type FormEvent } from 'react'
import { Button } from '../components/ui/Button'
import { Field } from '../components/ui/Field'
import { authMessage } from '../lib/auth-messages'
import { linkError, supabase } from '../lib/supabase'

export function Login() {
  const [email, setEmail] = useState('')
  const [code, setCode] = useState('')
  const [sent, setSent] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(linkError)

  async function sendEmail(event: FormEvent) {
    event.preventDefault()
    setBusy(true)
    setError(null)
    const { error } = await supabase.auth.signInWithOtp({
      email: email.trim(),
      options: {
        shouldCreateUser: false,
        emailRedirectTo: window.location.origin + window.location.pathname,
      },
    })
    setBusy(false)
    if (error) setError(authMessage(error))
    else setSent(true)
  }

  async function checkCode(event: FormEvent) {
    event.preventDefault()
    setBusy(true)
    setError(null)
    const { error } = await supabase.auth.verifyOtp({ email: email.trim(), token: code.trim(), type: 'email' })
    setBusy(false)
    if (error) setError(authMessage(error))
  }

  function startOver() {
    setSent(false)
    setCode('')
    setError(null)
  }

  return (
    <main className="page stack" style={{ paddingTop: '12vh' }}>
      <img src="./icons/icon.svg" alt="" width={96} height={96} style={{ borderRadius: 'var(--radius-card)' }} />
      <h1>Байер</h1>
      {sent ? (
        <form className="stack" onSubmit={checkCode}>
          <p className="muted" style={{ overflowWrap: 'anywhere' }}>
            Письмо отправлено на {email.trim()}. Откройте ссылку из письма на этом телефоне или введите код, если он есть.
          </p>
          <Field
            label="Код из письма" value={code} onChange={(e) => setCode(e.target.value)}
            inputMode="numeric" autoComplete="one-time-code" pattern="\s*[0-9]{6,10}\s*"
            title="Только цифры из письма" required
          />
          {error && <p role="alert" className="alert">{error}</p>}
          <Button type="submit" wide disabled={busy}>Войти</Button>
          <Button variant="secondary" wide onClick={startOver}>Новое письмо</Button>
        </form>
      ) : (
        <form className="stack" onSubmit={sendEmail}>
          <Field
            label="Почта" type="email" value={email} onChange={(e) => setEmail(e.target.value)}
            autoComplete="email" required
          />
          {error && <p role="alert" className="alert">{error}</p>}
          <Button type="submit" wide disabled={busy}>Получить письмо</Button>
        </form>
      )}
    </main>
  )
}
