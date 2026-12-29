import { FUELS, VOLTAGE_CLASSES, VOLTAGE_COLOR } from '../config'
import type { Theme } from '../map/layers'
import type { VoltageClass } from '../types'

interface Props {
  theme: Theme
  voltages: VoltageClass[]
  fuels: string[] | null
  onVoltages: (v: VoltageClass[]) => void
  onFuels: (f: string[] | null) => void
  lowKvNames: string[]
}

export function Filters({ theme, voltages, fuels, onVoltages, onFuels, lowKvNames }: Props) {
  const allFuels = FUELS.map((f) => f.id)
  const active = fuels ?? allFuels
  const toggleFuel = (id: string) => {
    const next = active.includes(id) ? active.filter((x) => x !== id) : [...active, id]
    onFuels(next.length === allFuels.length ? null : next)
  }
  const toggleV = (id: VoltageClass) =>
    onVoltages(voltages.includes(id) ? voltages.filter((x) => x !== id) : [...voltages, id])

  return (
    <div className="filters">
      <fieldset>
        <legend>Lines &amp; substations</legend>
        {VOLTAGE_CLASSES.map((v) => (
          <label key={v.id} className="chk">
            <input type="checkbox" checked={voltages.includes(v.id)} onChange={() => toggleV(v.id)} />
            <svg width="26" height="8" aria-hidden>
              <line
                x1="0"
                y1="4"
                x2="26"
                y2="4"
                stroke={VOLTAGE_COLOR[theme][v.id]}
                strokeWidth={v.id === '500+' ? 3 : v.id === '220-499' ? 2.2 : 1.5}
                strokeDasharray={v.id === 'unknown' ? '3 2' : undefined}
              />
            </svg>
            {v.label}
          </label>
        ))}
        <p className="hint">
          Dashed = cable (underground or submarine). <span className="xb-key" /> = crosses a border.
        </p>
        {lowKvNames.length > 0 && (
          <p className="hint">66–109 kV is always drawn in {lowKvNames.join(', ')}, where it's the main transmission voltage.</p>
        )}
      </fieldset>
      <fieldset>
        <legend>
          Plants by fuel
          <button className="link" onClick={() => onFuels(fuels ? null : [])}>
            {fuels ? 'all' : 'none'}
          </button>
        </legend>
        <div className="fuelgrid">
          {FUELS.map((f) => (
            <label key={f.id} className="chk">
              <input type="checkbox" checked={active.includes(f.id)} onChange={() => toggleFuel(f.id)} />
              <i className="dot" style={{ background: f.color }} />
              {f.label}
            </label>
          ))}
        </div>
        <p className="hint">
          Size ∝ √capacity. <i className="dot hollow" /> hollow = capacity not mapped.
        </p>
      </fieldset>
    </div>
  )
}
