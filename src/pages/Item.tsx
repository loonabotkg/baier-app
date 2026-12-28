import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { Button } from '../components/ui/Button'
import { Dialog } from '../components/ui/Dialog'
import { Empty } from '../components/ui/Empty'
import { ProductPic } from '../components/ui/ProductPic'
import { Row } from '../components/ui/Row'
import { Screen, Waiting } from '../components/ui/Screen'
import { orderTotal } from '../lib/calc'
import type { Data } from '../lib/db/data'
import { removeFiles, useFileUrls } from '../lib/db/files'
import { deletePurchase, pricingText } from '../lib/db/purchases'
import { useData } from '../lib/db/useData'
import { clientOf, isMine, itemCosts, itemName, PLATFORMS, pricingOf, STAGES, variantOf, type Item as ItemRow } from '../lib/db/views'
import { formatSom, formatYuan } from '../lib/money'
import { days, formatDate, formatRate } from '../lib/text'
import { unitCost } from './Mine'

export function Item() {
  const { id } = useParams()
  const { data, failed, reload } = useData()
  const item = data?.items.find((row) => row.id === id && row.purchase_id !== null)
  return (
    <Screen title={item && !isMine(item) ? 'Товар клиента' : 'Моя покупка'} back="/mine">
      {!data ? <Waiting failed={failed} onRetry={() => void reload()} />
        : item ? <Details key={item.id} data={data} item={item} reload={reload} /> : <Empty text="Такой покупки нет." />}
    </Screen>
  )
}

