import { fmt0, fmtMW, fmtPct } from '../format'
import type { Meta } from '../types'

/** The ASEAN tab: the coverage table, so OSM's uneven completeness is visible up front. */
export function RegionView({ meta, onPick }: { meta: Meta; onPick: (iso: string) => void }) {
  const cs = meta.countries
  const sum = (f: (c: (typeof cs)[number]) => number) => cs.reduce((s, c) => s + f(c), 0)
  return (
    <div className="region">
      <p className="lede">
        Transmission lines, cables, substations and power plants mapped in OpenStreetMap across the 11 ASEAN countries.
        Every figure is labelled with where it came from. How complete OSM is varies a lot from country to country:
      </p>
      <div className="tablewrap">
        <table className="covtable">
          <thead>
            <tr>
              <th />
              <th className="num" title="Plants mapped">Plants</th>
              <th className="num" title="Share of plants with capacity tagged">w/ MW</th>
              <th className="num" title="Sum of tagged plant capacity">Mapped</th>
              <th className="num" title="Total line length">Lines km</th>
              <th className="num" title="Share of line length with voltage tagged">w/ kV</th>
            </tr>
          </thead>
          <tbody>
            {cs.map((c) => (
              <tr key={c.iso} onClick={() => onPick(c.iso)} tabIndex={0} onKeyDown={(e) => e.key === 'Enter' && onPick(c.iso)}>
                <td>
                  {c.name}
                  {!c.coverage && <span className="tag-pending">processing</span>}
                </td>
                <td className="num">{c.coverage ? fmt0(c.coverage.plants) : '—'}</td>
                <td className="num">{fmtPct(c.coverage?.plants_capacity_pct)}</td>
                <td className="num">{c.coverage ? fmtMW(c.coverage.mapped_mw) : '—'}</td>
                <td className="num">{c.coverage ? fmt0(c.coverage.line_km_total) : '—'}</td>
                <td className="num">{fmtPct(c.coverage?.lines_voltage_pct)}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <td>ASEAN</td>
              <td className="num">{fmt0(sum((c) => c.coverage?.plants ?? 0))}</td>
              <td />
              <td className="num">{fmtMW(sum((c) => c.coverage?.mapped_mw ?? 0))}</td>
              <td className="num">{fmt0(sum((c) => c.coverage?.line_km_total ?? 0))}</td>
              <td />
            </tr>
          </tfoot>
        </table>
      </div>
      <p className="src">
        Mapped · OpenStreetMap extracts from{' '}
        {[...new Set(Object.values(meta.osm_extracts).filter(Boolean).map((t) => t!.slice(0, 10)))].join(', ') || 'unknown date'}.
        "Mapped" capacity adds up only the plants that have a capacity tag.
      </p>
    </div>
  )
}
