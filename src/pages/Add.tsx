import { Link, useParams, useSearchParams } from 'react-router'
import { PurchaseForm } from '../components/PurchaseForm'
import { Empty } from '../components/ui/Empty'
import { Screen, Waiting } from '../components/ui/Screen'
import { purchaseInput } from '../lib/db/purchases'
import { useData } from '../lib/db/useData'
import { isMine } from '../lib/db/views'
import { emptyForm, formFromPlan } from '../lib/purchase-form'
import { today } from '../lib/text'

/** Новая покупка. ?from=номер: «Купил» из «Планирую», ?own: сразу «Моё». */
export function Add() {
  const { data, failed, reload } = useData()
  const [params] = useSearchParams()
  const from = params.get('from')
  const client = data?.clients.find((row) => row.id === params.get('client'))
  function forClient(name: string, rate: number | null) {
    const form = emptyForm(rate, 'client', today())
    form.goods[0].parts[0].client = name
    return form
  }
  const plan = data?.items.find((item) => item.id === from && item.purchase_id === null)
  return (
    <Screen title={from ? 'Купил' : 'Новая покупка'} back={!from ? '/home' : plan && !isMine(plan) ? '/orders?tab=plan' : '/mine?tab=plan'}>
      {!data ? <Waiting failed={failed} onRetry={() => void reload()} />
        : from && !plan ? <Empty text="Этой записи уже нет в «Планирую»."><Link className="btn secondary" to="/mine">Открыть «Моё»</Link></Empty>
          : (
            <>
              {!from && <Link className="link-btn" to={params.has('own') ? '/plan/new?own' : client ? `/plan/new?client=${client.id}` : '/plan/new'}>Ещё не куплено? Записать пожелание</Link>}
              <PurchaseForm
                key={from ?? client?.id ?? 'new'} data={data} reload={reload} draftKey={from ? `buy:${from}` : client ? `new:${client.id}` : 'new'}
                owner={params.has('own') ? 'mine' : 'client'} start={plan ? () => formFromPlan(plan, data, today()) : client && (() => forClient(client.name, data.settings.rate))}
              />
            </>
          )}
    </Screen>
  )
}

export function EditPurchase() {
  const { id = '' } = useParams()
  const { data, failed, reload } = useData()
  const found = data?.purchases.some((row) => row.id === id)
  return (
    <Screen title="Изменить покупку" back="/mine">
      {!data ? <Waiting failed={failed} onRetry={() => void reload()} />
        : !found ? <Empty text="Такой покупки нет." />
          : <PurchaseForm data={data} reload={reload} draftKey={`edit:${id}`} initial={purchaseInput(data, id)} purchaseId={id} />}
    </Screen>
  )
}
