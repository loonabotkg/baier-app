import { useState, type FormEvent } from 'react'
import { useNavigate, useParams } from 'react-router'
import { PhotoField } from '../components/PhotoField'
import { Button } from '../components/ui/Button'
import { Dialog } from '../components/ui/Dialog'
import { Empty } from '../components/ui/Empty'
import { Area, Field } from '../components/ui/Field'
import { Screen, Waiting } from '../components/ui/Screen'
import { deletePlan, savePlan } from '../lib/db/purchases'
import { useData } from '../lib/db/useData'
import { itemName, type Item } from '../lib/db/views'
import { planForm, readPlan } from '../lib/plan-form'
import { useDraft } from '../lib/useDraft'

/** Новая запись «Планирую» или правка прежней. */
export function Plan() {
  const { id } = useParams()
  const { data, failed, reload } = useData()
  const item = data?.items.find((row) => row.id === id && row.purchase_id === null)
  return (
    <Screen title={id ? 'Планирую' : 'Хочу купить'} back="/mine?tab=plan">
      {!id ? <PlanForm reload={reload} />
        : !data ? <Waiting failed={failed} onRetry={() => void reload()} />
          : item ? <PlanForm item={item} reload={reload} /> : <Empty text="Этой записи нет: её удалили или уже купили." />}
    </Screen>
  )
}

function PlanForm({ item, reload }: { item?: Item; reload: () => Promise<unknown> }) {
  const navigate = useNavigate()
  const { value: form, restored, change, reset, forget } = useDraft(`plan:${item?.id ?? 'new'}`, () => planForm(item))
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
  async function run(action: () => Promise<void>, message: string) {
    setBusy(true)
    setError(null)
    try {
      await action()
      forget()
      await reload()
      void navigate('/mine?tab=plan', { replace: true })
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
  const moreWrong = tried && Object.keys(errors).some((key) => key !== 'name')
  return (
    <form className="stack" onSubmit={submit} noValidate>
      {restored && <div className="alert">Это незаконченная запись, она сохранилась на устройстве.{' '}<button type="button" className="link-btn" onClick={reset}>Начать заново</button></div>}
      <Field label="Что купить" {...field('name')} />
      <Area label="Пожелание" placeholder="Цвет, материал, что важно" {...field('wish')} />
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
      {item && <Button variant="secondary" wide onClick={() => setAsking(true)}>Удалить</Button>}
      {item && asking && (
        <Dialog
          title="Удалить запись?" text={`«${itemName(item)}» исчезнет из «Планирую». Вернуть её будет нельзя.`} confirm="Удалить" busy={busy} error={error}
          onConfirm={() => void run(() => deletePlan(item.id), 'Не получилось удалить. Проверьте интернет и повторите.')} onClose={() => setAsking(false)}
        />
      )}
    </form>
  )
}
