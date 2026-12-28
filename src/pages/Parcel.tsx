import { useState, type FormEvent } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router'
import { Button } from '../components/ui/Button'
import { Dialog } from '../components/ui/Dialog'
import { Empty } from '../components/ui/Empty'
import { Field } from '../components/ui/Field'
import { Screen, Waiting } from '../components/ui/Screen'
import { cargoShares } from '../lib/calc'
import type { Data } from '../lib/db/data'
import { deleteParcel, matchedPurchases, saveParcel, type Parcel as ParcelRow } from '../lib/db/parcels'
import { useData } from '../lib/db/useData'
import { clientOf, itemName, lineOf, variantOf, type Item } from '../lib/db/views'
import { formatSom } from '../lib/money'
import { changeCargo, emptyParcel, parcelForm, readParcel, readTracks } from '../lib/parcel-form'
import { matches } from '../lib/text'
import { useDraft } from '../lib/useDraft'

/** Новая посылка или правка прежней. ?order: сразу с товарами и треками этого заказа. */
export function Parcel() {
  const { id } = useParams()
  const [params] = useSearchParams()
  const orderId = params.get('order')
  const { data, failed, reload } = useData()
  const parcel = data?.parcels.find((row) => row.id === id)
  return (
    <Screen title={id ? 'Посылка' : 'Новая посылка'} back={orderId ? `/order/${orderId}` : '/parcels'}>
      {!data ? <Waiting failed={failed} onRetry={() => void reload()} />
        : id && !parcel ? <Empty text="Такой посылки нет." />
          : <ParcelForm key={id ?? orderId ?? 'new'} data={data} parcel={parcel} orderId={orderId} reload={reload} />}
    </Screen>
  )
}

function forOrder(data: Data, orderId: string) {
  const items = data.items.filter((item) => item.order_id === orderId && item.purchase_id !== null && item.parcel_id === null)
  const tracks = data.purchases.filter((buy) => items.some((item) => item.purchase_id === buy.id)).flatMap((buy) => buy.track_numbers)
  return { ...emptyParcel(), tracks: tracks.join(', '), picked: Object.fromEntries(items.map((item) => [item.id, true])) }
}

type Props = { data: Data; parcel?: ParcelRow; orderId: string | null; reload: () => Promise<unknown> }

