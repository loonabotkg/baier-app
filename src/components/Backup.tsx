import { useState } from 'react'
import { lastBackup, rememberBackup } from '../lib/backup'
import { loadData } from '../lib/db/data'
import { buildWorkbook } from '../lib/export'
import { formatDate, today } from '../lib/text'
import { Button } from './ui/Button'

/** Скачивает все записи одним файлом Excel. reminder: карточка на «Главной», пока копия не скачана. */
export function Backup({ reminder }: { reminder?: boolean }) {
  const [last, setLast] = useState(lastBackup)
  const [state, setState] = useState<'idle' | 'busy' | 'done' | 'failed'>('idle')

  async function download() {
    setState('busy')
    try {
      const day = today()
      // Записи берём с сервера заново: копия должна быть полной и свежей.
      const url = URL.createObjectURL(await buildWorkbook(await loadData()))
      const link = Object.assign(document.createElement('a'), { href: url, download: `Байер ${day}.xlsx` })
      document.body.append(link)
      link.click()
      link.remove()
      setTimeout(() => URL.revokeObjectURL(url), 60_000)
      rememberBackup(day)
      setLast(day)
      setState('done')
    } catch {
      setState('failed')
    }
  }
  if (reminder && state === 'done') return <p role="status" className="note">Копия скачана. Напомним через неделю.</p>
  return (
    <section className={reminder ? 'card stack' : 'stack'}>
      <p className={reminder ? undefined : 'muted'}>
        {reminder ? (last ? `Последняя копия записей: ${formatDate(last)}. Скачайте свежую.` : 'Копии записей ещё нет. Скачайте её и храните у себя.')
          : 'Все записи одним файлом: заказы, товары, посылки, клиенты и деньги. Фото в файл не входят. В нём контакты клиентов, не пересылайте его посторонним.'}
      </p>
      {!reminder && <p className="note">{last ? `Последняя копия на этом устройстве: ${formatDate(last)}` : 'На этом устройстве копию ещё не скачивали.'}</p>}
      {state === 'failed' && <p role="alert" className="alert">Не получилось скачать. Проверьте интернет и повторите.</p>}
      {state === 'done' && <p role="status">Файл скачан.</p>}
      <Button variant="secondary" wide disabled={state === 'busy'} onClick={() => void download()}>{state === 'busy' ? 'Готовим файл…' : 'Скачать Excel'}</Button>
    </section>
  )
}
