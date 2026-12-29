export type DataLabel = 'Measured' | 'Scheduled' | 'Annual' | 'Mapped' | 'No data'

export type VoltageClass = '500+' | '220-499' | '110-219' | '66-109' | 'unknown'

export interface Coverage {
  plants: number
  plants_capacity_pct: number | null
  mapped_mw: number
  substations: number
  lines: number
  line_km_by_class: Partial<Record<VoltageClass | '<66', number>>
  line_km_total: number
  lines_voltage_pct: number | null
  cable_km: number
}

export interface Annual {
  year: number
  total_twh: number
  demand_twh: number | null
  net_imports_twh: number | null
  mix: Record<string, number>
  label: 'Annual'
  source: string
  source_url: string
}

export interface LiveSource {
  status: 'planned' | 'live' | 'unavailable' | 'none'
  label?: DataLabel
  source?: string
  source_url?: string
  metrics?: string[]
  reason?: string
}

export interface Country {
  iso: string
  name: string
  tz: string
  hz: number
  min_kv: number
  bbox: [number, number, number, number] | null
  coverage: Coverage | null
  annual: Annual | null
  live: LiveSource
}

export interface Interconnector {
  id: string
  name: string | null
  countries: string[]
  kind: 'ac' | 'hvdc'
  kv: number | null
  mw: number | null
  mw_source: string | null
  osm: string[]
  regions?: string[]
  iemop?: string
  note?: string
}

export interface Meta {
  built_at: string
  release: string
  osm_extracts: Record<string, string | null>
  export_floor_kv: number
  countries: Country[]
  interconnectors: Interconnector[]
}

/** Search index row: [name, name_en, kind, cc, lon, lat, id, fuel|kv] */
export type SearchRow = [string | null, string | null, 'p' | 's', string, number, number, string, string | number | null]

export interface Selection {
  kind: 'plant' | 'substation' | 'line'
  props: Record<string, unknown>
  lngLat: [number, number]
}
