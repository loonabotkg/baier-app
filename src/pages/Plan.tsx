import { useState, type FormEvent } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router'
import { PhotoField } from '../components/PhotoField'
import { Button } from '../components/ui/Button'
import { Dialog } from '../components/ui/Dialog'
import { Empty } from '../components/ui/Empty'
import { Area, Field } from '../components/ui/Field'
import { Screen, Waiting } from '../components/ui/Screen'
import { Tabs } from '../components/ui/Tabs'
import type { Data } from '../lib/db/data'
import { deletePlan, savePlan } from '../lib/db/purchases'
import { useData } from '../lib/db/useData'
import { clientOf, isMine, itemName, type Item } from '../lib/db/views'
import { planForm, readPlan } from '../lib/plan-form'
import { useDraft } from '../lib/useDraft'

const listOf = (own: boolean) => (own ? '/mine?tab=plan' : '/orders?tab=plan')

/** Новая запись «Планирую» или правка прежней. ?own: сразу «Моё». */
export function Plan() {
  const { id } = useParams()
  const [params] = useSearchParams()
  const { data, failed, reload } = useData()
  const clientId = params.get('client')
  const item = data?.items.find((row) => row.id === id && row.purchase_id === null)
  const own = item ? isMine(item) : params.has('own')
  return (
    <Screen title={id ? 'Планирую' : 'Новое пожелание'} back={item?.order_id ? `/order/${item.order_id}` : listOf(own)}>
      {!id && !(clientId && !data) ? <PlanForm data={data} clientId={clientId} own={own} reload={reload} />
        : !data ? <Waiting failed={failed} onRetry={() => void reload()} />
          : item ? <PlanForm data={data} own={own} item={item} reload={reload} /> : <Empty text="Этой записи нет: её удалили или уже купили." />}
    </Screen>
  )
}

function PlanForm({ data, clientId, own, item, reload }: { data: Data | null; clientId?: string | null; own: boolean; item?: Item; reload: () => Promise<Data | null> }) {
  const navigate = useNavigate()
  const { value: form, restored, change, reset, forget } = useDraft(`plan:${item?.id ?? (clientId ? `new:${clientId}` : 'new')}`,
    () => planForm(own ? 'mine' : 'client', item && data ? clientOf(data, item)?.name : data?.clients.find((row) => row.id === clientId)?.name, item))
  // Аванс уже внесён: передать другому или удалить нельзя, есть отмена заказа.
  const paid = Boolean(item?.order_id && data?.payments.some((row) => row.order_id === item.order_id))
  const [tried, setTried] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [asking, setAsking] = useState(false)
  const { row, errors } = readPlan(form)
  const field = (key: keyof typeof errors) => ({
    value: form[key] as string,
    onChange: (event: { target: { value: string } }) => change((f) => ({ ...f, [key]: event.target.value })),
    error: tried ? errors[key] : undefined,
  })
  async function run(action: () => Promise<void>, message: string, removed = false) {
    setBusy(true)
    setError(null)
    try {
      await action()
      forget()
      const fresh = await reload()
      const orderId = item && !removed ? fresh?.items.find((row) => row.id === item.id)?.order_id : null
      void navigate(orderId ? `/order/${orderId}` : listOf(form.owner === 'mine'), { replace: true })
    } catch {
      setError(message)
      setBusy(false)
    }
  }
  function submit(event: FormEvent) {
    event.preventDefault()
    if (!row) return setTried(true)
    void run(() => savePlan(item ? row : { ...row, id: form.id }, item?.id), 'Не получилось сохранить. Всё введённое осталось здесь. Проверьте интернет и повторите.')
  }
  const moreWrong = tried && Object.keys(errors).some((key) => !['name', 'client', 'price'].includes(key))
  return (
    <form className="stack" onSubmit={submit} noValidate>
      {restored && <div className="alert">Это незаконченная запись, она сохранилась на устройстве.{' '}<button type="button" className="link-btn" onClick={reset}>Начать заново</button></div>}
      {paid ? <p className="note">Для клиента: <b>{form.client}</b></p> : <Tabs label="Для кого" segment value={form.owner} onChange={(owner) => change((f) => ({ ...f, owner }))}
        items={[{ id: 'client', label: 'Для клиента' }, { id: 'mine', label: 'Моё' }]} />}
      {form.owner === 'client' && !paid && <Field label="Клиент" list="clients" autoComplete="off" {...field('client')} />}
      <datalist id="clients">{[...new Set(data?.clients.map((client) => client.name))].map((name) => <option key={name} value={name} />)}</datalist>
      <Field label="Что купить" {...field('name')} />
      <Area label="Пожелание" placeholder="Цвет, материал, что важно" {...field('wish')} />
      {form.owner === 'client' && <Field label="Цена клиенту за штуку, сом" inputMode="decimal" placeholder="Можно позже" {...field('price')} />}
      <details className="more" open={moreWrong || undefined}>
        <summary>Подробнее</summary>
        <div className="stack">
          <PhotoField name={form.name} path={form.photoPath} onChange={(photoPath) => change((f) => ({ ...f, photoPath }))} />
          <Field label="Ссылка на товар" inputMode="url" {...field('url')} />
          <Field label="Цвет, размер" {...field('variant')} />
          <div className="btn-pair">
            <Field label="Количество" inputMode="numeric" {...field('qty')} />
            <Field label="Бюджет, сом" inputMode="decimal" {...field('budget')} />
          </div>
          <Field label="Нужно к" type="date" {...field('neededBy')} />
          <Area label="Заметка" {...field('note')} />
        </div>
      </details>
      {error && !asking && <p role="alert" className="alert">{error}</p>}
      <Button type="submit" wide disabled={busy}>Сохранить</Button>
      {item && !paid && <Button variant="secondary" wide onClick={() => setAsking(true)}>Удалить</Button>}
      {item && asking && (
        <Dialog
          title="Удалить запись?" text={`«${itemName(item)}» исчезнет из планов. Вернуть её будет нельзя.`} confirm="Удалить" busy={busy} error={error}
          onConfirm={() => void run(() => deletePlan(item.id), 'Не получилось удалить. Проверьте интернет и повторите.', true)} onClose={() => setAsking(false)}
        />
      )}
    </form>
  )
}
