import { useState } from 'react'
import type { Meta } from '../types'

/** A plain statement of what works and what doesn't yet. Derived from meta.json
 * where possible, so it can't drift from the data. */
export function StatusBanner({ meta }: { meta: Meta }) {
  const [open, setOpen] = useState(() => localStorage.getItem('aga-status') !== 'closed')
  const loaded = meta.countries.filter((c) => c.coverage)
  const pending = meta.countries.filter((c) => !c.coverage)
  const live = meta.countries.filter((c) => c.live.status === 'live')
  const planned = meta.countries.filter((c) => c.live.status === 'planned')
  const toggle = () => {
    localStorage.setItem('aga-status', open ? 'closed' : 'open')
    setOpen(!open)
  }
  return (
    <div className="status">
      <button className="status-head" onClick={toggle} aria-expanded={open}>
        <span className="status-tag">Work in progress</span>
        <span>
          v{meta.release}-pre · {loaded.length} of {meta.countries.length} countries mapped
        </span>
        <span className="status-caret">{open ? '−' : '+'}</span>
      </button>
      {open && (
        <div className="status-body">
          <div>
            <b>Working</b>
            <ul>
              <li>OSM lines, cables, substations, plants: {loaded.map((c) => c.iso).join(' ')}</li>
              <li>Coverage report, yearly mix (Ember), cross-border links</li>
              <li>Search, filters, themes, share links, mobile</li>
            </ul>
          </div>
          <div>
            <b>Not yet</b>
            <ul>
              {pending.length > 0 && <li>{pending.map((c) => c.name).join(', ')}: map data still processing</li>}
              {live.length === 0 && planned.length > 0 && (
                <li>Live numbers ({planned.map((c) => c.iso).join(', ')}): next phase. Nothing here is live yet.</li>
              )}
              <li>HVDC flow particles, 24-hour replay</li>
            </ul>
          </div>
        </div>
      )}
    </div>
  )
}
