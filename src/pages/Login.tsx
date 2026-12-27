import { useState, type FormEvent } from 'react'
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
    <main className="login">
      <h1>Байер</h1>
      {sent ? (
        <form onSubmit={checkCode}>
          <p>Письмо отправлено на {email.trim()}. Введите код из него или откройте ссылку в письме.</p>
          <label htmlFor="code">Код из письма</label>
          <input
            id="code" value={code} onChange={(e) => setCode(e.target.value)}
            inputMode="numeric" autoComplete="one-time-code" pattern="\s*[0-9]{6,10}\s*"
            title="Только цифры из письма" required autoFocus
          />
          {error && <p role="alert">{error}</p>}
          <button type="submit" disabled={busy}>Войти</button>
          <button type="button" className="quiet" onClick={startOver}>Другая почта или новое письмо</button>
        </form>
      ) : (
        <form onSubmit={sendEmail}>
          <label htmlFor="email">Почта</label>
          <input
            id="email" type="email" value={email} onChange={(e) => setEmail(e.target.value)}
            autoComplete="email" required
          />
          {error && <p role="alert">{error}</p>}
          <button type="submit" disabled={busy}>Получить письмо</button>
        </form>
      )}
    </main>
  )
}
