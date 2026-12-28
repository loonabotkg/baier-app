/** '12,50' → 1250 (в сотых долях). Непонятный ввод даёт null. */
export function parseMoney(text: string): number | null {
  const match = /^(\d+)(?:[.,](\d{1,2}))?$/.exec(text.replace(/\s/g, ''))
  if (!match) return null
  const value = Number(match[1]) * 100 + Number((match[2] ?? '').padEnd(2, '0'))
  return Number.isSafeInteger(value) ? value : null
}

/** 360000 → '3 600 сом'. Тыйыны показываются, только если они есть. */
export function formatSom(tyiyn: number): string {
  const abs = Math.abs(tyiyn)
  const whole = String(Math.floor(abs / 100)).replace(/\B(?=(\d{3})+$)/g, '\u00a0')
  const rest = abs % 100
  return `${tyiyn < 0 ? '\u2212' : ''}${whole}${rest ? `,${String(rest).padStart(2, '0')}` : ''}\u00a0сом`
}