function Details({ data, item, reload }: { data: Data; item: ItemRow; reload: () => Promise<unknown> }) {
  const navigate = useNavigate()
  const [asking, setAsking] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const buy = data.purchases.find((row) => row.id === item.purchase_id)!
  const siblings = data.items.filter((row) => row.purchase_id === buy.id && row.id !== item.id)
  const shots = data.shots.filter((shot) => shot.purchase_id === buy.id).map((shot) => shot.path)
  const urlOf = useFileUrls([item.photo_path, ...shots])
  const cost = itemCosts(data).get(item.id)!
  const order = data.orders.find((row) => row.id === item.order_id)
  const client = clientOf(data, item)
  const pricing = pricingOf(item)
  const variant = variantOf(item.params)

  async function remove() {
    setBusy(true)
    setError(null)
    try {
      await deletePurchase(buy.id)
      void removeFiles(shots)
      await reload()
      void navigate('/mine', { replace: true })
    } catch {
      setError('Не получилось удалить. Проверьте интернет и повторите.')
      setBusy(false)
    }
  }

  return (
    <>
      <div className="top inner">
        <ProductPic src={urlOf(item.photo_path)} name={itemName(item)} size={84} />
        <div style={{ minWidth: 0 }}>
          <h3 className="pre">{itemName(item)}</h3>
          <p className="note">{[variant, `${item.qty}\u00a0шт`].filter(Boolean).join(', ')}</p>
          <p className="note">{PLATFORMS[buy.platform]}{buy.ordered_on && `, ${formatDate(buy.ordered_on)}`}</p>
        </div>
      </div>

      {order && client && <Link className="link-btn" to={`/order/${order.id}`}>Заказ: {client.name}</Link>}
      {order && client && (
        <dl className="rows">
          <Row label="Этап">{STAGES[order.stage]}</Row>
          {pricing && <Row label="Цена клиенту">{pricingText(pricing)}</Row>}
          {pricing && <Row label={`Клиент платит${cost.state === 'exact' ? '' : ' примерно'}`}>{formatSom(orderTotal(pricing, item.qty, cost).totalTyiyn)}</Row>}
        </dl>
      )}

      <section>
        <h2>Себестоимость</h2>
        <dl className="rows">
          <Row label={`Товар, ${item.qty} × ${formatYuan(item.unit_price_fen ?? 0)}`}>{formatYuan(item.qty * (item.unit_price_fen ?? 0))}</Row>
          {buy.domestic_fen > 0 && <Row label={siblings.length ? 'Доставка по Китаю на весь заказ' : 'Доставка по Китаю'}>{formatYuan(buy.domestic_fen)}</Row>}
          {buy.discount_fen > 0 && <Row label={siblings.length ? 'Скидка на весь заказ' : 'Скидка'}>{formatYuan(-buy.discount_fen)}</Row>}
          <Row label="Курс">{formatRate(buy.rate)}</Row>
          <Row label={siblings.length ? 'Товар с долей доставки' : 'Товар с доставкой'}>{formatSom(cost.goodsTyiyn)}</Row>
          <Row label={cost.state === 'approx' ? 'Карго примерно' : 'Карго'}>{cost.cargoTyiyn === null ? 'пока неизвестно' : formatSom(cost.cargoTyiyn)}</Row>
          <Row label={cost.state === 'no_cargo' ? 'Всего без карго' : cost.state === 'approx' ? 'Всего примерно' : 'Всего'}>{formatSom(cost.goodsTyiyn + (cost.cargoTyiyn ?? 0))}</Row>
          <Row label="За штуку" marked>{formatSom(unitCost(item, cost))}</Row>
        </dl>
      </section>

      <section>
        <h2>Подробности</h2>
        <dl className="rows">
          {buy.order_no && <Row label="Номер заказа">{buy.order_no}</Row>}
          {buy.track_numbers.length > 0 && <Row label="Трек">{buy.track_numbers.join(', ')}</Row>}
          {buy.seller && <Row label="Продавец">{buy.seller}</Row>}
          {cost.days !== null && <Row label={cost.daysExact ? 'Ехал' : 'Едет около'}>{days(cost.days)}</Row>}
          {item.weight_g !== null && <Row label="Вес штуки">{item.weight_g} г</Row>}
          {item.name_zh && item.name_ru && <Row label="По-китайски">{item.name_zh}</Row>}
          {item.needed_by && <Row label="Нужно к">{formatDate(item.needed_by)}</Row>}
          {item.budget_tyiyn !== null && <Row label="Бюджет">{formatSom(item.budget_tyiyn)}</Row>}
        </dl>
        {item.wish && <p className="pre" style={{ paddingTop: 12 }}><span className="note">Пожелание</span><br />{item.wish}</p>}
        {item.note && <p className="pre" style={{ paddingTop: 12 }}><span className="note">Заметка</span><br />{item.note}</p>}
        {item.url && /^https?:\/\//i.test(item.url) && <a className="link-btn" href={item.url} target="_blank" rel="noopener noreferrer">Открыть товар на площадке</a>}
      </section>

      {shots.length > 0 && (
        <div className="shots">
          {shots.map((path, i) => (
            <a key={path} href={urlOf(path)} target="_blank" rel="noopener noreferrer" aria-label={`Открыть снимок ${i + 1}`}><ProductPic src={urlOf(path)} name="Снимок" /></a>
          ))}
        </div>
      )}
      {siblings.length > 0 && (
        <section>
          <h2>В этом же заказе</h2>
          {siblings.map((row) => <div key={row.id}><Link className="link-btn" to={`/item/${row.id}`}>{itemName(row)}, {row.qty} шт{isMine(row) ? ', моё' : ', клиенту'}</Link></div>)}
        </section>
      )}

      <Link className="btn primary" to={`/repeat/${item.id}`}>{isMine(item) ? 'Заказать для клиента' : 'Повторить для другого клиента'}</Link>
      <Link className="btn secondary" to={`/purchase/${buy.id}`}>Изменить</Link>
      {isMine(item) && siblings.every(isMine) && <Button variant="secondary" wide onClick={() => setAsking(true)}>Удалить</Button>}
      {asking && (
        <Dialog
          title="Удалить покупку?" confirm="Удалить" busy={busy} error={error} onConfirm={() => void remove()} onClose={() => setAsking(false)}
          text={`${[item, ...siblings].map((row) => `«${itemName(row)}»`).join(', ')} и снимки заказа. Вернуть их будет нельзя.`}
        />
      )}
    </>
  )
}
