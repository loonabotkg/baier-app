import { useEffect, useState } from 'react'
import { supabase } from '../supabase'

const TYPES: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' }
export const ACCEPT = Object.keys(TYPES).join(',')
const MAX_BYTES = 10 * 1024 * 1024
const bucket = () => supabase.storage.from('shots')

/** Почему файл не подходит. null: подходит. */
export function fileProblem(file: { type: string; size: number }): string | null {
  if (!TYPES[file.type]) return 'Подходят только снимки JPEG, PNG и WebP.'
  if (file.size > MAX_BYTES) return 'Снимок больше 10 МБ.'
  return null
}
/** Загружает снимок в закрытую папку и возвращает его путь. */
export async function uploadFile(file: Blob): Promise<string> {
  const path = `${crypto.randomUUID()}.${TYPES[file.type]}`
  const { error } = await bucket().upload(path, file, { contentType: file.type })
  if (error) throw error
  return path
}
export async function downloadFile(path: string): Promise<Blob> {
  const { data, error } = await bucket().download(path)
  if (error) throw error
  return data
}
/** Убирает ненужные снимки. Неудача не мешает работе: запись уже сохранена. */
export async function removeFiles(paths: string[]): Promise<void> {
  if (paths.length) await bucket().remove(paths).catch(() => undefined)
}

const HOUR = 3600
const links = new Map<string, { url: string; until: number }>()
export const forgetLinks = () => links.clear()

/** Временные ссылки на снимки из закрытой папки. */
export function useFileUrls(paths: (string | null)[]): (path: string | null) => string | undefined {
  const [, refresh] = useState(0)
  const wanted = [...new Set(paths.filter((path) => path !== null))].sort().join('\n')
  useEffect(() => {
    let active = true
    const missing = wanted.split('\n').filter((path) => path && (links.get(path)?.until ?? 0) < Date.now())
    if (missing.length) {
      void bucket().createSignedUrls(missing, HOUR).then(({ data }) => {
        for (const row of data ?? []) if (row.path && row.signedUrl) links.set(row.path, { url: row.signedUrl, until: Date.now() + (HOUR - 300) * 1000 })
        if (active) refresh((n) => n + 1)
      })
    }
    return () => { active = false }
  }, [wanted])
  return (path) => (path ? links.get(path)?.url : undefined)
}
