import { ANNUAL_FUELS, VOLTAGE_CLASSES } from '../config'
import { fmt0, fmt1, fmtMW, fmtPct } from '../format'
import type { Annual, Country, Coverage, Interconnector } from '../types'
import { Label } from './Label'

export function CountryView({ c, links, names }: { c: Country; links: Interconnector[]; names: Record<string, string> }) {
  const mine = links.filter((l) => l.countries.includes(c.iso))
  return (
    <div className="country">
      <div className="facts">
        <div>
          <span className="k">Nominal frequency</span>
          <span className="v num">{c.hz} Hz</span>
        </div>
        <div>
          <span className="k">Time zone</span>
          <span className="v num" style={{ textAlign: 'left' }}>{utcOffset(c.tz)}</span>
        </div>
      </div>

      <section>
        <h3>Live</h3>
        <LiveBlock c={c} />
      </section>

      <section>
        <h3>Generation mix</h3>
        {c.annual ? <AnnualMix a={c.annual} /> : <p className="muted"><Label kind="No data" /> Ember publishes no yearly data for {c.name}.</p>}
      </section>

      <section>
        <h3>What OpenStreetMap has</h3>
        {c.coverage ? (
          <CoverageBlock cov={c.coverage} />
        ) : (
          <p className="pending">
            In progress: {c.name}'s OpenStreetMap extract is still being processed. Its lines and plants will appear in the next
            data update.
          </p>
        )}
      </section>

      {mine.length > 0 && (
        <section>
          <h3>Interconnections</h3>
          <ul className="links">
            {mine.map((l) => (
              <li key={l.id}>
                <span className="name">{l.name ?? `Unnamed (${l.osm.length} OSM way${l.osm.length === 1 ? '' : 's'})`}</span>
                <span className="meta num">
                  {(l.regions ?? l.countries.map((x) => (x === 'other' ? 'outside ASEAN' : (names[x] ?? x)))).join(' – ')}
                  {l.kv ? ` · ${l.kv} kV` : ''}
                  {l.kind === 'hvdc' ? ' · HVDC' : ''}
                </span>
                <span className="meta">
                  {l.mw != null && l.mw_source ? (
                    <>
                      Rated <span className="num">{fmt0(l.mw)} MW</span>{' '}
                      <a href={l.mw_source} target="_blank" rel="noopener">source</a>
                    </>
                  ) : (
                    'Rating: not sourced'
                  )}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  )
}

function utcOffset(tz: string): string {
  try {
    const part = new Intl.DateTimeFormat('en', { timeZone: tz, timeZoneName: 'shortOffset' })
      .formatToParts(new Date())
      .find((p) => p.type === 'timeZoneName')?.value
    return `${(part ?? '').replace('GMT', 'UTC')} · ${tz.split('/')[1]?.replace('_', ' ')}`
  } catch {
    return tz
  }
}

function LiveBlock({ c }: { c: Country }) {
  const l = c.live
  if (l.status === 'unavailable')
    return (
      <p className="live live-unavailable">
        <Label kind="No data" /> {l.reason}{' '}
        {l.source_url && (
          <a href={l.source_url} target="_blank" rel="noopener">
            {l.source}
          </a>
        )}
      </p>
    )
  if (l.status === 'planned')
    return (
      <p className="live">
        {l.label && <Label kind={l.label} />} {l.source} publishes {l.metrics?.join(' and ')}. The adapter isn't connected
        yet; it arrives in the next phase. Until then, nothing here is shown as live.
      </p>
    )
  return (
    <p className="live muted">
      <Label kind="No data" /> No public real-time feed was found for {c.name}.
    </p>
  )
}

function AnnualMix({ a }: { a: Annual }) {
  const total = Object.values(a.mix).reduce((s, v) => s + v, 0)
  const rows = ANNUAL_FUELS.filter((f) => (a.mix[f.id] ?? 0) > 0)
  return (
    <div>
      <div className="mixbar" role="img" aria-label="Generation mix">
        {rows.map((f) => (
          <span key={f.id} style={{ width: `${(100 * a.mix[f.id]!) / total}%`, background: f.color }} title={f.label} />
        ))}
      </div>
      <table className="mix">
        <tbody>
          {rows.map((f) => (
            <tr key={f.id}>
              <td>
                <i style={{ background: f.color }} />
                {f.label}
              </td>
              <td className="num">{fmt1(a.mix[f.id]!)} TWh</td>
              <td className="num">{fmtPct((100 * a.mix[f.id]!) / total)}</td>
            </tr>
          ))}
          <tr className="total">
            <td>Generation</td>
            <td className="num">{fmt1(total)} TWh</td>
            <td />
          </tr>
          {a.net_imports_twh != null && a.net_imports_twh !== 0 && (
            <tr>
              <td>{a.net_imports_twh > 0 ? 'Net imports' : 'Net exports'}</td>
              <td className="num">{fmt1(Math.abs(a.net_imports_twh))} TWh</td>
              <td />
            </tr>
          )}
        </tbody>
      </table>
      <p className="src">
        <Label kind="Annual">{a.year}</Label>{' '}
        <a href={a.source_url} target="_blank" rel="noopener">
          Ember
        </a>
        , CC BY 4.0
      </p>
    </div>
  )
}

export function CoverageBlock({ cov }: { cov: Coverage }) {
  return (
    <div>
      <table className="cov">
        <tbody>
          <tr>
            <td>Plants</td>
            <td className="num">{fmt0(cov.plants)}</td>
          </tr>
          <tr>
            <td>…with capacity tagged</td>
            <td className="num">{fmtPct(cov.plants_capacity_pct)}</td>
          </tr>
          <tr>
            <td>Mapped capacity</td>
            <td className="num">{fmtMW(cov.mapped_mw)}</td>
          </tr>
          <tr>
            <td>Substations</td>
            <td className="num">{fmt0(cov.substations)}</td>
          </tr>
          <tr>
            <td>Line length</td>
            <td className="num">{fmt0(cov.line_km_total)} km</td>
          </tr>
          <tr>
            <td>…with voltage tagged</td>
            <td className="num">{fmtPct(cov.lines_voltage_pct)}</td>
          </tr>
          <tr>
            <td>Cables (incl. submarine)</td>
            <td className="num">{fmt0(cov.cable_km)} km</td>
          </tr>
        </tbody>
      </table>
      <table className="cov bykv">
        <tbody>
          {VOLTAGE_CLASSES.map((v) =>
            cov.line_km_by_class[v.id] ? (
              <tr key={v.id}>
                <td>{v.label}</td>
                <td className="num">{fmt0(cov.line_km_by_class[v.id]!)} km</td>
              </tr>
            ) : null,
          )}
          {cov.line_km_by_class['<66'] ? (
            <tr>
              <td>&lt; 66 kV (not drawn)</td>
              <td className="num">{fmt0(cov.line_km_by_class['<66'])} km</td>
            </tr>
          ) : null}
        </tbody>
      </table>
      <p className="src">
        <Label kind="Mapped" /> Counts of what volunteers have mapped, not of what exists.
      </p>
    </div>
  )
}
