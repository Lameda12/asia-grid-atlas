import { useEffect, useRef } from 'react'
import * as maplibregl from 'maplibre-gl'
import type { Map as MLMap, MapGeoJSONFeature, MapMouseEvent } from 'maplibre-gl'
import { Protocol } from 'pmtiles'
import 'maplibre-gl/dist/maplibre-gl.css'
import { BASEMAP, DATA_URL } from '../config'
import type { Selection, VoltageClass } from '../types'
import { SOURCE, addSymbols, gridLayers, voltageFilter, type Theme } from './layers'

let protocolAdded = false

export interface View {
  zoom: number
  center: [number, number]
}

export interface FlyTarget {
  bbox?: [number, number, number, number]
  center?: [number, number]
  zoom?: number
  key: number
}

interface Props {
  theme: Theme
  voltages: VoltageClass[]
  fuels: string[] | null // null = all
  /** Countries whose main grid sits at 66–109 kV: that class is always shown there. */
  lowKv: string[]
  initialView: View
  fly: FlyTarget | null
  selection: Selection | null
  onSelect: (s: Selection | null) => void
  onView: (v: View) => void
  onReady: (map: MLMap) => void
}

const INTERACTIVE = ['plants', 'substations', 'lines', 'cables']

export function MapView(p: Props) {
  const el = useRef<HTMLDivElement>(null)
  const mapRef = useRef<MLMap | null>(null)
  const latest = useRef(p)
  latest.current = p

  // ---- create once
  useEffect(() => {
    if (!protocolAdded) {
      maplibregl.addProtocol('pmtiles', new Protocol().tile)
      protocolAdded = true
    }
    const map = new maplibregl.Map({
      container: el.current!,
      style: BASEMAP[p.theme],
      center: p.initialView.center,
      zoom: p.initialView.zoom,
      minZoom: 2,
      maxZoom: 16,
      attributionControl: false,
      dragRotate: false,
      pitchWithRotate: false,
      hash: false,
    })
    map.touchZoomRotate.disableRotation()
    map.addControl(
      new maplibregl.AttributionControl({
        compact: true,
        customAttribution: 'Grid data © OpenStreetMap contributors, <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">ODbL</a>',
      }),
      'bottom-right',
    )
    map.addControl(new maplibregl.ScaleControl({ unit: 'metric' }), 'bottom-left')
    map.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'bottom-right')
    mapRef.current = map

    map.on('style.load', () => installGrid(map, latest.current))
    map.on('moveend', () => {
      const c = map.getCenter()
      latest.current.onView({ zoom: map.getZoom(), center: [c.lng, c.lat] })
    })
    map.on('click', (e: MapMouseEvent) => {
      const layers = INTERACTIVE.filter((id) => map.getLayer(id))
      const bbox: [maplibregl.PointLike, maplibregl.PointLike] = [
        [e.point.x - 6, e.point.y - 6],
        [e.point.x + 6, e.point.y + 6],
      ]
      const hits = map.queryRenderedFeatures(bbox, { layers })
      const f = pickBest(hits)
      if (!f) return latest.current.onSelect(null)
      const kind = f.layer.id === 'plants' ? 'plant' : f.layer.id === 'substations' ? 'substation' : 'line'
      const at: [number, number] =
        f.geometry.type === 'Point' ? (f.geometry.coordinates as [number, number]) : [e.lngLat.lng, e.lngLat.lat]
      latest.current.onSelect({ kind, props: { ...f.properties }, lngLat: at })
    })
    for (const id of INTERACTIVE) {
      map.on('mouseenter', id, () => (map.getCanvas().style.cursor = 'pointer'))
      map.on('mouseleave', id, () => (map.getCanvas().style.cursor = ''))
    }
    latest.current.onReady(map)
    return () => map.remove()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // ---- theme → swap basemap, our layers are re-installed on style.load
  const appliedTheme = useRef(p.theme)
  useEffect(() => {
    if (appliedTheme.current === p.theme) return
    appliedTheme.current = p.theme
    mapRef.current?.setStyle(BASEMAP[p.theme])
  }, [p.theme])

  // ---- filters
  useEffect(() => {
    const map = mapRef.current
    if (map?.getLayer('lines')) applyFilters(map, p)
  }, [p.voltages, p.fuels, p.lowKv])

  // ---- selection highlight
  useEffect(() => {
    const src = mapRef.current?.getSource('selection') as maplibregl.GeoJSONSource | undefined
    src?.setData(selectionData(p.selection))
  }, [p.selection])

  // ---- fly
  useEffect(() => {
    const map = mapRef.current
    if (!map || !p.fly) return
    if (p.fly.bbox) {
      const [w, s, e, n] = p.fly.bbox
      const mobile = window.innerWidth < 760
      map.fitBounds(
        [
          [w, s],
          [e, n],
        ],
        { padding: mobile ? { top: 30, bottom: window.innerHeight * 0.45, left: 20, right: 20 } : { top: 40, bottom: 40, left: 400, right: 40 }, duration: 900, maxZoom: 9 },
      )
    } else if (p.fly.center) {
      map.flyTo({ center: p.fly.center, zoom: p.fly.zoom ?? 11, duration: 900 })
    }
  }, [p.fly?.key])

  return <div ref={el} className="map" role="application" aria-label="Map of power grid infrastructure" />
}

function installGrid(map: MLMap, p: Props) {
  // Mute the basemap a little so the grid reads first.
  for (const l of map.getStyle().layers ?? []) {
    if (l.type === 'symbol' && /poi|housenum/.test(l.id)) map.setLayoutProperty(l.id, 'visibility', 'none')
  }
  if (!map.getSource(SOURCE)) {
    map.addSource(SOURCE, {
      type: 'vector',
      url: `pmtiles://${new URL(DATA_URL + 'grid.pmtiles', location.href).href}`,
      attribution: '',
    })
  }
  if (!map.getSource('selection')) map.addSource('selection', { type: 'geojson', data: selectionData(p.selection) })
  addSymbols(map, p.theme)
  for (const layer of gridLayers(p.theme)) if (!map.getLayer(layer.id)) map.addLayer(layer)
  applyFilters(map, p)
}

function applyFilters(map: MLMap, p: Pick<Props, 'voltages' | 'fuels' | 'lowKv'>) {
  const v = voltageFilter(p.voltages, p.lowKv)
  map.setFilter('lines', ['all', ['!', ['has', 'cable']], v])
  map.setFilter('cables', ['all', ['has', 'cable'], v])
  map.setFilter('xb-halo', ['all', ['==', ['get', 'xb'], 1], v])
  map.setFilter('line-labels', ['all', ['has', 'kv'], v])
  map.setFilter('substations', v)
  map.setFilter('substation-labels', v)
  const f = p.fuels ? ['in', ['get', 'f'], ['literal', p.fuels]] : true
  map.setFilter('plants', f as maplibregl.FilterSpecification)
  map.setFilter('plant-labels', [
    'all',
    f,
    ['any', ['>=', ['coalesce', ['get', 'mw'], 0], 50], ['>=', ['zoom'], 11]],
  ] as maplibregl.FilterSpecification)
}

function pickBest(hits: MapGeoJSONFeature[]): MapGeoJSONFeature | undefined {
  const rank = (id: string) => (id === 'plants' ? 0 : id === 'substations' ? 1 : 2)
  return [...hits].sort((a, b) => rank(a.layer.id) - rank(b.layer.id))[0]
}

function selectionData(s: Selection | null): import('geojson').FeatureCollection {
  if (!s || s.kind === 'line') return { type: 'FeatureCollection', features: [] }
  return {
    type: 'FeatureCollection',
    features: [{ type: 'Feature', geometry: { type: 'Point', coordinates: s.lngLat }, properties: {} }],
  }
}
