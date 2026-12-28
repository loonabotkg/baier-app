import { useEffect, useId, useRef } from 'react'
import { Button } from './Button'

type Props = { title: string; text: string; confirm: string; onConfirm: () => void; onClose: () => void }

/** Подтверждение удаления или отмены. В text называем, что именно удаляется. */
export function Dialog({ title, text, confirm, onConfirm, onClose }: Props) {
  const ref = useRef<HTMLDialogElement>(null)
  const titleId = useId()
  useEffect(() => {
    if (!ref.current?.open) ref.current?.showModal()
  }, [])
  return (
    <dialog ref={ref} className="dialog" aria-labelledby={titleId} onClose={onClose}>
      <div className="stack">
        <h2 id={titleId}>{title}</h2>
        <p className="muted">{text}</p>
        <div className="btn-pair">
          <Button variant="secondary" onClick={onClose}>Назад</Button>
          <Button onClick={onConfirm}>{confirm}</Button>
        </div>
      </div>
    </dialog>
  )
}
