import { useEffect, useState } from 'react'

export const go = (path: string) => { location.hash = `#${path}`; scrollTo(0, 0) }
function read() {
  const h = location.hash.replace(/^#/, '')
  // The Stats page was removed; old #/stats links land on Markets and the address bar is updated to match.
  if (h.replace(/^\//, '') === 'stats' || h.replace(/^\//, '').startsWith('stats?')) { history.replaceState(null, '', '#/markets'); return { path: '/markets', query: new URLSearchParams() } }
  const [path, q] = h.split('?')
  return { path: path || '/', query: new URLSearchParams(q || '') }
}
export function useRoute() {
  const [r, setR] = useState(read)
  useEffect(() => { const f = () => setR(read()); addEventListener('hashchange', f); return () => removeEventListener('hashchange', f) }, [])
  return r
}
