import { FUELS } from '../config'
import { fmtMW, isNonLatin, osmUrl } from '../format'
import type { Selection } from '../types'
import { Label } from './Label'

const s = (v: unknown) => (v == null || v === '' ? null : String(v))

export function FeatureCard({ sel, countryName, onClose }: { sel: Selection; countryName: string; onClose: () => void }) {
  const p = sel.props
  const id = s(p.id)!
  const local = s(p.n)
  const en = s(p.ne)
  // Title in English when available; local script underneath.
  const title = en ?? (local && !isNonLatin(local) ? local : null) ?? local ?? 'Unnamed'
  const sub = local && local !== title ? local : null
  const fuel = FUELS.find((f) => f.id === p.f)

  return (
    <aside className="card" aria-label="Selected feature">
      <header>
        <span className="kind">
          {sel.kind === 'plant' ? (
            <i className="dot" style={{ background: fuel?.color }} />
          ) : sel.kind === 'substation' ? (
            <i className="sq" />
          ) : (
            <i className="ln" />
          )}
          {sel.kind === 'plant' ? 'Power plant' : sel.kind === 'substation' ? 'Substation' : p.cable ? 'Cable' : 'Line'} ·{' '}
          {countryName}
        </span>
        <button className="x" onClick={onClose} aria-label="Close (Esc)">
          ×
        </button>
      </header>
      <h2>{title}</h2>
      {sub && <p className="local" lang="und">{sub}</p>}
      <dl>
        {sel.kind === 'plant' && (
          <>
            <dt>Fuel</dt>
            <dd>
              {fuel?.label ?? 'Not tagged'}
              {s(p.m) ? <span className="muted"> · {s(p.m)}</span> : null}
            </dd>
            <dt>Capacity</dt>
            <dd className="num">{typeof p.mw === 'number' ? fmtMW(p.mw) : <span className="muted">capacity not mapped</span>}</dd>
            <dt>Started</dt>
            <dd className="num">{s(p.st) ?? <span className="muted">not mapped</span>}</dd>
          </>
        )}
        {sel.kind !== 'plant' && (
          <>
            <dt>Voltage</dt>
            <dd className="num">{p.kv != null ? `${s(p.kv)} kV` : <span className="muted">not tagged</span>}</dd>
          </>
        )}
        {sel.kind === 'line' && s(p.ci) && (
          <>
            <dt>Circuits</dt>
            <dd className="num">{s(p.ci)}</dd>
          </>
        )}
        <dt>Operator</dt>
        <dd>{s(p.op) ?? <span className="muted">not mapped</span>}</dd>
        {sel.kind === 'line' && p.xb ? (
          <>
            <dt>Border</dt>
            <dd>Crosses a national border</dd>
          </>
        ) : null}
      </dl>
      <p className="src">
        <Label kind="Mapped" />{' '}
        <a href={osmUrl(id)} target="_blank" rel="noopener">
          OSM {osmUrl(id).split('/').slice(-2).join(' ')}
        </a>
        {sel.kind === 'plant' && <span className="muted"> · No per-plant output is shown.</span>}
      </p>
    </aside>
  )
}
