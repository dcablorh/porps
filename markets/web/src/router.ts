import { useEffect, useState } from 'react'

export const go = (path: string) => { location.hash = `#${path}`; scrollTo(0, 0) }
function read() {
  const h = location.hash.replace(/^#/, '')
  if (h === 'stats' || h.startsWith('stats?')) return { path: '/markets', query: new URLSearchParams() } // Stats page removed; old links land on Markets
  const [path, q] = h.split('?')
  return { path: path || '/', query: new URLSearchParams(q || '') }
}
export function useRoute() {
  const [r, setR] = useState(read)
  useEffect(() => { const f = () => setR(read()); addEventListener('hashchange', f); return () => removeEventListener('hashchange', f) }, [])
  return r
}
