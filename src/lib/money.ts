/** '12,50' → 1250 (в сотых долях). Непонятный ввод даёт null. */
export function parseMoney(text: string): number | null {
  const match = /^(\d+)(?:[.,](\d{1,2}))?$/.exec(text.replace(/\s/g, ''))
  if (!match) return null
  const value = Number(match[1]) * 100 + Number((match[2] ?? '').padEnd(2, '0'))
  return Number.isSafeInteger(value) ? value : null
}

function formatHundredths(value: number): string {
  const abs = Math.abs(value)
  const whole = String(Math.floor(abs / 100)).replace(/\B(?=(\d{3})+$)/g, '\u00a0')
  const rest = abs % 100
  return `${whole}${rest ? `,${String(rest).padStart(2, '0')}` : ''}`
}

/** 360000 → '3 600'. Тыйыны показываются, только если они есть. */
export function formatAmount(tyiyn: number): string {
  return `${tyiyn < 0 ? '\u2212' : ''}${formatHundredths(tyiyn)}`
}

/** 360000 → '3 600 сом' */
export function formatSom(tyiyn: number): string {
  return `${formatAmount(tyiyn)}\u00a0сом`
}

/** 1250 → '¥12,50' */
export function formatYuan(fen: number): string {
  return `${fen < 0 ? '\u2212' : ''}¥${formatHundredths(fen)}`
}
