import type { ExpressionSpecification, LayerSpecification, Map as MLMap } from 'maplibre-gl'
import { FUELS, VOLTAGE_COLOR } from '../config'
import type { VoltageClass } from '../types'

export type Theme = 'light' | 'dark'
export const SOURCE = 'grid'

const vcColor = (theme: Theme): ExpressionSpecification => {
  const c = VOLTAGE_COLOR[theme]
  return ['match', ['get', 'vc'], '500+', c['500+'], '220-499', c['220-499'], '110-219', c['110-219'], '66-109', c['66-109'], c.unknown]
}

const fuelColor: ExpressionSpecification = [
  'match',
  ['get', 'f'],
  ...FUELS.flatMap((f) => [f.id, f.color]),
  '#9a9a9a',
] as unknown as ExpressionSpecification

/** Line weight: voltage class × zoom. Precise, thin, no glow. */
const lineWidth: ExpressionSpecification = [
  'interpolate', ['exponential', 1.6], ['zoom'],
  3, ['match', ['get', 'vc'], '500+', 1.4, '220-499', 0.9, '110-219', 0.5, 0.35],
  8, ['match', ['get', 'vc'], '500+', 2.6, '220-499', 1.8, '110-219', 1.1, 0.7],
  13, ['match', ['get', 'vc'], '500+', 5, '220-499', 3.6, '110-219', 2.2, 1.4],
]

/** Plant radius ∝ sqrt(MW). Unknown capacity gets a fixed small hollow ring. */
const plantRadius: ExpressionSpecification = [
  'interpolate', ['linear'], ['zoom'],
  3, ['case', ['has', 'mw'], ['interpolate', ['linear'], ['sqrt', ['get', 'mw']], 0, 1.2, 10, 2.5, 50, 9], 1.6],
  9, ['case', ['has', 'mw'], ['interpolate', ['linear'], ['sqrt', ['get', 'mw']], 0, 2.5, 10, 6, 50, 22], 3.5],
  14, ['case', ['has', 'mw'], ['interpolate', ['linear'], ['sqrt', ['get', 'mw']], 0, 4, 10, 10, 50, 36], 6],
]

const mono = ['Noto Sans Regular']

