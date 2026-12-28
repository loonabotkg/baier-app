import { cargoPerUnit, kgPrice, NEED_WEIGHT } from './cargo'
import { goodsCosts, type Pricing } from './calc'
import type { Data } from './db/data'
import type { GoodInput, PartInput, PurchaseInput } from './db/purchases'
import type { Platform } from './db/types'
import { clientOf, pricingOf, variantOf, type Item } from './db/views'
import { parseMoney } from './money'
import { findLink, formatRate, parseRate } from './text'

// Всё, что введено в форму, хранится текстом: так ничего не теряется при обновлении страницы.
export type FormPart = {
  key: string
  itemId: string | null
  /** Уже сохранённый товар клиента: владельца правкой не сменить. */
  locked: boolean
  /** Уже в сохранённой покупке: предоплата больше не спрашивается. */
  bought: boolean
  owner: 'client' | 'mine'
  client: string
  qty: string
  mode: Pricing['mode']
  value: string
  withCargo: boolean
  prepaid: string
}
export type FormGood = {
  key: string
  nameRu: string
  nameZh: string
  variant: string
  /** Прежние параметры: сохраняются, если текст не меняли. */
  params: Record<string, string>
  price: string
  weight: string
  /** Карго за килограмм. В черновиках, сохранённых раньше, его нет. */
  cargoKg?: string
  /** Прежнее карго за штуку, если оно записано без веса. */
  estCargo: string
  estDays: string
  url: string
  note: string
  wish: string
  photoPath: string | null
  parts: FormPart[]
}
export type Form = {
  /** Номер будущей записи: защищает от второй такой же при повторе. */
  id: string
  platform: Platform
  orderNo: string
  orderedOn: string
  seller: string
  domestic: string
  discount: string
  total: string
  rate: string
  tracks: string
  shots: string[]
  goods: FormGood[]
}

const money = (value: number | null) => (value === null ? '' : `${Math.floor(value / 100)}${value % 100 ? `,${String(value % 100).padStart(2, '0')}` : ''}`)
const text = (value: string | number | null) => (value === null ? '' : String(value))
const newKey = () => Math.random().toString(36).slice(2)

export const emptyPart = (owner: FormPart['owner']): FormPart => ({
  key: newKey(), itemId: null, locked: false, bought: false, owner, client: '', qty: '1', mode: 'per_unit', value: '', withCargo: true, prepaid: '',
})
export const emptyGood = (owner: FormPart['owner']): FormGood => ({
  key: newKey(), nameRu: '', nameZh: '', variant: '', params: {}, price: '', weight: '', cargoKg: '', estCargo: '', estDays: '', url: '', note: '', wish: '',
  photoPath: null, parts: [emptyPart(owner)],
})
export const emptyForm = (rate: number | null, owner: FormPart['owner'], date: string): Form => ({
  id: crypto.randomUUID(), platform: 'pinduoduo', orderNo: '', orderedOn: date, seller: '', domestic: '', discount: '', total: '',
  rate: rate === null ? '' : formatRate(rate), tracks: '', shots: [], goods: [emptyGood(owner)],
})

