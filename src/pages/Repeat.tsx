import { useState, type FormEvent } from 'react'
import { useLocation, useNavigate, useParams } from 'react-router'
import { MessageDialog } from '../components/MessageDialog'
import { Button } from '../components/ui/Button'
import { Empty } from '../components/ui/Empty'
import { Field } from '../components/ui/Field'
import { MoneyCard } from '../components/ui/MoneyCard'
import { ProductPic } from '../components/ui/ProductPic'
import { Row } from '../components/ui/Row'
import { Screen, Waiting } from '../components/ui/Screen'
import type { Data } from '../lib/db/data'
import { useFileUrls } from '../lib/db/files'
import { savePlan } from '../lib/db/purchases'
import { useData } from '../lib/db/useData'
import { isMine, PLATFORMS, variantOf } from '../lib/db/views'
import { quoteText } from '../lib/messages'
import { formatSom, formatYuan } from '../lib/money'
import { draftFromItem, estimate, itemView, readRepeat, repeatForm, type RepeatForm } from '../lib/repeat'
import { days, formatRate, parseRate } from '../lib/text'
import { useDraft } from '../lib/useDraft'

/** Новый заказ по товару, который уже покупали. /repeat/calc: по расчёту из калькулятора. */
export function Repeat() {
  const { id = '' } = useParams()
  const calculated = (useLocation().state as { form?: RepeatForm } | null)?.form
  const { data, failed, reload } = useData()
  const view = data && id !== 'calc' ? itemView(data, id) : undefined
  const start = id === 'calc' ? calculated && (() => calculated) : view && (() => repeatForm(draftFromItem(view)))
  return (
    <Screen title="Новый заказ" back={id === 'calc' ? '/calculator' : `/item/${id}`}>
      {!data ? <Waiting failed={failed} onRetry={() => void reload()} />
        : start ? <OrderForm key={id} data={data} draftKey={`repeat:${id}`} start={start} source={view && (isMine(view.item) ? 'Данные из моей покупки' : 'Данные из прошлого заказа')} reload={reload} />
          : <Empty text={id === 'calc' ? 'Сначала посчитайте цену.' : 'Такого товара нет.'} />}
    </Screen>
  )
}

type Props = { data: Data; draftKey: string; start: () => RepeatForm; source?: string; reload: () => Promise<Data | null> }

function OrderForm({ data, draftKey, start, source, reload }: Props) {
  const navigate = useNavigate()
  const { value: form, restored, change, reset, forget } = useDraft(draftKey, start)
  const [tried, setTried] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [writing, setWriting] = useState(false)
  const { draft } = form
  const urlOf = useFileUrls([draft.photoPath])
  const { row, errors, qty, price } = readRepeat(form)
  const rate = form.rate ? parseRate(form.rate) : data.settings.rate
  const result = qty && price && rate ? estimate(draft, qty, rate, price) : null
  const contact = data.clients.find((client) => client.name.trim().toLowerCase() === form.client.trim().toLowerCase())?.contact ?? null
  const field = (key: keyof typeof errors) => ({
    value: form[key], onChange: (event: { target: { value: string } }) => change((f) => ({ ...f, [key]: event.target.value })), error: tried ? errors[key] : undefined,
  })
  async function submit(event: FormEvent) {
    event.preventDefault()
    if (!row) return setTried(true)
    setBusy(true)
    setError(null)
    try {
      await savePlan(row)
      forget()
      if (!source) localStorage.removeItem('draft:calculator')
      const orderId = (await reload())?.items.find((item) => item.id === form.id)?.order_id
      void navigate(orderId ? `/order/${orderId}` : '/orders?tab=plan', { replace: true })
    } catch {
      setError('Не получилось сохранить. Всё введённое осталось здесь. Проверьте интернет и повторите.')
      setBusy(false)
    }
  }
  return (
    <form className="stack" onSubmit={(event) => void submit(event)} noValidate>
      {restored && <div className="alert">Это незаконченная запись, она сохранилась на устройстве.{' '}<button type="button" className="link-btn" onClick={reset}>Начать заново</button></div>}
      {source ? (
        <div className="card">
          <div className="head">
            <ProductPic src={urlOf(draft.photoPath)} name={form.name} size={68} />
            <div>
              <b>{form.name}</b>
              <p className="note">{[variantOf(draft.params), draft.platform && PLATFORMS[draft.platform]].filter(Boolean).join('. ')}</p>
              <p className="note">{source}</p>
            </div>
          </div>
        </div>
      ) : <Field label="Название" {...field('name')} />}
      <dl className="rows">
        <Row label="Цена у продавца">{formatYuan(draft.unitPriceFen)}</Row>
        {Math.round(draft.unitGoodsFen) !== draft.unitPriceFen && <Row label="С доставкой по Китаю">≈ {formatYuan(Math.round(draft.unitGoodsFen))}</Row>}
        <Row label="Карго за штуку">{draft.estCargoTyiyn === null ? 'пока неизвестно' : `≈ ${formatSom(draft.estCargoTyiyn)}`}</Row>
        {draft.estDays !== null && draft.estDays > 0 && <Row label="Срок доставки">≈ {days(draft.estDays)}</Row>}
        {rate && <Row label="Курс">{formatRate(rate)}</Row>}
      </dl>
      <Field label="Клиент" list="clients" autoComplete="off" {...field('client')} />
      <datalist id="clients">{[...new Set(data.clients.map((client) => client.name))].map((name) => <option key={name} value={name} />)}</datalist>
      <div className="btn-pair">
        <Field label="Количество" inputMode="numeric" autoComplete="off" {...field('qty')} />
        <Field label="Цена за штуку, сом" inputMode="decimal" autoComplete="off" {...field('price')} />
      </div>
      {data.settings.rate === null && source && <Field label="Курс, сом за ¥1" inputMode="decimal" placeholder="Чтобы посчитать прибыль" value={form.rate} onChange={(e) => change((f) => ({ ...f, rate: e.target.value }))} />}
      {result && (
        <MoneyCard
          label={`${result.profitTyiyn < 0 ? 'Убыток' : 'Прибыль'} ${draft.estCargoTyiyn === null ? 'без учёта карго' : 'примерно'}`} tyiyn={Math.abs(result.profitTyiyn)}
          aside={<>Клиент платит<br /><b>{formatSom(result.totalTyiyn)}</b></>}
        />
      )}
      {error && <p role="alert" className="alert">{error}</p>}
      <div className="btn-pair">
        <Button variant="secondary" onClick={() => (row ? setWriting(true) : setTried(true))}>Отправить цену</Button>
        <Button type="submit" disabled={busy}>Создать заказ</Button>
      </div>
      <p className="note">Заказ попадёт в «Планы». Когда купите товар, нажмите в нём «Купил».</p>
      {writing && row && qty && price && (
        <MessageDialog
          contact={contact} onClose={() => setWriting(false)}
          messages={[{ id: 'quote', label: 'Цена', text: quoteText(form.client.trim(), [{ name_ru: form.name.trim(), name_zh: null, params: draft.params, qty, unitPriceTyiyn: price }], draft.estDays) }]}
        />
      )}
    </form>
  )
}