export function gridLayers(theme: Theme): LayerSpecification[] {
  const ink = theme === 'light' ? '#1d1c19' : '#e9e6dc'
  const paper = theme === 'light' ? '#fbfaf6' : '#16181b'
  return [
    {
      id: 'xb-halo',
      type: 'line',
      source: SOURCE,
      'source-layer': 'lines',
      filter: ['==', ['get', 'xb'], 1],
      layout: { 'line-cap': 'round' },
      paint: {
        'line-color': theme === 'light' ? '#e0a100' : '#c99a2e',
        'line-opacity': 0.35,
        'line-width': ['interpolate', ['linear'], ['zoom'], 3, 4, 10, 10],
      },
    },
    {
      id: 'lines',
      type: 'line',
      source: SOURCE,
      'source-layer': 'lines',
      filter: ['!', ['has', 'cable']],
      layout: { 'line-cap': 'butt', 'line-join': 'round' },
      paint: { 'line-color': vcColor(theme), 'line-width': lineWidth },
    },
    {
      id: 'cables',
      type: 'line',
      source: SOURCE,
      'source-layer': 'lines',
      filter: ['has', 'cable'],
      layout: { 'line-join': 'round' },
      paint: { 'line-color': vcColor(theme), 'line-width': lineWidth, 'line-dasharray': [3, 1.5] },
    },
    {
      id: 'line-labels',
      type: 'symbol',
      source: SOURCE,
      'source-layer': 'lines',
      minzoom: 9,
      filter: ['has', 'kv'],
      layout: {
        'symbol-placement': 'line',
        'symbol-spacing': 420,
        'text-field': ['concat', ['to-string', ['get', 'kv']], ' kV'],
        'text-font': mono,
        'text-size': 10,
        'text-offset': [0, -0.8],
      },
      paint: { 'text-color': vcColor(theme), 'text-halo-color': paper, 'text-halo-width': 1.4 },
    },
    {
      id: 'substations',
      type: 'symbol',
      source: SOURCE,
      'source-layer': 'substations',
      layout: {
        'icon-image': ['case', ['>=', ['coalesce', ['get', 'kv'], 0], 220], 'sub-major', 'sub'],
        'icon-size': ['interpolate', ['linear'], ['zoom'], 5, 0.45, 10, 0.8, 14, 1.1],
        'icon-allow-overlap': true,
        'icon-ignore-placement': true,
      },
      paint: {},
    },
    {
      id: 'substation-labels',
      type: 'symbol',
      source: SOURCE,
      'source-layer': 'substations',
      minzoom: 10,
      layout: {
        'text-field': ['coalesce', ['get', 'ne'], ['get', 'n'], ''],
        'text-font': mono,
        'text-size': 10.5,
        'text-anchor': 'left',
        'text-offset': [1.1, 0],
        'text-optional': true,
      },
      paint: { 'text-color': ink, 'text-halo-color': paper, 'text-halo-width': 1.4 },
    },
    {
      id: 'plants',
      type: 'circle',
      source: SOURCE,
      'source-layer': 'plants',
      layout: { 'circle-sort-key': ['-', 0, ['coalesce', ['get', 'mw'], 0]] },
      paint: {
        'circle-radius': plantRadius,
        'circle-color': fuelColor,
        'circle-opacity': ['case', ['has', 'mw'], 0.88, 0],
        'circle-stroke-color': ['case', ['has', 'mw'], paper, fuelColor],
        'circle-stroke-width': ['case', ['has', 'mw'], 0.8, 1.4],
      },
    },
    {
      id: 'plant-labels',
      type: 'symbol',
      source: SOURCE,
      'source-layer': 'plants',
      minzoom: 8,
      filter: ['any', ['>=', ['coalesce', ['get', 'mw'], 0], 50], ['>=', ['zoom'], 11]],
      layout: {
        'text-field': [
          'format',
          ['coalesce', ['get', 'ne'], ['get', 'n'], ''], {},
          ['case', ['has', 'mw'], ['concat', '\n', ['to-string', ['get', 'mw']], ' MW'], ''], { 'font-scale': 0.85 },
        ],
        'text-font': mono,
        'text-size': 10.5,
        'text-anchor': 'top',
        'text-offset': [0, 0.9],
        'text-optional': true,
      },
      paint: { 'text-color': ink, 'text-halo-color': paper, 'text-halo-width': 1.4 },
    },
    {
      id: 'selected',
      type: 'circle',
      source: 'selection',
      paint: {
        'circle-radius': 12,
        'circle-color': 'rgba(0,0,0,0)',
        'circle-stroke-color': ink,
        'circle-stroke-width': 1.2,
      },
    },
  ]
}

/** Single-line-diagram symbols drawn on canvas: substation = square with
 * busbar cross (IEC-style), major substation = double square. */
export function addSymbols(map: MLMap, theme: Theme) {
  const ink = theme === 'light' ? '#1d1c19' : '#e9e6dc'
  const paper = theme === 'light' ? '#fbfaf6' : '#16181b'
  const draw = (id: string, major: boolean) => {
    if (map.hasImage(id)) map.removeImage(id)
    const s = 24
    const r = 2 // pixelRatio
    const c = document.createElement('canvas')
    c.width = c.height = s * r
    const g = c.getContext('2d')!
    g.scale(r, r)
    g.fillStyle = paper
    g.strokeStyle = ink
    g.lineWidth = 1.4
    const o = major ? 4 : 6
    g.fillRect(o, o, s - 2 * o, s - 2 * o)
    g.strokeRect(o, o, s - 2 * o, s - 2 * o)
    if (major) g.strokeRect(o - 2.5, o - 2.5, s - 2 * o + 5, s - 2 * o + 5)
    g.beginPath()
    g.moveTo(o, s / 2)
    g.lineTo(s - o, s / 2)
    g.stroke()
    // transformer hint: two small circles on the bus
    g.lineWidth = 1
    g.beginPath()
    g.arc(s / 2 - 2.2, s / 2, 2.6, 0, Math.PI * 2)
    g.stroke()
    g.beginPath()
    g.arc(s / 2 + 2.2, s / 2, 2.6, 0, Math.PI * 2)
    g.stroke()
    map.addImage(id, g.getImageData(0, 0, s * r, s * r), { pixelRatio: r })
  }
  draw('sub', false)
  draw('sub-major', true)
}

export function voltageFilter(vcs: VoltageClass[], lowKv: string[] = []): ExpressionSpecification {
  const base: ExpressionSpecification = ['in', ['get', 'vc'], ['literal', vcs]]
  if (!lowKv.length || vcs.includes('66-109')) return base
  return ['any', base, ['all', ['==', ['get', 'vc'], '66-109'], ['in', ['get', 'cc'], ['literal', lowKv]]]]
}