/** Карго из записи: с весом показываем цену за килограмм, без веса сохраняем прежнюю сумму за штуку. */
function cargoFields(unitTyiyn: number | null, weightG: number | null) {
  const kg = unitTyiyn === null || weightG === null ? null : kgPrice(unitTyiyn, weightG)
  return { weight: text(weightG), cargoKg: money(kg), estCargo: kg === null ? money(unitTyiyn) : '' }
}
function formPart(part: PartInput): FormPart {
  const { pricing } = part
  const value = !pricing ? '' : pricing.mode === 'percent' ? formatRate(pricing.percent) : money(pricing.mode === 'fee' ? pricing.feeTyiyn : pricing.unitPriceTyiyn)
  return {
    key: newKey(), itemId: part.itemId, locked: part.itemId !== null && part.client !== null, bought: part.itemId !== null && part.client !== null, owner: part.client === null ? 'mine' : 'client',
    client: part.client ?? '', qty: String(part.qty), mode: pricing?.mode ?? 'per_unit', value,
    withCargo: pricing?.mode === 'percent' ? pricing.withCargo : true, prepaid: part.prepaidTyiyn ? money(part.prepaidTyiyn) : '',
  }
}
export function formFromInput(input: Partial<PurchaseInput>): Form {
  const empty = emptyForm(null, 'client', '')
  return {
    id: empty.id, platform: input.platform ?? empty.platform, orderNo: input.orderNo ?? '', orderedOn: input.orderedOn ?? '', seller: input.seller ?? '',
    domestic: money(input.domesticFen || null), discount: money(input.discountFen || null), total: money(input.totalFen ?? null),
    rate: input.rate ? formatRate(input.rate) : '', tracks: (input.tracks ?? []).join(', '), shots: input.shots ?? [],
    goods: input.goods?.length ? input.goods.map((good) => ({
      key: newKey(), nameRu: good.nameRu ?? '', nameZh: good.nameZh ?? '', variant: variantOf(good.params), params: good.params,
      price: money(good.unitPriceFen), ...cargoFields(good.estCargoTyiyn, good.weightG), estDays: text(good.estDays),
      url: good.url ?? '', note: good.note ?? '', wish: good.wish ?? '', photoPath: good.photoPath, parts: good.parts.map(formPart),
    })) : empty.goods,
  }
}
/** «Купил»: форма покупки с данными записи из «Планирую». Сама запись не меняется до сохранения. */
export function formFromPlan(item: Item, data: Data, date: string): Form {
  const client = clientOf(data, item)?.name ?? null
  const form = emptyForm(data.settings.rate, client ? 'client' : 'mine', date)
  form.platform = item.platform ?? form.platform
  form.seller = item.seller ?? ''
  const good = form.goods[0]
  Object.assign(good, {
    nameRu: item.name_ru ?? '', nameZh: item.name_zh ?? '', variant: variantOf(item.params), params: item.params, price: money(item.unit_price_fen),
    ...cargoFields(item.est_cargo_tyiyn, item.weight_g), estDays: text(item.est_days), url: item.url ?? '', note: item.note ?? '',
    wish: item.wish ?? '', photoPath: item.photo_path,
  })
  good.parts[0] = {
    ...formPart({ itemId: item.id, qty: item.qty, client, pricing: pricingOf(item), prepaidTyiyn: 0 }),
    // Аванс уже внесён: второй раз не спрашиваем.
    bought: data.payments.some((row) => row.order_id === item.order_id),
  }
  return form
}

export type Errors = Record<string, string>
export type ReadForm = {
  input: PurchaseInput | null
  /** Ключ как у поля: 'rate', 'goods.0.price', 'goods.0.parts.1.qty'. */
  errors: Errors
  /** Сумма по строкам, если цены и количество понятны. */
  computedFen: number | null
  /** Введённый итог минус сумма по строкам. */
  mismatchFen: number
  /** Себестоимость без карго по частям, ключ 'товар.часть'. */
  costs: Record<string, number> | null
}

export const ZERO_PRICE = 'Цена должна быть больше нуля'
export const NUMBER = 'Введите число, например 12,50'
export const whole = (value: string, max = 1_000_000) => (/^\d{1,7}$/.test(value.trim()) && Number(value) > 0 && Number(value) <= max ? Number(value) : null)

