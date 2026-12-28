import { describe, expect, test, vi } from 'vitest'
vi.mock('../src/lib/supabase', () => ({ supabase: {} }))
import { cargoPerUnit, kgPrice } from '../src/lib/cargo'
import { changeCargo, emptyParcel } from '../src/lib/parcel-form'
import { emptyForm, formFromInput, readForm } from '../src/lib/purchase-form'
import { emptyQuote, quote } from '../src/lib/repeat'

const form = (good: object) => {
  const f = emptyForm(12.5, 'mine', '2026-12-29')
  Object.assign(f.goods[0], { nameRu: 'Ночник', price: '10', ...good })
  return f
}

describe('карго за килограмм', () => {
  test('100 г по 375 сом за кг = 37,50 за штуку', () => {
    expect(cargoPerUnit(37500, 100)).toBe(3750)
    expect(kgPrice(3750, 100)).toBe(37500)
  })
  test('обратный расчёт показывает введённую круглую цену, а сумма за штуку не меняется', () => {
    for (const weight of [7, 33, 150, 333, 999, 1250]) for (const som of [250, 300, 375]) {
      expect(kgPrice(cargoPerUnit(som * 100, weight), weight)).toBe(som * 100)
    }
    for (let weight = 1; weight < 5000; weight += 37) for (const unit of [1, 999, 3751]) {
      const kg = kgPrice(unit, weight)
      if (kg !== null) expect(cargoPerUnit(kg, weight)).toBe(unit)
    }
  })
  test('покупка: вес и цена за кг дают карго за штуку, без веса просит вес', () => {
    expect(readForm(form({ weight: '150', cargoKg: '300' })).input?.goods[0]).toMatchObject({ weightG: 150, estCargoTyiyn: 4500 })
    expect(Object.keys(readForm(form({ cargoKg: '300' })).errors)).toEqual(['goods.0.weight'])
    expect(readForm(form({ weight: '150' })).input?.goods[0].estCargoTyiyn).toBeNull()
  })
  test('старая запись с карго за штуку не теряет сумму', () => {
    const old = readForm(form({ estCargo: '37,50' })).input!
    const opened = formFromInput(old)
    expect(opened.goods[0]).toMatchObject({ estCargo: '37,50', cargoKg: '' })
    expect(readForm(opened).input?.goods[0].estCargoTyiyn).toBe(3750)
    // Черновик с устройства, где поля ещё не было
    const draft = form({ estCargo: '37,50' })
    delete (draft.goods[0] as { cargoKg?: string }).cargoKg
    expect(readForm(draft).input?.goods[0].estCargoTyiyn).toBe(3750)
    const heavy = formFromInput(readForm(form({ weight: '150', cargoKg: '300' })).input!)
    expect(heavy.goods[0]).toMatchObject({ weight: '150', cargoKg: '300', estCargo: '' })
  })
  test('калькулятор', () => {
    const base = { ...emptyQuote('12,5'), qty: '10', price: '12,50', target: '1200' }
    expect(quote({ ...base, weight: '100', cargoKg: '375' }).result).toMatchObject({ weightG: 100, estCargoTyiyn: 3750 })
    expect(quote({ ...base, cargoKg: '375' })).toMatchObject({ result: null, errors: { weight: expect.any(String) } })
  })
  test('посылка: вес × цена за кг, вписанная вручную сумма важнее', () => {
    let parcel = changeCargo(emptyParcel(), { cargoKg: '300' })
    expect(parcel.cargo).toBe('')
    parcel = changeCargo(parcel, { weight: '1,25' })
    expect(parcel.cargo).toBe('375')
    parcel = changeCargo(parcel, { cargo: '400' })
    expect(parcel).toMatchObject({ cargo: '400', cargoKg: '' })
    expect(changeCargo(parcel, { weight: '2' }).cargo).toBe('400')
  })
})
