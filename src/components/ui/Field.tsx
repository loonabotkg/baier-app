import { useId, type InputHTMLAttributes, type SelectHTMLAttributes, type TextareaHTMLAttributes } from 'react'

type Extra = {
  label: string
  /** Что не так с полем. */
  error?: string
  /** Прочитано неуверенно: подсветить и попросить проверить. */
  doubtful?: boolean
}
function useField({ label, error, doubtful }: Extra) {
  const id = useId()
  return {
    box: `field${doubtful ? ' doubtful' : ''}${error ? ' wrong' : ''}`,
    head: <label htmlFor={id}>{label}{doubtful ? ', проверьте' : ''}</label>,
    foot: error && <p id={`${id}-error`} className="field-error">{error}</p>,
    props: { id, 'aria-invalid': error ? true : undefined, 'aria-describedby': error ? `${id}-error` : undefined },
  }
}

export function Field({ label, error, doubtful, ...rest }: InputHTMLAttributes<HTMLInputElement> & Extra) {
  const { box, head, foot, props } = useField({ label, error, doubtful })
  return <div className={box}>{head}<input {...props} {...rest} />{foot}</div>
}
export function Area({ label, error, doubtful, ...rest }: TextareaHTMLAttributes<HTMLTextAreaElement> & Extra) {
  const { box, head, foot, props } = useField({ label, error, doubtful })
  return <div className={box}>{head}<textarea rows={3} {...props} {...rest} />{foot}</div>
}
export function Select({ label, error, doubtful, ...rest }: SelectHTMLAttributes<HTMLSelectElement> & Extra) {
  const { box, head, foot, props } = useField({ label, error, doubtful })
  return <div className={box}>{head}<select {...props} {...rest} />{foot}</div>
}
