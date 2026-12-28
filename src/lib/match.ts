/** ' yt-123 456 ' → 'YT123456'. */
export const normalizeTrack = (track: string) => track.toUpperCase().replace(/[^A-Z0-9]/g, '')

/** Покупки, у которых хотя бы один трек есть у посылки. */
export function matchParcel(parcelTracks: string[], purchases: { id: string; tracks: string[] }[]): string[] {
  const wanted = new Set(parcelTracks.map(normalizeTrack).filter(Boolean))
  return purchases.filter((row) => row.tracks.some((track) => wanted.has(normalizeTrack(track)))).map((row) => row.id)
}

/** Сколько дней прошло от одной даты до другой. */
export const daysBetween = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000)

export const isDelayed = (p: { sentOn: string | null; arrivedOn: string | null }, delayDays: number, today: string) =>
  p.sentOn !== null && p.arrivedOn === null && daysBetween(p.sentOn, today) > delayDays

/** 'В пути, 9-й день', при задержке с пометкой. */
export function transitText(sentOn: string, delayDays: number, today: string): string {
  const passed = daysBetween(sentOn, today)
  return `В пути${passed > 0 ? `, ${passed}-й день` : ''}${isDelayed({ sentOn, arrivedOn: null }, delayDays, today) ? ', задержка' : ''}`
}
