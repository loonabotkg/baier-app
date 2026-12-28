import { useEffect, useState } from 'react'

/** Черновик формы хранится на телефоне, пока его не сохранят или не очистят. */
export function useDraft<T extends object>(key: string, initial: () => T) {
  const [state, setState] = useState<{ value: T; restored: boolean; dirty: boolean }>(() => {
    try {
      const saved = localStorage.getItem(`draft:${key}`)
      if (saved) return { value: { ...initial(), ...JSON.parse(saved) } as T, restored: true, dirty: true }
    } catch { /* повреждённый черновик пропускаем */ }
    return { value: initial(), restored: false, dirty: false }
  })
  useEffect(() => {
    if (!state.dirty) return
    try {
      localStorage.setItem(`draft:${key}`, JSON.stringify(state.value))
    } catch { /* нет места: форма работает и без черновика */ }
  }, [key, state])
  return {
    value: state.value,
    restored: state.restored,
    change: (next: (value: T) => T) => setState((s) => ({ ...s, value: next(s.value), dirty: true })),
    reset: () => {
      localStorage.removeItem(`draft:${key}`)
      setState({ value: initial(), restored: false, dirty: false })
    },
    forget: () => localStorage.removeItem(`draft:${key}`),
  }
}
