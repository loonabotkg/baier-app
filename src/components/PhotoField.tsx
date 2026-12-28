import { useEffect, useId, useRef, useState, type PointerEvent } from 'react'
import { ACCEPT, downloadFile, fileProblem, uploadFile, useFileUrls } from '../lib/db/files'
import { Dialog } from './ui/Dialog'
import { ProductPic } from './ui/ProductPic'
import { Tabs } from './ui/Tabs'

const OUT = 800 // сторона готового фото в точках

type Square = { x: number; y: number; size: number }

/** Квадрат на снимке: двигается пальцем, размер меняется ползунком. */
function Crop({ blob, onChange }: { blob: Blob; onChange: (cut: (() => Promise<Blob>) | null) => void }) {
  const img = useRef<HTMLImageElement>(null)
  const drag = useRef<{ x: number; y: number; from: Square } | null>(null)
  const [src, setSrc] = useState('')
  const [box, setBox] = useState<{ width: number; height: number } | null>(null)
  const [square, setSquare] = useState<Square>({ x: 0, y: 0, size: 1 })
  const [broken, setBroken] = useState(false)

  useEffect(() => {
    const url = URL.createObjectURL(blob)
    setSrc(url)
    setBox(null)
    setBroken(false)
    onChange(null)
    return () => URL.revokeObjectURL(url)
  }, [blob])

  useEffect(() => {
    if (!box) return
    onChange(async () => {
      const canvas = document.createElement('canvas')
      canvas.width = canvas.height = Math.min(OUT, Math.round(square.size))
      const paint = canvas.getContext('2d')!
      // Прозрачный фон в JPEG стал бы чёрным, берём цвет страницы.
      paint.fillStyle = getComputedStyle(document.body).getPropertyValue('--bg')
      paint.fillRect(0, 0, canvas.width, canvas.height)
      paint.drawImage(img.current!, square.x, square.y, square.size, square.size, 0, 0, canvas.width, canvas.height)
      return new Promise((resolve, reject) => canvas.toBlob((out) => (out ? resolve(out) : reject(new Error('Фото не создано'))), 'image/jpeg', 0.85))
    })
  }, [box, square])

  const side = box ? Math.min(box.width, box.height) : 1
  const place = (next: Square) => {
    if (!box) return
    const clamp = (value: number, max: number) => Math.min(Math.max(0, value), max)
    setSquare({ size: next.size, x: clamp(next.x, box.width - next.size), y: clamp(next.y, box.height - next.size) })
  }
  const move = (event: PointerEvent) => {
    if (!drag.current || !box || !img.current) return
    const scale = box.width / img.current.clientWidth
    const { x, y, from } = drag.current
    place({ ...from, x: from.x + (event.clientX - x) * scale, y: from.y + (event.clientY - y) * scale })
  }
  const percent = (value: number, whole: number) => `${(value / whole) * 100}%`

  if (broken) return <p role="alert" className="alert">Снимок не открывается. Выберите другой.</p>
  return (
    <>
      <div className="crop">
        {src && (
          <img
            ref={img} src={src} alt="Снимок" draggable={false} onError={() => setBroken(true)}
            onLoad={({ currentTarget: { naturalWidth: width, naturalHeight: height } }) => {
              const size = Math.min(width, height)
              setBox({ width, height })
              setSquare({ size, x: (width - size) / 2, y: (height - size) / 2 })
            }}
          />
        )}
        {box && (
          <div
            className="crop-square" role="img" aria-label="Выбранная часть"
            style={{ left: percent(square.x, box.width), top: percent(square.y, box.height), width: percent(square.size, box.width), height: percent(square.size, box.height) }}
            onPointerDown={(event) => {
              event.currentTarget.setPointerCapture(event.pointerId)
              drag.current = { x: event.clientX, y: event.clientY, from: square }
            }}
            onPointerMove={move} onPointerUp={() => { drag.current = null }} onPointerCancel={() => { drag.current = null }}
          />
        )}
      </div>
      <label className="range">
        <span className="note">Размер</span>
        <input
          type="range" min={10} max={100} value={Math.round((square.size / side) * 100)}
          onChange={(event) => {
            const size = (side * Number(event.target.value)) / 100
            place({ size, x: square.x + (square.size - size) / 2, y: square.y + (square.size - size) / 2 })
          }}
        />
      </label>
    </>
  )
}

/** Кнопка выбора файла. */
export function FileButton({ label, multiple, disabled, onFiles }: { label: string; multiple?: boolean; disabled?: boolean; onFiles: (files: File[]) => void }) {
  const id = useId()
  return (
    <>
      <input
        id={id} className="visually-hidden file" type="file" accept={ACCEPT} multiple={multiple} disabled={disabled}
        onChange={(event) => {
          onFiles([...(event.target.files ?? [])])
          event.target.value = ''
        }}
      />
      <label htmlFor={id} className="btn secondary">{label}</label>
    </>
  )
}

type Props = { name: string; path: string | null; shots?: string[]; onChange: (path: string | null) => void }

/** Фото товара: вырезается из прикреплённого снимка или из другого фото. */
export function PhotoField({ name, path, shots = [], onChange }: Props) {
  const urlOf = useFileUrls([path])
  const [open, setOpen] = useState(false)
  const [blob, setBlob] = useState<Blob | null>(null)
  const [shot, setShot] = useState('')
  const [cut, setCut] = useState<(() => Promise<Blob>) | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function openShot(next: string) {
    setShot(next)
    setOpen(true)
    setError(null)
    setBlob(null)
    try {
      setBlob(await downloadFile(next))
    } catch {
      setError('Снимок не загрузился. Проверьте интернет.')
    }
  }
  function openFile([file]: File[]) {
    if (!file) return
    const problem = fileProblem(file)
    setError(problem)
    if (problem) return
    setShot('')
    setBlob(file)
    setOpen(true)
  }
  async function save() {
    if (!cut) return
    setBusy(true)
    setError(null)
    try {
      onChange(await uploadFile(await cut()))
      setOpen(false)
    } catch {
      setError('Фото не сохранилось. Проверьте интернет и повторите.')
    }
    setBusy(false)
  }

  return (
    <div className="photo-field">
      <ProductPic src={urlOf(path)} name={name || '?'} size={68} />
      <div className="photo-buttons">
        {shots.length > 0 && <button type="button" className="btn secondary" onClick={() => void openShot(shots[0])}>Вырезать из снимка</button>}
        <FileButton label={path ? 'Другое фото' : 'Фото товара'} onFiles={openFile} />
      </div>
      {error && !open && <p role="alert" className="field-error">{error}</p>}
      {open && (
        <Dialog title="Фото товара" confirm="Готово" busy={busy || !cut} error={error} onConfirm={() => void save()} onClose={() => setOpen(false)}>
          {shot && shots.length > 1 && (
            <Tabs label="Снимок" value={shot} onChange={(next) => void openShot(next)} items={shots.map((id, i) => ({ id, label: `Снимок ${i + 1}` }))} />
          )}
          <p className="muted">Сдвиньте квадрат на товар.</p>
          {blob ? <Crop blob={blob} onChange={(next) => setCut(() => next)} /> : !error && <div className="skeleton" />}
        </Dialog>
      )}
    </div>
  )
}
