import { cargoPerUnit, NEED_WEIGHT } from './cargo'
import type { Parcel, ParcelRow } from './db/parcels'
import { parseMoney } from './money'
import { normalizeTrack } from './match'

export type ParcelForm = {
  id: string; tracks: string; weight: string; /** Помогает посчитать карго, сама не сохраняется. */ cargoKg: string; cargo: string; sentOn: string; arrivedOn: string
  /** Что отмечено или снято руками. Остальное решает трек. */
  picked: Record<string, boolean>
}
type Errors = Partial<Record<'tracks' | 'weight' | 'cargoKg' | 'cargo' | 'sentOn' | 'arrivedOn', string>>

const decimal = (value: number | null, by: number) => (value === null ? '' : String(value / by).replace('.', ','))
export const emptyParcel = (): ParcelForm => ({ id: crypto.randomUUID(), tracks: '', weight: '', cargoKg: '', cargo: '', sentOn: '', arrivedOn: '', picked: {} })
export const parcelForm = (row: Parcel): ParcelForm => ({
  id: row.id, tracks: row.track_numbers.join(', '), weight: decimal(row.weight_g, 1000), cargoKg: '', cargo: decimal(row.cargo_tyiyn, 100),
  sentOn: row.sent_on ?? '', arrivedOn: row.arrived_on ?? '', picked: {},
})

/** 'YT1, yt-1  SF2' → ['YT1', 'SF2'] */
export function readTracks(text: string): string[] {
  const tracks = text.split(/[\s,;]+/).filter((track) => normalizeTrack(track))
  return tracks.filter((track, i) => tracks.findIndex((other) => normalizeTrack(other) === normalizeTrack(track)) === i)
}
/** Килограммы в граммы: '1,25' → 1250. */
function parseWeight(text: string): number | null {
  const value = text.trim()
  return /^\d{1,4}([.,]\d{1,3})?$/.test(value) ? Math.round(Number(value.replace(',', '.')) * 1000) || null : null
}

/** Правка веса, цены за килограмм или суммы карго. Сумма, вписанная руками, отменяет расчёт по килограммам. */
export function changeCargo(form: ParcelForm, patch: Partial<Pick<ParcelForm, 'weight' | 'cargoKg' | 'cargo'>>): ParcelForm {
  if (patch.cargo !== undefined) return { ...form, cargo: patch.cargo, cargoKg: '' }
  const next = { ...form, ...patch }
  if (!next.cargoKg.trim()) return next
  const kg = parseMoney(next.cargoKg)
  const weight = parseWeight(next.weight)
  return { ...next, cargo: kg === null || weight === null ? '' : decimal(cargoPerUnit(kg, weight), 100) }
}

export function readParcel(form: ParcelForm): { row: ParcelRow | null; errors: Errors } {
  const errors: Errors = {}
  const tracks = readTracks(form.tracks)
  const weight = form.weight.trim() ? parseWeight(form.weight) : null
  const cargo = form.cargo.trim() ? parseMoney(form.cargo) : null
  if (!tracks.length) errors.tracks = 'Введите трек-номер'
  if (form.weight.trim() && weight === null) errors.weight = 'Введите число, например 1,25'
  if (form.cargo.trim() && cargo === null) errors.cargo = 'Введите число, например 750'
  if (form.cargoKg.trim() && parseMoney(form.cargoKg) === null) errors.cargoKg = 'Введите число, например 300'
  else if (form.cargoKg.trim() && !form.weight.trim()) errors.weight = NEED_WEIGHT
  if (cargo === 0) errors.cargo = 'Сумма должна быть больше нуля'
  if (form.sentOn && form.arrivedOn && form.arrivedOn < form.sentOn) errors.arrivedOn = 'Раньше даты отправки'
  if (Object.keys(errors).length) return { row: null, errors }
  return { errors, row: { id: form.id, track_numbers: tracks, weight_g: weight, cargo_tyiyn: cargo, sent_on: form.sentOn || null, arrived_on: form.arrivedOn || null } }
}
