import { useEffect, useId, useRef, type ReactNode } from 'react'
import { Button } from './Button'

type Props = {
  title: string
  text?: string
  confirm?: string
  /** Вместо кнопки confirm, например ссылка. */
  action?: ReactNode
  busy?: boolean
  error?: string | null
  children?: ReactNode
  onConfirm?: () => void
  onClose: () => void
}

/** Подтверждение удаления или отмены. В text называем, что именно удаляется. */
export function Dialog({ title, text, confirm, action, busy, error, children, onConfirm, onClose }: Props) {
  const ref = useRef<HTMLDialogElement>(null)
  const titleId = useId()
  useEffect(() => {
    if (!ref.current?.open) ref.current?.showModal()
  }, [])
  return (
    <dialog ref={ref} className="dialog" aria-labelledby={titleId} onClose={onClose}>
      <div className="stack">
        <h2 id={titleId}>{title}</h2>
        {text && <p className="muted">{text}</p>}
        {children}
        {error && <p role="alert" className="alert">{error}</p>}
        <div className="btn-pair">
          <Button variant="secondary" onClick={onClose}>Назад</Button>
          {action ?? <Button disabled={busy} onClick={onConfirm}>{confirm}</Button>}
        </div>
      </div>
    </dialog>
  )
}
