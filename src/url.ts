import { DEFAULT_VOLTAGES, FUELS, REGION_VIEW, VOLTAGE_CLASSES } from './config'
import type { View } from './map/MapView'
import type { VoltageClass } from './types'

/** Share URL: ?cc=TH&fuel=coal,gas&v=500,220#view=zoom/lat/lng */
const V_TOKEN: Record<VoltageClass, string> = { '500+': '500', '220-499': '220', '110-219': '110', '66-109': '66', unknown: 'unknown' }
const TOKEN_V = Object.fromEntries(Object.entries(V_TOKEN).map(([k, t]) => [t, k as VoltageClass]))
export interface UrlState {
  cc: string | null
  fuels: string[] | null
  voltages: VoltageClass[]
  view: View | null
}

export function readUrl(loc: Location = window.location): UrlState {
  const q = new URLSearchParams(loc.search)
  const fuelIds = new Set(FUELS.map((f) => f.id))
  const fuels = q.get('fuel')?.split(',').filter((f) => fuelIds.has(f)) ?? null
  const v = q
    .get('v')
    ?.split(',')
    .map((t) => TOKEN_V[t])
    .filter((x): x is VoltageClass => !!x)
  const m = /#view=([\d.]+)\/(-?[\d.]+)\/(-?[\d.]+)/.exec(loc.hash)
  const view = m ? { zoom: Number(m[1]), center: [Number(m[3]), Number(m[2])] as [number, number] } : null
  return {
    cc: q.get('cc')?.toUpperCase().slice(0, 2) || null,
    fuels: fuels && fuels.length ? fuels : null,
    voltages: v && v.length ? v : DEFAULT_VOLTAGES,
    view,
  }
}

export function writeUrl(s: UrlState) {
  const q = new URLSearchParams()
  if (s.cc) q.set('cc', s.cc)
  if (s.fuels) q.set('fuel', s.fuels.join(','))
  const ordered = VOLTAGE_CLASSES.map((c) => c.id).filter((id) => s.voltages.includes(id))
  if (ordered.join(',') !== DEFAULT_VOLTAGES.join(',')) q.set('v', ordered.map((id) => V_TOKEN[id]).join(','))
  const v = s.view ?? { zoom: REGION_VIEW.zoom, center: REGION_VIEW.center }
  const hash = `#view=${v.zoom.toFixed(2)}/${v.center[1].toFixed(3)}/${v.center[0].toFixed(3)}`
  const qs = q.toString().replace(/%2C/g, ',')
  history.replaceState(null, '', `${location.pathname}${qs ? '?' + qs : ''}${hash}`)
}
