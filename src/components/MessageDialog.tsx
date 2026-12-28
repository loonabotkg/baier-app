import { useState } from 'react'
import { whatsappLink } from '../lib/messages'
import { Button } from './ui/Button'
import { Dialog } from './ui/Dialog'
import { Area } from './ui/Field'
import { Tabs } from './ui/Tabs'

type Props = { messages: { id: string; label: string; text: string }[]; contact: string | null; onClose: () => void }

/** Готовое сообщение клиенту. Приложение само ничего не отправляет: открывает WhatsApp, отправляет человек. */
export function MessageDialog({ messages, contact, onClose }: Props) {
  const [chosen, setChosen] = useState(messages[0].id)
  const [text, setText] = useState(messages[0].text)
  const [copied, setCopied] = useState<'done' | 'failed' | null>(null)
  const link = whatsappLink(contact, text)
  const change = (next: string) => { setText(next); setCopied(null) }
  async function copy() {
    try {
      await navigator.clipboard.writeText(text)
      setCopied('done')
    } catch {
      setCopied('failed')
    }
  }
  return (
    <Dialog
      title="Сообщение клиенту" onClose={onClose}
      action={link ? <a className="btn primary" href={link} target="_blank" rel="noopener noreferrer">WhatsApp</a> : <Button disabled={!text.trim()} onClick={() => void copy()}>Скопировать</Button>}
    >
      {messages.length > 1 && (
        <div className="wrap-tabs">
          <Tabs label="О чём" value={chosen} items={messages} onChange={(id) => { setChosen(id); change(messages.find((message) => message.id === id)!.text) }} />
        </div>
      )}
      <Area label="Текст, можно исправить" rows={7} value={text} onChange={(e) => change(e.target.value)} />
      <p className="note">
        {link ? 'Откроется WhatsApp с этим текстом. Отправите вы сами.'
          : contact ? 'Не получилось распознать номер в контакте клиента. Скопируйте текст и отправьте его сами.' : 'Номер клиента не записан. Скопируйте текст или добавьте номер в карточке клиента.'}
      </p>
      {link && <button type="button" className="link-btn" onClick={() => void copy()}>Скопировать текст</button>}
      {copied && <p role="status" className="note">{copied === 'done' ? 'Скопировано.' : 'Не получилось скопировать. Выделите текст и скопируйте его вручную.'}</p>}
    </Dialog>
  )
}
