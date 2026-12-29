import { forwardRef, useEffect, useMemo, useState } from 'react'
import { DATA_URL, FUELS } from '../config'
import type { SearchRow } from '../types'

let cache: Promise<SearchRow[]> | null = null
const load = () => (cache ??= fetch(DATA_URL + 'search.json').then((r) => r.json()))

const norm = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()

interface Props {
  names: Record<string, string>
  onPick: (row: SearchRow) => void
}

export const Search = forwardRef<HTMLInputElement, Props>(function Search({ names, onPick }, ref) {
  const [q, setQ] = useState('')
  const [rows, setRows] = useState<SearchRow[] | null>(null)
  const [active, setActive] = useState(0)

  useEffect(() => {
    if (q && !rows) load().then(setRows, () => setRows([]))
  }, [q, rows])

  const hits = useMemo(() => {
    if (!rows || q.trim().length < 2) return []
    const nq = norm(q.trim())
    const out: SearchRow[] = []
    for (const r of rows) {
      if ((r[1] && norm(r[1]).includes(nq)) || (r[0] && norm(r[0]).includes(nq))) {
        out.push(r)
        if (out.length >= 30) break
      }
    }
    return out
  }, [rows, q])

  const pick = (r: SearchRow) => {
    onPick(r)
    setQ('')
  }

  return (
    <div className="search">
      <input
        ref={ref}
        type="search"
        placeholder="Search plants & substations  ( / )"
        value={q}
        onChange={(e) => {
          setQ(e.target.value)
          setActive(0)
        }}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown') setActive((a) => Math.min(a + 1, hits.length - 1))
          else if (e.key === 'ArrowUp') setActive((a) => Math.max(a - 1, 0))
          else if (e.key === 'Enter' && hits[active]) pick(hits[active]!)
          else if (e.key === 'Escape') {
            setQ('')
            ;(e.target as HTMLInputElement).blur()
          }
        }}
        aria-label="Search plants and substations"
      />
      {q.trim().length >= 2 && (
        <ul className="hits" role="listbox">
          {!rows && <li className="muted">Loading index…</li>}
          {rows && hits.length === 0 && <li className="muted">No mapped plant or substation by that name.</li>}
          {hits.map((r, i) => {
            const fuel = r[2] === 'p' ? FUELS.find((f) => f.id === r[7]) : null
            return (
              <li
                key={r[6]}
                role="option"
                aria-selected={i === active}
                className={i === active ? 'on' : ''}
                onMouseDown={(e) => {
                  e.preventDefault()
                  pick(r)
                }}
              >
                {r[2] === 'p' ? <i className="dot" style={{ background: fuel?.color }} /> : <i className="sq" />}
                <span className="t">{r[1] ?? r[0]}</span>
                {r[1] && r[0] && r[0] !== r[1] && <span className="l">{r[0]}</span>}
                <span className="m">
                  {r[2] === 's' && r[7] ? `${r[7]} kV · ` : ''}
                  {names[r[3]] ?? r[3]}
                </span>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
})
