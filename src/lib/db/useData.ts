import { useCallback, useEffect, useState } from 'react'
import { loadData, type Data } from './data'

// Последние данные остаются в памяти, чтобы экраны открывались сразу, а не с пустого места.
let last: Data | null = null
export const forgetData = () => { last = null }

/** failed: свежие данные получить не удалось. */
export function useData(): { data: Data | null; failed: boolean; reload: () => Promise<Data | null> } {
  const [data, setData] = useState(last)
  const [failed, setFailed] = useState(false)
  const reload = useCallback(async () => {
    setFailed(false)
    try {
      last = await loadData()
      setData(last)
      return last
    } catch {
      setFailed(true)
      return null
    }
  }, [])
  useEffect(() => { void reload() }, [reload])
  return { data, failed, reload }
}
