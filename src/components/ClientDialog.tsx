import { useState } from 'react'
import { saveClient } from '../lib/db/clients'
import type { Tables } from '../lib/db/types'
import { Dialog } from './ui/Dialog'
import { Area, Field } from './ui/Field'

type Client = Tables['clients']
type Props = { client?: Client; clients: Client[]; reload: () => Promise<unknown>; onClose: () => void; onSaved?: (id: string) => void }

/** Новый клиент или правка прежнего. */
export function ClientDialog({ client, clients, reload, onClose, onSaved }: Props) {
  const [id] = useState(() => client?.id ?? crypto.randomUUID())
  const [name, setName] = useState(client?.name ?? '')
  const [contact, setContact] = useState(client?.contact ?? '')
  const [note, setNote] = useState(client?.note ?? '')
  const [tried, setTried] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const key = name.trim().toLowerCase()
  // По имени форма покупки находит клиента, поэтому двух одинаковых быть не должно.
  const wrong = !key ? 'Введите имя' : clients.some((row) => row.id !== id && row.name.trim().toLowerCase() === key) ? 'Такой клиент уже есть. Добавьте отличие, например город' : undefined
  async function save() {
    if (wrong) return setTried(true)
    setBusy(true)
    setError(null)
    try {
      await saveClient({ id, name: name.trim(), contact: contact.trim() || null, note: note.trim() || null }, !client)
      await reload()
      onClose()
      onSaved?.(id)
    } catch {
      setError('Не получилось сохранить. Проверьте интернет и повторите.')
      setBusy(false)
    }
  }
  return (
    <Dialog title={client ? 'Изменить клиента' : 'Новый клиент'} confirm="Сохранить" busy={busy} error={error} onConfirm={() => void save()} onClose={onClose}>
      <Field label="Имя" autoComplete="off" value={name} onChange={(e) => setName(e.target.value)} error={tried ? wrong : undefined} />
      <Field label="Телефон или контакт" autoComplete="off" value={contact} onChange={(e) => setContact(e.target.value)} />
      <Area label="Заметка" value={note} onChange={(e) => setNote(e.target.value)} />
    </Dialog>
  )
}
