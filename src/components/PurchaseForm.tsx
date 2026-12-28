import { useEffect, useRef, useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router'
import { orderTotal, type Pricing } from '../lib/calc'
import type { Data } from '../lib/db/data'
import { fileProblem, removeFiles, uploadFile, useFileUrls } from '../lib/db/files'
import { attachAfterSave } from '../lib/db/parcels'
import { changes, mergeInto, purchaseInput, savePurchase, updatePurchase, type PurchaseInput } from '../lib/db/purchases'
import { PLATFORMS } from '../lib/db/views'
import { cargoPerUnit } from '../lib/cargo'
import { formatSom, formatYuan, parseMoney } from '../lib/money'
import { emptyForm, emptyGood, emptyPart, formFromInput, readForm, whole, type Form, type FormGood, type FormPart, type ReadForm } from '../lib/purchase-form'
import { formatRate, today } from '../lib/text'
import { useDraft } from '../lib/useDraft'
import { FileButton, PhotoField } from './PhotoField'
import { Button } from './ui/Button'
import { Dialog } from './ui/Dialog'
import { Area, Field } from './ui/Field'
import { ProductPic } from './ui/ProductPic'
import { Row } from './ui/Row'
import { Tabs } from './ui/Tabs'

type Props = {
  data: Data
  reload: () => Promise<Data | null>
  /** Под каким именем хранить черновик. */
  draftKey: string
  /** Начальные значения: из сохранённой покупки или, позже, прочитанные со снимка. */
  initial?: Partial<PurchaseInput>
  /** Готовая форма, например из «Планирую». Важнее, чем initial. */
  start?: () => Form
  /** Поля, которые нужно проверить: 'tracks', 'goods.0.price'. */
  doubtful?: string[]
  owner?: FormPart['owner']
  /** Правка сохранённой покупки. */
  purchaseId?: string
}
type Duplicate = { id: string; merged: PurchaseInput | null; list: ReturnType<typeof changes> }

const VALUE_LABEL: Record<Pricing['mode'], string> = { per_unit: 'Цена за штуку, сом', percent: 'Процент', fee: 'Вознаграждение, сом' }

export function PurchaseForm({ data, reload, draftKey, initial, start, doubtful = [], owner = 'client', purchaseId }: Props) {
  const navigate = useNavigate()
  const formRef = useRef<HTMLFormElement>(null)
  const { value: form, restored, change, reset, forget } = useDraft<Form>(draftKey, () => {
    if (start) return start()
    if (!initial) return emptyForm(data.settings.rate, owner, today())
    return formFromInput({ ...initial, rate: initial.rate ?? data.settings.rate ?? undefined })
  })
  const [tried, setTried] = useState(0)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [shotError, setShotError] = useState<string | null>(null)
  const [uploading, setUploading] = useState(false)
  const [duplicate, setDuplicate] = useState<Duplicate | null>(null)
  const urlOf = useFileUrls(form.shots)
  const read = readForm(form)

  // После неудачной попытки показываем первое поле с ошибкой, даже если оно в свёрнутом блоке.
  useEffect(() => {
    if (!tried) return
    const wrong = [...(formRef.current?.querySelectorAll<HTMLElement>('[aria-invalid]') ?? [])]
    for (const field of wrong) field.closest('details')?.setAttribute('open', '')
    wrong[0]?.focus()
  }, [tried])

  const set = (patch: Partial<Form>) => change((f) => ({ ...f, ...patch }))
  const setGood = (g: number, patch: Partial<FormGood>) =>
    change((f) => ({ ...f, goods: f.goods.map((good, i) => (i === g ? { ...good, ...patch } : good)) }))
  const setPart = (g: number, p: number, patch: Partial<FormPart>) =>
    change((f) => ({ ...f, goods: f.goods.map((good, i) => (i === g ? { ...good, parts: good.parts.map((part, j) => (j === p ? { ...part, ...patch } : part)) } : good)) }))
  /** Общие свойства поля: ошибка и пометка «проверьте». */
  const at = (key: string) => ({ error: tried ? read.errors[key] : undefined, doubtful: doubtful.includes(key) })

  async function addShots(files: File[]) {
    setShotError(files.map(fileProblem).find(Boolean) ?? null)
    setUploading(true)
    for (const file of files.filter((f) => !fileProblem(f))) {
      try {
        const path = await uploadFile(file)
        change((f) => ({ ...f, shots: [...f.shots, path] }))
      } catch {
        setShotError('Снимок не загрузился. Проверьте интернет и повторите.')
      }
    }
    setUploading(false)
  }
  /** Снимки, которые уже есть в сохранённой покупке, до сохранения не трогаем. */
  const savedShots = initial?.shots ?? []
  function removeShot(path: string) {
    set({ shots: form.shots.filter((shot) => shot !== path) })
    if (!savedShots.includes(path)) void removeFiles([path])
  }
  function clear() {
    void removeFiles(form.shots.filter((shot) => !savedShots.includes(shot)))
    setTried(0)
    setError(null)
    reset()
  }

  async function finish(id: string) {
    forget()
    void removeFiles(savedShots.filter((shot) => !form.shots.includes(shot)))
    // Не вышло: покупка уже сохранена, а посылку можно привязать на её экране.
    await attachAfterSave(id, data.items.filter((row) => row.purchase_id === id).map((row) => row.id)).catch(() => undefined)
    const fresh = await reload()
    const items = fresh?.items.filter((row) => row.purchase_id === id) ?? []
    // Вся покупка для одного заказа: открываем его. Иначе карточку товара.
    const orderId = items.length && items.every((row) => row.order_id === items[0].order_id) ? items[0].order_id : null
    void navigate(orderId ? `/order/${orderId}` : items.length ? `/item/${items[0].id}` : '/mine', { replace: true })
  }
  async function run(action: () => Promise<void>) {
    setBusy(true)
    setError(null)
    try {
      await action()
    } catch {
      setError('Не получилось сохранить. Всё введённое осталось здесь. Проверьте интернет и повторите.')
    }
    setBusy(false)
  }
  function submit(event: FormEvent) {
    event.preventDefault()
    const { input } = read
    if (!input) return setTried((n) => n + 1)
    void run(async () => {
      const result = purchaseId ? await updatePurchase(purchaseId, input) : await savePurchase(input, form.id)
      if ('id' in result) return finish(result.id)
      const fresh = await reload()
      if (!fresh) throw new Error('Нет данных')
      const old = purchaseInput(fresh, result.duplicateId)
      // Правку и запись из «Планирую» с другой покупкой не смешиваем.
      const canMerge = !purchaseId && input.goods.every((good) => good.parts.every((part) => part.itemId === null))
      const merged = canMerge ? mergeInto(old, input) : null
      setDuplicate({ id: result.duplicateId, merged, list: merged ? changes(old, merged) : [] })
    })
  }
  function resolveDuplicate() {
    if (!duplicate) return
    const { id, merged, list } = duplicate
    if (!merged || !list.length) {
      const item = data.items.find((row) => row.purchase_id === id)
      return void navigate(item ? `/item/${item.id}` : '/mine')
    }
    void run(async () => {
      const result = await updatePurchase(id, merged)
      if ('id' in result) await finish(result.id)
    })
  }

  const single = form.goods.length === 1 && form.goods[0].parts.length === 1
  const hasClient = form.goods.some((good) => good.parts.some((part) => part.owner === 'client'))

  return (
    <form ref={formRef} className="stack" style={{ gap: 20 }} onSubmit={submit} noValidate>
      {restored && (
        <div className="alert">
          Это незаконченная запись, она сохранилась на устройстве.{' '}
          <button type="button" className="link-btn" onClick={clear}>Начать заново</button>
        </div>
      )}

      <section className="stack">
        {form.shots.length > 0 && (
          <div className="shots">
            {form.shots.map((path, i) => (
              <div key={path}>
                <ProductPic src={urlOf(path)} name="Снимок" />
                <button type="button" className="link-btn" aria-label={`Убрать снимок ${i + 1}`} onClick={() => removeShot(path)}>Убрать</button>
              </div>
            ))}
          </div>
        )}
        <FileButton label={uploading ? 'Загружаю…' : 'Прикрепить снимок заказа'} multiple disabled={uploading} onFiles={(files) => void addShots(files)} />
        {shotError && <p role="alert" className="field-error">{shotError}</p>}
      </section>

      {form.goods.map((good, g) => (
        <section key={good.key} className="stack" aria-label={`Товар ${g + 1}`}>
          {form.goods.length > 1 && (
            <div className="top">
              <h2>Товар {g + 1}</h2>
              {!good.parts.some((part) => part.locked) && (
                <button type="button" className="link-btn" onClick={() => change((f) => ({ ...f, goods: f.goods.filter((_, i) => i !== g) }))}>Убрать</button>
              )}
            </div>
          )}
          {good.parts.length === 1 && <Owner part={good.parts[0]} onChange={(patch) => setPart(g, 0, patch)} />}
          <PhotoField name={good.nameRu || good.nameZh} path={good.photoPath} shots={form.shots} onChange={(photoPath) => setGood(g, { photoPath })} />
          <Field label="Название" value={good.nameRu} onChange={(e) => setGood(g, { nameRu: e.target.value })} {...at(`goods.${g}.nameRu`)} />
          {good.wish && <p className="note pre">Пожелание: {good.wish}</p>}
          <Field label="Цвет, размер" value={good.variant} onChange={(e) => setGood(g, { variant: e.target.value })} {...at(`goods.${g}.variant`)} />
          <div className="btn-pair">
            {good.parts.length === 1 && <Qty part={good.parts[0]} onChange={(patch) => setPart(g, 0, patch)} {...at(`goods.${g}.parts.0.qty`)} />}
            <Field label="Цена за штуку, ¥" inputMode="decimal" value={good.price} onChange={(e) => setGood(g, { price: e.target.value })} {...at(`goods.${g}.price`)} />
          </div>
          {good.parts.map((part, p) => {
            const fields = part.owner === 'client' && (
              <ClientFields part={part} at={at} path={`goods.${g}.parts.${p}`} onChange={(patch) => setPart(g, p, patch)} />
            )
            if (good.parts.length === 1) return fields && <div key={part.key} className="stack">{fields}</div>
            return (
              <div key={part.key} className="part" role="group" aria-label={`Часть ${p + 1}`}>
                <Owner part={part} onChange={(patch) => setPart(g, p, patch)} />
                <Qty part={part} onChange={(patch) => setPart(g, p, patch)} {...at(`goods.${g}.parts.${p}.qty`)} />
                {fields}
                {!part.locked && (
                  <button type="button" className="link-btn" onClick={() => setGood(g, { parts: good.parts.filter((_, i) => i !== p) })}>Убрать часть</button>
                )}
              </div>
            )
          })}
          <button type="button" className="link-btn" onClick={() => setGood(g, { parts: [...good.parts, emptyPart(good.parts[0].owner === 'mine' ? 'client' : 'mine')] })}>
            Разделить на нескольких
          </button>
          <details className="more">
            <summary>Вес, карго, ссылка, заметка</summary>
            <div className="stack">
              <div className="btn-pair">
                <Field label="Вес штуки, г" inputMode="numeric" value={good.weight} onChange={(e) => setGood(g, { weight: e.target.value })} {...at(`goods.${g}.weight`)} />
                <Field label="Карго за 1 кг, сом" inputMode="decimal" value={good.cargoKg ?? ''} onChange={(e) => setGood(g, { cargoKg: e.target.value })} {...at(`goods.${g}.cargoKg`)} />
              </div>
              <CargoNote good={good} onClear={() => setGood(g, { estCargo: '' })} />
              <Field label="Едет, дней" inputMode="numeric" value={good.estDays} onChange={(e) => setGood(g, { estDays: e.target.value })} {...at(`goods.${g}.estDays`)} />
              <Field label="Ссылка на товар" inputMode="url" value={good.url} onChange={(e) => setGood(g, { url: e.target.value })} {...at(`goods.${g}.url`)} />
              <Field label="Китайское название" value={good.nameZh} onChange={(e) => setGood(g, { nameZh: e.target.value })} {...at(`goods.${g}.nameZh`)} />
              <Area label="Заметка" value={good.note} onChange={(e) => setGood(g, { note: e.target.value })} />
            </div>
          </details>
        </section>
      ))}
      <Button variant="secondary" wide onClick={() => change((f) => ({ ...f, goods: [...f.goods, emptyGood(f.goods[f.goods.length - 1].parts[0].owner)] }))}>
        Ещё товар в этом заказе
      </Button>

      <section className="stack">
        <h2>Заказ на площадке</h2>
        <Tabs label="Площадка" value={form.platform} onChange={(platform) => set({ platform })}
          items={(Object.keys(PLATFORMS) as Form['platform'][]).sort((a, b) => ORDER.indexOf(a) - ORDER.indexOf(b)).map((id) => ({ id, label: PLATFORMS[id] }))} />
        <Field label="Номер заказа" value={form.orderNo} autoComplete="off" onChange={(e) => set({ orderNo: e.target.value })} {...at('orderNo')} />
        <div className="btn-pair">
          <Field label="Дата заказа" type="date" value={form.orderedOn} onChange={(e) => set({ orderedOn: e.target.value })} {...at('orderedOn')} />
          <Field label="Курс, сом за ¥1" inputMode="decimal" value={form.rate} onChange={(e) => set({ rate: e.target.value })} {...at('rate')} />
        </div>
        {data.settings.rate === null && <p className="note">Этот курс запомнится для следующих покупок. Поменять его можно в «Настройках».</p>}
        <div className="btn-pair">
          <Field label="Доставка в Китае, ¥" inputMode="decimal" value={form.domestic} onChange={(e) => set({ domestic: e.target.value })} {...at('domestic')} />
          <Field label="Скидка, ¥" inputMode="decimal" value={form.discount} onChange={(e) => set({ discount: e.target.value })} {...at('discount')} />
        </div>
        <Field label="Итого на площадке, ¥" inputMode="decimal" placeholder="Для сверки, можно не писать" value={form.total} onChange={(e) => set({ total: e.target.value })} {...at('total')} />
        <Field label="Трек-номера" value={form.tracks} autoComplete="off" onChange={(e) => set({ tracks: e.target.value })} {...at('tracks')} />
        <Field label="Продавец" value={form.seller} onChange={(e) => set({ seller: e.target.value })} {...at('seller')} />
      </section>

      <Summary form={form} read={read} single={single} />

      {tried > 0 && Object.keys(read.errors).length > 0 && <p role="alert" className="alert">Проверьте отмеченные поля.</p>}
      {error && <p role="alert" className="alert">{error}</p>}
      <Button type="submit" wide disabled={busy || uploading}>{purchaseId ? 'Сохранить изменения' : hasClient ? 'Сохранить заказ' : 'Сохранить покупку'}</Button>

      {duplicate && (
        <Dialog
          title="Такой заказ уже есть" busy={busy} error={error}
          text={duplicate.merged ? (duplicate.list.length ? 'Обновить его? Изменится вот что:' : 'Все данные совпадают, обновлять нечего.') : 'Номер заказа совпадает с другой покупкой. Проверьте его или откройте ту покупку.'}
          confirm={duplicate.list.length ? 'Обновить' : 'Открыть'} onConfirm={resolveDuplicate} onClose={() => setDuplicate(null)}
        >
          {duplicate.list.length > 0 && (
            <dl className="changes">
              {duplicate.list.map(({ label, from, to }) => <div key={label}><dt className="note">{label}</dt><dd>{from} → <b>{to}</b></dd></div>)}
            </dl>
          )}
        </Dialog>
      )}
      <datalist id="clients">{[...new Set(data.clients.map((client) => client.name))].map((name) => <option key={name} value={name} />)}</datalist>
    </form>
  )
}

const ORDER: Form['platform'][] = ['pinduoduo', '1688', 'alibaba', 'other']

type PartProps = { part: FormPart; onChange: (patch: Partial<FormPart>) => void }

function Owner({ part, onChange }: PartProps) {
  if (part.locked) return <p className="note">Для клиента: <b>{part.client}</b></p>
  return (
    <Tabs label="Для кого" segment value={part.owner} onChange={(owner) => onChange({ owner })}
      items={[{ id: 'client', label: 'Для клиента' }, { id: 'mine', label: 'Моё' }]} />
  )
}
function Qty({ part, onChange, ...rest }: PartProps & { error?: string; doubtful?: boolean }) {
  return <Field label="Количество" inputMode="numeric" value={part.qty} onChange={(e) => onChange({ qty: e.target.value })} {...rest} />
}
function ClientFields({ part, path, at, onChange }: PartProps & { path: string; at: (key: string) => { error?: string; doubtful?: boolean } }) {
  return (
    <>
      {!part.locked && <Field label="Клиент" list="clients" autoComplete="off" value={part.client} onChange={(e) => onChange({ client: e.target.value })} {...at(`${path}.client`)} />}
      <div className="stack" style={{ gap: 8 }}>
        <span className="note">Сколько платит клиент</span>
        <Tabs label="Сколько платит клиент" value={part.mode} onChange={(mode) => onChange({ mode, value: '' })}
          items={[{ id: 'per_unit', label: 'За штуку' }, { id: 'percent', label: 'Процент' }, { id: 'fee', label: 'Сумма сверху' }]} />
      </div>
      <div className="btn-pair">
        <Field label={VALUE_LABEL[part.mode]} inputMode="decimal" value={part.value} onChange={(e) => onChange({ value: e.target.value })} {...at(`${path}.value`)} />
        {!part.bought && <Field label="Предоплата, сом" inputMode="decimal" placeholder="Если есть" value={part.prepaid} onChange={(e) => onChange({ prepaid: e.target.value })} {...at(`${path}.prepaid`)} />}
      </div>
      {part.mode === 'percent' && (
        <label className="check"><input type="checkbox" checked={part.withCargo} onChange={(e) => onChange({ withCargo: e.target.checked })} />Процент и с карго тоже</label>
      )}
    </>
  )
}

/** Что вышло за штуку. У старых записей карго было сразу за штуку: оно остаётся, пока не впишут цену за килограмм. */
function CargoNote({ good, onClear }: { good: FormGood; onClear: () => void }) {
  const kg = parseMoney(good.cargoKg ?? '')
  const weight = whole(good.weight)
  if (kg !== null) return weight === null ? null : <p className="note">Карго за штуку примерно {formatSom(cargoPerUnit(kg, weight))}</p>
  if (good.cargoKg?.trim() || !good.estCargo.trim()) return null
  return <p className="note">Сейчас записано карго {good.estCargo} сом за штуку. Впишите вес и цену за килограмм, и оно пересчитается. <button type="button" className="link-btn" onClick={onClear}>Убрать карго</button></p>
}

/** Итоги сразу под формой: сверка с площадкой, себестоимость, сумма клиента. */
function Summary({ form, read, single }: { form: Form; read: ReadForm; single: boolean }) {
  if (read.computedFen === null || read.computedFen <= 0) return null
  const rows = form.goods.flatMap((good, g) => good.parts.map((part, p) => {
    const goodsTyiyn = read.costs?.[`${g}.${p}`]
    if (goodsTyiyn === undefined) return null
    const parsed = read.input?.goods[g].parts[p]
    const perUnit = read.input?.goods[g].estCargoTyiyn ?? null
    const qty = Number(part.qty)
    const cost = { goodsTyiyn, cargoTyiyn: perUnit === null ? null : perUnit * qty }
    const total = parsed?.pricing ? orderTotal(parsed.pricing, qty, cost).totalTyiyn : null
    const who = single ? '' : `${good.nameRu || `Товар ${g + 1}`}, ${part.owner === 'mine' ? 'моё' : part.client || 'клиент'}: `
    return { key: part.key, who, full: goodsTyiyn + (cost.cargoTyiyn ?? 0), qty, cargo: cost.cargoTyiyn !== null, total }
  })).filter((row) => row !== null)
  return (
    <dl className="rows">
      <Row label="Итого по строкам">{formatYuan(read.computedFen)}</Row>
      {read.mismatchFen !== 0 && <Row label="Не сходится с площадкой" marked>{formatYuan(read.mismatchFen)}</Row>}
      {rows.map((row) => (
        <Row key={row.key} label={`${row.who}${row.who ? 'себестоимость' : 'Себестоимость'} ${row.cargo ? 'примерно' : 'без карго'}`}>
          {formatSom(row.full)}{row.qty > 1 && <span className="note"><br />{formatSom(Math.round(row.full / row.qty))} за шт</span>}
        </Row>
      ))}
      {rows.map((row) => row.total !== null && <Row key={`${row.key}-total`} label={`${row.who}${row.who ? 'клиент' : 'Клиент'} заплатит`}>{formatSom(row.total)}</Row>)}
      {read.costs && <p className="note" style={{ paddingTop: 8 }}>По курсу {formatRate(Number(form.rate.replace(',', '.')))}. Доставка и скидка учтены.</p>}
    </dl>
  )
}
