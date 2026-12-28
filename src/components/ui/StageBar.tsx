import type { Stage } from '../../lib/crm'

const REACHED: Record<Stage, number> = { cancelled: 0, planned: 0, advance: 1, bought: 2, transit: 3, ready: 3, given: 4 }

/** Пять полосок. «Оплачен» не этап, а признак: долг равен нулю. */
export function StageBar({ stage, paid }: { stage: Stage; paid: boolean }) {
  const reached = REACHED[stage]
  const labels = ['Аванс', 'Выкуплен', stage === 'ready' ? 'Готов' : 'В пути', 'Выдан', 'Оплачен']
  return (
    <div>
      <ol className="stages" aria-label="Этапы заказа">
        {labels.map((label, i) => {
          const done = i === 4 ? paid && reached > 0 : i < reached
          return <li key={label} className={done ? 'done' : ''} aria-current={i === reached - 1 ? 'step' : undefined}>{label}</li>
        })}
      </ol>
      {reached === 0 && <p className="note">{stage === 'planned' ? 'Планируется' : 'Отменён'}</p>}
    </div>
  )
}