/** Проверяет форму и превращает текст в числа. */
export function readForm(form: Form): ReadForm {
  const errors: Errors = {}
  const need = <T,>(key: string, value: T | null, message: string): T | null => {
    if (value === null) errors[key] = message
    return value
  }
  const optional = <T,>(key: string, raw: string, parse: (value: string) => T | null, message: string): T | null =>
    raw.trim() ? need(key, parse(raw), message) : null
  const clean = (value: string) => value.trim() || null

  const domesticFen = optional('domestic', form.domestic, parseMoney, NUMBER) ?? 0
  const discountFen = optional('discount', form.discount, parseMoney, NUMBER) ?? 0
  const totalFen = optional('total', form.total, parseMoney, NUMBER)
  const rate = need('rate', parseRate(form.rate), form.rate.trim() ? 'Введите число, например 12,5' : 'Введите курс')

  const goods = form.goods.map((good, g): GoodInput => {
    const at = `goods.${g}`
    if (!good.nameRu.trim() && !good.nameZh.trim()) errors[`${at}.nameRu`] = 'Введите название'
    const weightG = optional(`${at}.weight`, good.weight, whole, 'Целое число граммов')
    const kg = optional(`${at}.cargoKg`, good.cargoKg ?? '', parseMoney, NUMBER)
    if (kg !== null && !good.weight.trim()) errors[`${at}.weight`] = NEED_WEIGHT
    return {
      nameRu: clean(good.nameRu), nameZh: clean(good.nameZh),
      params: good.variant.trim() === variantOf(good.params) ? good.params : good.variant.trim() ? { Вариант: good.variant.trim() } : {},
      unitPriceFen: need(`${at}.price`, parseMoney(good.price), good.price.trim() ? NUMBER : 'Введите цену') ?? 0,
      weightG,
      estCargoTyiyn: kg !== null && weightG !== null ? cargoPerUnit(kg, weightG) : good.cargoKg?.trim() ? null : optional(`${at}.estCargo`, good.estCargo, parseMoney, NUMBER),
      estDays: optional(`${at}.estDays`, good.estDays, (v) => whole(v, 1000), 'Целое число дней'),
      url: optional(`${at}.url`, good.url, findLink, 'Нужна ссылка, она начинается с https://'),
      note: clean(good.note), wish: clean(good.wish), photoPath: good.photoPath,
      parts: good.parts.map((part, p): PartInput => {
        const here = `${at}.parts.${p}`
        const qty = need(`${here}.qty`, whole(part.qty, 100_000), 'Целое число от 1') ?? 0
        if (part.owner === 'mine') return { itemId: part.itemId, qty, client: null, pricing: null, prepaidTyiyn: 0 }
        return {
          itemId: part.itemId, qty, client: need(`${here}.client`, clean(part.client), 'Введите имя клиента'),
          pricing: readPricing(part, (message) => { errors[`${here}.value`] = message }),
          prepaidTyiyn: part.bought ? 0 : (optional(`${here}.prepaid`, part.prepaid, parseMoney, NUMBER) ?? 0),
        }
      }),
    }
  })

  const lineErrors = Object.keys(errors).some((key) => /price$|qty$|domestic|discount/.test(key))
  const goodsFen = goods.reduce((sum, good) => sum + good.unitPriceFen * good.parts.reduce((n, part) => n + part.qty, 0), 0)
  const computedFen = lineErrors ? null : goodsFen + domesticFen - discountFen
  if (computedFen !== null && computedFen < 0) errors.discount = 'Скидка больше стоимости'
  let costs: ReadForm['costs'] = null
  if (computedFen !== null && computedFen >= 0 && rate !== null) {
    const lines = goods.flatMap((good, g) => good.parts.map((part, p) => ({ id: `${g}.${p}`, qty: part.qty, unitPriceFen: good.unitPriceFen, weightG: null })))
    costs = goodsCosts(lines, domesticFen, discountFen, rate)
  }
  const tracks = [...new Set(form.tracks.split(/[\s,;]+/).filter(Boolean))]
  const input = Object.keys(errors).length || rate === null ? null : {
    platform: form.platform, orderNo: clean(form.orderNo.replace(/\s/g, '')), orderedOn: form.orderedOn || null, seller: clean(form.seller),
    domesticFen, discountFen, totalFen, rate, tracks, shots: form.shots, goods,
  }
  return { input, errors, computedFen, mismatchFen: computedFen === null || totalFen === null ? 0 : totalFen - computedFen, costs }
}

function readPricing(part: FormPart, fail: (message: string) => void): Pricing | null {
  const value = parseMoney(part.value)
  if (value === null) {
    fail(part.value.trim() ? NUMBER : part.mode === 'percent' ? 'Введите процент' : part.mode === 'fee' ? 'Введите сумму' : 'Введите цену')
    return null
  }
  if (part.mode === 'per_unit' && value === 0) {
    fail(ZERO_PRICE)
    return null
  }
  if (part.mode === 'percent') return { mode: 'percent', percent: value / 100, withCargo: part.withCargo }
  return part.mode === 'fee' ? { mode: 'fee', feeTyiyn: value } : { mode: 'per_unit', unitPriceTyiyn: value }
}
