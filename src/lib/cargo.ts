/** Карго за штуку: цена за килограмм × вес штуки. */
export const cargoPerUnit = (kgTyiyn: number, weightG: number) => Math.round((kgTyiyn * weightG) / 1000)

/** Обратно: самая круглая цена за килограмм, которая даёт ровно эту сумму за штуку. null: такой нет. */
export function kgPrice(unitTyiyn: number, weightG: number): number | null {
  for (const step of [5000, 2500, 1000, 500, 100, 10, 1]) {
    const kg = Math.round((unitTyiyn * 1000) / weightG / step) * step
    if (cargoPerUnit(kg, weightG) === unitTyiyn) return kg
  }
  return null
}

export const NEED_WEIGHT = 'Укажите вес, без него карго не посчитать'
