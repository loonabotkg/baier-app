import { useState } from 'react'
import { Button, IconButton } from '../components/ui/Button'
import { Dialog } from '../components/ui/Dialog'
import { Empty } from '../components/ui/Empty'
import { Field } from '../components/ui/Field'
import { Icon } from '../components/ui/Icon'
import { MoneyCard, ProfitCard } from '../components/ui/MoneyCard'
import { ProductPic } from '../components/ui/ProductPic'
import { OrderRow, Row } from '../components/ui/Row'
import { StageBar } from '../components/ui/StageBar'
import { Tabs } from '../components/ui/Tabs'
import { formatAmount, formatSom, formatYuan } from '../lib/money'
import backpack from './gallery-pics/backpack.svg'
import bunny from './gallery-pics/bunny.svg'
import mug from './gallery-pics/mug.svg'
import plaid from './gallery-pics/plaid.svg'

// Витрина: все данные придуманы.
const orders = [
  { client: 'Айгуль', item: 'Ночник-кролик, 12\u00a0шт', stage: 'В пути, 9-й день', filter: 'transit', totalTyiyn: 360000, debtTyiyn: 160000, photo: bunny },
  { client: 'Нурбек', item: 'Рюкзак городской, 2\u00a0шт', stage: 'Готов к выдаче', filter: 'ready', totalTyiyn: 480000, debtTyiyn: 0, photo: backpack },
  { client: 'Мээрим', item: 'Кружка керамика, 6\u00a0шт', stage: 'Выкуплен', filter: 'bought', totalTyiyn: 420000, debtTyiyn: 220000, photo: mug },
  { client: 'Бегимай', item: 'Плед 150 × 200, 2\u00a0шт', stage: 'В пути, 3-й день', filter: 'transit', totalTyiyn: 190000, debtTyiyn: 90000, photo: plaid },
]
type Filter = 'all' | 'bought' | 'transit' | 'ready'

function HomeSample() {
  const [filter, setFilter] = useState<Filter>('all')
  return (
    <>
      <header className="top">
        <button type="button" className="month"><h1>Декабрь</h1><Icon name="down" size={20} /></button>
        <IconButton icon="search" label="Поиск" />
      </header>
      <div style={{ marginTop: 18 }}>
        <ProfitCard revenue={8400000} goodsAndCargo={6200000} expenses={350000} profit={1850000} approx={false} refined={false} />
      </div>
      <div className="top" style={{ marginTop: 14 }}>
        <h2>Активные заказы</h2>
        <b style={{ color: 'var(--accent-text)' }}>6</b>
      </div>
      <div style={{ height: 3 }} />
      <Tabs<Filter>
        label="Этап" value={filter} onChange={setFilter}
        items={[
          { id: 'all', label: 'Все' }, { id: 'bought', label: 'Выкуплен', count: 2 },
          { id: 'transit', label: 'В пути', count: 3 }, { id: 'ready', label: 'Готов', count: 1 },
        ]}
      />
      <div style={{ marginTop: 27 }}>
        {orders.filter((o) => filter === 'all' || o.filter === filter).map(({ filter: _, ...order }) => (
          <OrderRow key={order.client} {...order} />
        ))}
      </div>
    </>
  )
}

export function Gallery() {
  const [owner, setOwner] = useState<'client' | 'mine'>('client')
  const [asking, setAsking] = useState(false)
  return (
    <main className="page">
      <HomeSample />

      <div className="stack" style={{ marginTop: 48, gap: 24 }}>
        <div>
          <h1>Элементы</h1>
          <p className="muted">Из них собираются остальные экраны. Данные придуманы.</p>
        </div>

        <div className="top" style={{ justifyContent: 'flex-start' }}>
          <IconButton icon="back" label="Назад" />
          <h2 style={{ fontSize: 'var(--text-h1-inner)' }}>Заказ Айгуль</h2>
        </div>
        <StageBar stage="transit" paid={false} />
        <MoneyCard label="Прибыль" tyiyn={120000} aside={<>100 сом<br />со штуки</>} />
        <dl className="rows">
          <Row label="Клиент платит, 12 × 300">{formatAmount(360000)}</Row>
          <Row label="Товар и доставка по Китаю">{formatAmount(-195000)}</Row>
          <Row label="Карго">{formatAmount(-45000)}</Row>
          <Row label="Предоплата, 18 декабря">{formatAmount(200000)}</Row>
          <Row label="Осталось доплатить" marked>{formatSom(160000)}</Row>
        </dl>
        <div className="btn-pair">
          <Button variant="secondary">Написать</Button>
          <Button>Внести оплату</Button>
        </div>

        <h2>Другие этапы</h2>
        <StageBar stage="ready" paid />
        <StageBar stage="planned" paid={false} />

        <h2>Клиент</h2>
        <div className="top" style={{ justifyContent: 'flex-start' }}>
          <ProductPic name="Айгуль" size={68} />
          <div><h3>Айгуль</h3><p className="note">+996 555 010 203</p></div>
        </div>
        <div className="btn-pair">
          <MoneyCard label="Должна" tyiyn={160000} small />
          <MoneyCard label="Заработано" tyiyn={390000} small soft />
        </div>

        <h2>Ввод данных</h2>
        <Tabs label="Для кого" segment value={owner} onChange={setOwner} items={[{ id: 'client', label: 'Для клиента' }, { id: 'mine', label: 'Моё' }]} />
        <Field label="Клиент" defaultValue="Айгуль" />
        <div className="btn-pair">
          <Field label="Цена за штуку, сом" defaultValue="300" inputMode="decimal" />
          <Field label="Предоплата, сом" placeholder="Необязательно" inputMode="decimal" />
        </div>
        <p className="alert">Введите курс: без него нельзя посчитать себестоимость.</p>

        <h2>Моё</h2>
        <div className="card">
          <div className="head">
            <ProductPic src={bunny} name="Ночник-кролик" size={68} />
            <div><b>Ночник-кролик</b><p className="note">Пиндодо, {formatYuan(1250)}<br />Качество хорошее</p></div>
          </div>
          <div className="foot"><span>Вышло <b>{formatSom(20000)}</b> за шт</span><span>Ехал 18 дней</span></div>
          <Button wide>Заказать для клиента</Button>
        </div>
        <div className="card">
          <div>
            <h3>Органайзер для кухни</h3>
            <p className="note clamp">Белый или бежевый, чтобы помещался в ящик шириной 40 см. Лучше с перегородками.</p>
          </div>
          <div className="foot"><span>Нужно к 20 января</span><span>Бюджет <b>{formatSom(80000)}</b></span></div>
          <Button wide>Купил</Button>
        </div>

        <h2>Убыток и пустой список</h2>
        <ProfitCard revenue={300000} goodsAndCargo={280000} expenses={60000} profit={-40000} approx refined={false} />
        <Empty text="Заказов пока нет"><Button>Добавить заказ</Button></Empty>
        <Button variant="secondary" wide onClick={() => setAsking(true)}>Отменить заказ</Button>
      </div>

      {asking && (
        <Dialog
          title="Отменить заказ?" text="Заказ Айгуль: Ночник-кролик, 12 шт." confirm="Отменить"
          onConfirm={() => setAsking(false)} onClose={() => setAsking(false)}
        />
      )}
    </main>
  )
}
