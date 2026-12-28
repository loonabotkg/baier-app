import { expect, test } from 'vitest'
import { isDelayed, matchParcel, normalizeTrack } from '../src/lib/match'

test('трек приводится к одному виду', () => {
  expect(normalizeTrack(' yt-123 456 ')).toBe('YT123456')
  expect(normalizeTrack(' - ')).toBe('')
})
test('посылка с двумя треками находит две покупки, пустые треки не совпадают', () => {
  const purchases = [{ id: 'a', tracks: ['YT1'] }, { id: 'b', tracks: ['sf 2', 'SF3'] }, { id: 'c', tracks: [] }, { id: 'd', tracks: ['-'] }]
  expect(matchParcel(['yt-1', 'SF2'], purchases)).toEqual(['a', 'b'])
  expect(matchParcel(['-', ''], purchases)).toEqual([])
})
test('задержка: 21 день при пороге 20 да, 20 дней нет, прибывшая и неотправленная нет', () => {
  const at = (sentOn: string | null, arrivedOn: string | null = null) => isDelayed({ sentOn, arrivedOn }, 20, '2026-12-28')
  expect(at('2026-12-07')).toBe(true)
  expect(at('2026-12-08')).toBe(false)
  expect(at('2026-11-01', '2026-12-28')).toBe(false)
  expect(at(null)).toBe(false)
})
