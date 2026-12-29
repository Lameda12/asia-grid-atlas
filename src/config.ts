import type { VoltageClass } from './types'

/** Basemap styles. OpenFreeMap: OSM-based, no key. Swap here. */
export const BASEMAP = {
  light: 'https://tiles.openfreemap.org/styles/positron',
  dark: 'https://tiles.openfreemap.org/styles/dark',
} as const

export const DATA_URL = `${import.meta.env.BASE_URL}data/`

export const VOLTAGE_CLASSES: { id: VoltageClass; label: string }[] = [
  { id: '500+', label: '≥ 500 kV' },
  { id: '220-499', label: '220–499 kV' },
  { id: '110-219', label: '110–219 kV' },
  { id: '66-109', label: '66–109 kV' },
  { id: 'unknown', label: 'voltage not tagged' },
]

/** Off by default: untagged lines (prompt rule) and sub-110 kV lines. */
export const DEFAULT_VOLTAGES: VoltageClass[] = ['500+', '220-499', '110-219']

export const VOLTAGE_COLOR: Record<'light' | 'dark', Record<VoltageClass, string>> = {
  light: { '500+': '#a3201a', '220-499': '#1f3a93', '110-219': '#2b6a4a', '66-109': '#6d5a8c', unknown: '#8b8b8b' },
  dark: { '500+': '#ff6b5e', '220-499': '#6f95ff', '110-219': '#5fcf98', '66-109': '#b9a3e0', unknown: '#8b8b8b' },
}

export const FUELS: { id: string; label: string; color: string }[] = [
  { id: 'coal', label: 'Coal', color: '#3d3a35' },
  { id: 'gas', label: 'Gas', color: '#c8641e' },
  { id: 'oil', label: 'Oil / diesel', color: '#8a5a33' },
  { id: 'hydro', label: 'Hydro', color: '#1d72b8' },
  { id: 'geothermal', label: 'Geothermal', color: '#b5523b' },
  { id: 'solar', label: 'Solar', color: '#e8bd00' },
  { id: 'wind', label: 'Wind', color: '#2f9c92' },
  { id: 'biomass', label: 'Biomass', color: '#6b8e23' },
  { id: 'waste', label: 'Waste', color: '#8d8d6b' },
  { id: 'nuclear', label: 'Nuclear', color: '#8e44ad' },
  { id: 'storage', label: 'Storage', color: '#5a5a8a' },
  { id: 'other', label: 'Other', color: '#9a9a9a' },
  { id: 'unknown', label: 'Source not tagged', color: '#9a9a9a' },
]

/** Ember categories (kept as Ember names them). */
export const ANNUAL_FUELS: { id: string; label: string; color: string }[] = [
  { id: 'coal', label: 'Coal', color: '#3d3a35' },
  { id: 'gas', label: 'Gas', color: '#c8641e' },
  { id: 'other_fossil', label: 'Other fossil', color: '#8a5a33' },
  { id: 'hydro', label: 'Hydro', color: '#1d72b8' },
  { id: 'other_renewables', label: 'Other renewables', color: '#b5523b' },
  { id: 'solar', label: 'Solar', color: '#e8bd00' },
  { id: 'wind', label: 'Wind', color: '#2f9c92' },
  { id: 'biomass', label: 'Bioenergy', color: '#6b8e23' },
  { id: 'nuclear', label: 'Nuclear', color: '#8e44ad' },
]

export const REGION_VIEW = { center: [112, 6] as [number, number], zoom: 3.6 }