function ParcelForm({ data, parcel, orderId, reload }: Props) {
  const navigate = useNavigate()
  const { value: form, restored, change, reset, forget } = useDraft(`parcel:${parcel?.id ?? orderId ?? 'new'}`,
    () => (parcel ? parcelForm(parcel) : orderId ? forOrder(data, orderId) : emptyParcel()))
  const [tried, setTried] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [asking, setAsking] = useState(false)
  const [query, setQuery] = useState('')
  const { row, errors } = readParcel(form)

  const tracks = readTracks(form.tracks)
  const found = new Map(matchedPurchases(data, tracks).map((match) => [match.id, match.sure]))
  // Товары, снятые при прошлом сохранении, сами не возвращаются, пока трек прежний.
  const trackChanged = !parcel || tracks.join() !== parcel.track_numbers.join()
  const buys = new Map(data.purchases.map((buy) => [buy.id, buy]))
  const boughtOn = (item: Item) => buys.get(item.purchase_id!)?.ordered_on ?? item.created_at
  const free = data.items.filter((item) => item.purchase_id !== null && (item.parcel_id === null || item.parcel_id === parcel?.id))
    .sort((a, b) => boughtOn(b).localeCompare(boughtOn(a)))
  const inParcel = (item: Item) => Boolean(parcel && item.parcel_id === parcel.id)
  const isPicked = (item: Item) => form.picked[item.id] ?? (inParcel(item) || (trackChanged && found.get(item.purchase_id!) === true))
  const near = free.filter((item) => inParcel(item) || found.has(item.purchase_id!) || (orderId !== null && item.order_id === orderId))
  const others = free.filter((item) => !near.includes(item))
  const picked = free.filter(isPicked)
  const toCheck = near.some((item) => found.get(item.purchase_id!) === false)
  const shares = row?.cargo_tyiyn && picked.length ? cargoShares(row.cargo_tyiyn, picked.map(lineOf)) : null

  const field = (key: keyof typeof errors) => ({
    value: form[key], onChange: (event: { target: { value: string } }) => change((f) => ({ ...f, [key]: event.target.value })), error: tried ? errors[key] : undefined,
  })
  const cargoField = (key: 'weight' | 'cargoKg' | 'cargo') => ({ ...field(key), onChange: (event: { target: { value: string } }) => change((f) => changeCargo(f, { [key]: event.target.value })) })
  async function run(action: () => Promise<void>, message: string, next: string) {
    setBusy(true)
    setError(null)
    try {
      await action()
      forget()
      await reload()
      void navigate(next, { replace: true })
    } catch {
      setError(message)
      setBusy(false)
    }
  }
  function submit(event: FormEvent) {
    event.preventDefault()
    if (!row) return setTried(true)
    void run(() => saveParcel(row, picked.map((item) => item.id), !parcel), 'Не получилось сохранить. Всё введённое осталось здесь. Проверьте интернет и повторите.',
      orderId ? `/order/${orderId}` : `/parcels${row.arrived_on ? '?tab=arrived' : ''}`)
  }
  const line = (item: Item) => (
    <label key={item.id} className="check pick">
      <input type="checkbox" checked={isPicked(item)} onChange={(e) => change((f) => ({ ...f, picked: { ...f.picked, [item.id]: e.target.checked } }))} />
      <span>
        <b>{itemName(item)}</b>
        <span className="note">{[variantOf(item.params), `${item.qty}\u00a0шт`, clientOf(data, item)?.name ?? 'моё'].filter(Boolean).join(', ')}</span>
      </span>
      {shares && isPicked(item) && <b className="share">{formatSom(shares[item.id])}</b>}
    </label>
  )
  const shownOthers = others.filter((item) => isPicked(item) || matches(query, [itemName(item), item.name_zh, clientOf(data, item)?.name ?? 'моё', buys.get(item.purchase_id!)?.order_no ?? null]))

  return (
    <form className="stack" onSubmit={submit} noValidate>
      {restored && <div className="alert">Это незаконченная запись, она сохранилась на устройстве.{' '}<button type="button" className="link-btn" onClick={reset}>Начать заново</button></div>}
      <Field label="Трек-номера" autoComplete="off" placeholder="Можно несколько, через запятую" {...field('tracks')} />
      <div className="btn-pair">
        <Field label="Вес посылки, кг" inputMode="decimal" autoComplete="off" {...cargoField('weight')} />
        <Field label="Карго за 1 кг, сом" inputMode="decimal" autoComplete="off" {...cargoField('cargoKg')} />
      </div>
      <Field label="Карго всего, сом" inputMode="decimal" autoComplete="off" placeholder="Посчитается само или впишите" {...cargoField('cargo')} />
      <div className="btn-pair">
        <Field label="Отправлена" type="date" {...field('sentOn')} />
        <Field label="Прибыла" type="date" {...field('arrivedOn')} />
      </div>

      <section>
        <h2>Что в посылке</h2>
        {toCheck && <p className="note">У этой покупки несколько треков. Отметьте, что едет именно здесь.</p>}
        {near.map(line)}
        {picked.length === 0 && <p className="alert">Не привязано. {tracks.length > 0 && near.length === 0 && 'Такого трека нет ни у одной покупки. '}{free.length > 0 ? 'Отметьте товары сами или сохраните так.' : 'Свободных купленных товаров нет, посылку можно сохранить так.'}</p>}
        {others.length > 0 && (
          <details className="more" open={others.some(isPicked) || undefined}>
            <summary>Другие товары без посылки: {others.length}</summary>
            {others.length > 5 && <div className="field"><input type="search" aria-label="Найти товар" placeholder="Найти товар" value={query} onChange={(e) => setQuery(e.target.value)} /></div>}
            {shownOthers.map(line)}
          </details>
        )}
        {shares && picked.length > 1 && (
          <p className="note" style={{ paddingTop: 8 }}>
            {picked.every((item) => item.weight_g !== null) ? 'Карго поделено по весу товаров.' : 'Карго поделено поровну на каждую штуку: вес указан не у всех товаров. Впишите вес штуки в покупке, и деление станет точнее.'}
          </p>
        )}
      </section>

      {tried && !row && <p role="alert" className="alert">Проверьте отмеченные поля.</p>}
      {error && !asking && <p role="alert" className="alert">{error}</p>}
      <Button type="submit" wide disabled={busy}>Сохранить</Button>
      {parcel && <Button variant="secondary" wide onClick={() => setAsking(true)}>Удалить</Button>}
      {parcel && asking && (
        <Dialog
          title="Удалить посылку?" confirm="Удалить" busy={busy} error={error} onClose={() => setAsking(false)}
          text={`${parcel.track_numbers.join(', ')}. Товары останутся, но карго этой посылки пропадёт из расчётов. Этап заказов не изменится.`}
          onConfirm={() => void run(() => deleteParcel(parcel.id), 'Не получилось удалить. Проверьте интернет и повторите.', '/parcels')}
        />
      )}
    </form>
  )
}
