import { useNavigate } from 'react-router'
import { Button } from '../components/ui/Button'
import { Field } from '../components/ui/Field'
import { MoneyCard } from '../components/ui/MoneyCard'
import { Row } from '../components/ui/Row'
import { Screen, Waiting } from '../components/ui/Screen'
import { Tabs } from '../components/ui/Tabs'
import type { Data } from '../lib/db/data'
import { useData } from '../lib/db/useData'
import { formatSom, parseMoney } from '../lib/money'
import { emptyQuote, quote, repeatForm } from '../lib/repeat'
import { formatRate } from '../lib/text'
import { useDraft } from '../lib/useDraft'

export function Calculator() {
  const { data, failed, reload } = useData()
  return (
    <Screen title="Посчитать цену" back="/home">
      {data ? <Form data={data} /> : <Waiting failed={failed} onRetry={() => void reload()} />}
    </Screen>
  )
}

function Form({ data }: { data: Data }) {
  const navigate = useNavigate()
  const { value: form, change, reset } = useDraft('calculator', () => emptyQuote(data.settings.rate === null ? '' : formatRate(data.settings.rate)))
  const { result, errors } = quote(form)
  const field = (key: Exclude<keyof typeof form, 'mode'>) => ({
    value: form[key], autoComplete: 'off', onChange: (event: { target: { value: string } }) => change((f) => ({ ...f, [key]: event.target.value })),
    // Пустые поля не ругаем: расчёт появится, когда всё будет заполнено.
    error: key !== 'name' && (form[key].trim() || (key === 'weight' && form.cargoKg.trim())) ? errors[key] : undefined,
  })
  function createOrder() {
    if (!result) return
    const start = {
      ...repeatForm({
        copiedFrom: null, nameRu: form.name.trim() || null, nameZh: null, params: {}, platform: null, seller: null, url: null, photoPath: null,
        unitPriceFen: parseMoney(form.price)!, unitGoodsFen: result.unitGoodsFen, weightG: result.weightG, estCargoTyiyn: result.estCargoTyiyn, estDays: null,
      }),
      qty: String(result.qty), price: String(result.unitPriceTyiyn / 100), rate: form.rate,
    }
    // Новый расчёт важнее незаконченного заказа по прежнему.
    localStorage.removeItem('draft:repeat:calc')
    void navigate('/repeat/calc', { state: { form: start } })
  }
  return (
    <div className="stack">
      <Field label="Товар" placeholder="Можно не писать" {...field('name')} />
      <div className="btn-pair">
        <Field label="Количество" inputMode="numeric" {...field('qty')} />
        <Field label="Цена за штуку, ¥" inputMode="decimal" {...field('price')} />
      </div>
      <div className="btn-pair">
        <Field label="Доставка в Китае, ¥" inputMode="decimal" placeholder="На всё, если есть" {...field('domestic')} />
        <Field label="Курс, сом за ¥1" inputMode="decimal" {...field('rate')} />
      </div>
      <div className="btn-pair">
        <Field label="Вес штуки, г" inputMode="numeric" placeholder="Если знаете" {...field('weight')} />
        <Field label="Карго за 1 кг, сом" inputMode="decimal" placeholder="Если знаете" {...field('cargoKg')} />
      </div>
      <div className="stack" style={{ gap: 8 }}>
        <span className="note">Сколько хотите заработать</span>
        <Tabs label="Сколько хотите заработать" segment value={form.mode} onChange={(mode) => change((f) => ({ ...f, mode, target: '' }))}
          items={[{ id: 'sum', label: 'Сумма' }, { id: 'percent', label: 'Процент' }]} />
        <Field label={form.mode === 'sum' ? 'Прибыль со всего заказа, сом' : 'Процент к себестоимости'} inputMode="decimal" {...field('target')} />
      </div>
      {result ? (
        <>
          <MoneyCard label="Цена клиенту за штуку" tyiyn={result.unitPriceTyiyn} aside={<>Клиент платит<br /><b>{formatSom(result.totalTyiyn)}</b></>} />
          <dl className="rows">
            {result.estCargoTyiyn !== null && <Row label="Карго за штуку">{formatSom(result.estCargoTyiyn)}</Row>}
            <Row label={`Себестоимость ${result.estCargoTyiyn === null ? 'без карго' : 'с карго'}`}>
              {formatSom(result.costTyiyn)}{result.qty > 1 && <span className="note"><br />{formatSom(Math.round(result.costTyiyn / result.qty))} за шт</span>}
            </Row>
            <Row label={`Прибыль ${result.estCargoTyiyn === null ? 'без учёта карго' : 'примерно'}`}>{formatSom(result.profitTyiyn)}</Row>
          </dl>
          <p className="note">Цена округлена вверх до 10 сом.{result.estCargoTyiyn === null && ' Карго не указано: когда оно придёт, прибыль станет меньше.'}</p>
        </>
      ) : <p className="note">Заполните количество, цену, курс и прибыль, и здесь появится цена для клиента.</p>}
      <div className="btn-pair">
        <Button variant="secondary" onClick={reset}>Очистить</Button>
        <Button disabled={!result} onClick={createOrder}>Создать заказ</Button>
      </div>
    </div>
  )
}
