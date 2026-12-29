import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { Map as MLMap } from 'maplibre-gl'
import { DATA_URL, REGION_VIEW } from './config'
import { MapView, type FlyTarget, type View } from './map/MapView'
import type { Theme } from './map/layers'
import { CountryView } from './panel/Country'
import { FeatureCard } from './panel/FeatureCard'
import { Filters } from './panel/Filters'
import { RegionView } from './panel/Region'
import { Search } from './panel/Search'
import { StatusBanner } from './panel/Status'
import type { Meta, SearchRow, Selection, VoltageClass } from './types'
import { readUrl, writeUrl } from './url'

const initial = readUrl()
const prefersDark = window.matchMedia?.('(prefers-color-scheme: dark)').matches
const storedTheme = localStorage.getItem('aga-theme') as Theme | null

export function App() {
  const [meta, setMeta] = useState<Meta | null>(null)
  const [metaError, setMetaError] = useState<string | null>(null)
  const [theme, setTheme] = useState<Theme>(storedTheme ?? (prefersDark ? 'dark' : 'light'))
  const [cc, setCc] = useState<string | null>(initial.cc)
  const [voltages, setVoltages] = useState<VoltageClass[]>(initial.voltages)
  const [fuels, setFuels] = useState<string[] | null>(initial.fuels)
  const [view, setView] = useState<View | null>(initial.view)
  const [selection, setSelection] = useState<Selection | null>(null)
  const [fly, setFly] = useState<FlyTarget | null>(null)
  const [layersOpen, setLayersOpen] = useState(window.innerWidth >= 760)
  const [drawerOpen, setDrawerOpen] = useState(false)
  const mapRef = useRef<MLMap | null>(null)
  const searchRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    fetch(DATA_URL + 'meta.json')
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`meta.json: HTTP ${r.status}`))))
      .then(setMeta, (e: Error) => setMetaError(e.message))
  }, [])

  useEffect(() => {
    document.documentElement.dataset.theme = theme
    localStorage.setItem('aga-theme', theme)
  }, [theme])

  useEffect(() => writeUrl({ cc, fuels, voltages, view }), [cc, fuels, voltages, view])

  const names = useMemo(() => Object.fromEntries((meta?.countries ?? []).map((c) => [c.iso, c.name])), [meta])
  const country = meta?.countries.find((c) => c.iso === cc) ?? null
  const lowKv = useMemo(() => (meta?.countries ?? []).filter((c) => c.min_kv < 110).map((c) => c.iso), [meta])

  const pickCountry = useCallback(
    (iso: string | null) => {
      setCc(iso)
      setSelection(null)
      const c = meta?.countries.find((x) => x.iso === iso)
      if (c?.bbox) setFly({ bbox: c.bbox, key: Date.now() })
      else if (!iso) setFly({ center: REGION_VIEW.center, zoom: REGION_VIEW.zoom, key: Date.now() })
    },
    [meta],
  )

  // A shared URL with ?cc= but no #view: frame the country once meta arrives.
  useEffect(() => {
    if (meta && initial.cc && !initial.view) pickCountry(initial.cc)
  }, [meta, pickCountry])

  const pickSearch = useCallback((r: SearchRow) => {
    const [lon, lat] = [r[4], r[5]]
    setFly({ center: [lon, lat], zoom: 12, key: Date.now() })
    setSelection({
      kind: r[2] === 'p' ? 'plant' : 'substation',
      props: { id: r[6], n: r[0], ne: r[1], cc: r[3], ...(r[2] === 'p' ? { f: r[7] } : { kv: r[7] }) },
      lngLat: [lon, lat],
    })
    setDrawerOpen(false)
    // Fill in the full properties from the tile once it is loaded.
    const map = mapRef.current
    map?.once('idle', () => {
      const layer = r[2] === 'p' ? 'plants' : 'substations'
      const f = map.querySourceFeatures('grid', { sourceLayer: layer, filter: ['==', ['get', 'id'], r[6]] })[0]
      if (f) setSelection((s) => (s && s.props.id === r[6] ? { ...s, props: { ...f.properties } } : s))
    })
  }, [])

  // ---- keyboard: / search · L layers · T theme · Esc close
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const typing = (e.target as HTMLElement)?.closest('input, textarea, select')
      if (e.key === 'Escape') {
        if (selection) setSelection(null)
        else if (drawerOpen) setDrawerOpen(false)
        return
      }
      if (typing || e.metaKey || e.ctrlKey || e.altKey) return
      if (e.key === '/') {
        e.preventDefault()
        setDrawerOpen(true)
        searchRef.current?.focus()
      } else if (e.key === 'l' || e.key === 'L') setLayersOpen((o) => !o)
      else if (e.key === 't' || e.key === 'T') setTheme((t) => (t === 'light' ? 'dark' : 'light'))
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [selection, drawerOpen])

  return (
    <div className={`app ${drawerOpen ? 'drawer-open' : ''}`}>
      <MapView
        theme={theme}
        voltages={voltages}
        fuels={fuels}
        lowKv={lowKv}
        initialView={initial.view ?? { center: REGION_VIEW.center, zoom: REGION_VIEW.zoom }}
        fly={fly}
        selection={selection}
        onSelect={setSelection}
        onView={setView}
        onReady={(m) => (mapRef.current = m)}
      />

      <div className="panel" aria-label="Side panel">
        <button className="handle" onClick={() => setDrawerOpen((o) => !o)} aria-label="Toggle panel">
          <span />
        </button>
        <header className="brand">
          <h1>
            Asia Grid Atlas <span className="ver">v{meta?.release ?? '1.0'}-pre</span>
          </h1>
          <div className="tools">
            <button onClick={() => setTheme((t) => (t === 'light' ? 'dark' : 'light'))} title="Theme (T)" aria-label="Toggle theme">
              {theme === 'light' ? '◐' : '◑'}
            </button>
            <button
              onClick={() => navigator.clipboard?.writeText(location.href)}
              title="Copy a link to this view"
              aria-label="Copy share link"
            >
              ⧉
            </button>
          </div>
        </header>
        {meta && <StatusBanner meta={meta} />}
        <Search ref={searchRef} names={names} onPick={pickSearch} />
        <nav className="tabs" aria-label="Countries">
          <button className={!cc ? 'on' : ''} onClick={() => pickCountry(null)}>
            ASEAN
          </button>
          {meta?.countries.map((c) => (
            <button key={c.iso} className={cc === c.iso ? 'on' : ''} onClick={() => pickCountry(c.iso)} title={c.name}>
              {c.iso}
            </button>
          ))}
        </nav>

        <div className="scroll">
          {metaError && <p className="error">Could not load the dataset ({metaError}). The basemap still works.</p>}
          {meta && !country && <RegionView meta={meta} onPick={pickCountry} />}
          {meta && country && (
            <>
              <h2 className="cname">{country.name}</h2>
              <CountryView c={country} links={meta.interconnectors} names={names} />
            </>
          )}

          <section className="layers">
            <h3>
              <button className="link" onClick={() => setLayersOpen((o) => !o)} aria-expanded={layersOpen}>
                {layersOpen ? '▾' : '▸'} Layers &amp; legend <kbd>L</kbd>
              </button>
            </h3>
            {layersOpen && (
              <Filters
                theme={theme}
                voltages={voltages}
                fuels={fuels}
                onVoltages={setVoltages}
                onFuels={setFuels}
                lowKvNames={lowKv.map((iso) => names[iso] ?? iso)}
              />
            )}
          </section>

          <footer className="about">
            <p>
              Nothing here is simulated. Labels: <b>Measured</b> = operator actuals · <b>Scheduled</b> = market dispatch ·{' '}
              <b>Annual</b> = yearly statistics · <b>Mapped</b> = OpenStreetMap tags · <b>No data</b> = not published.
            </p>
            <p>
              Grid data © <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>, ODbL.{' '}
              <a href="https://github.com/Lameda12/asia-grid-atlas/releases">Download the derived dataset</a> (ODbL). Basemap{' '}
              <a href="https://openfreemap.org">OpenFreeMap</a> / <a href="https://openmaptiles.org">OpenMapTiles</a>. Yearly mix{' '}
              <a href="https://ember-energy.org">Ember</a>, CC BY 4.0.
            </p>
            <p>
              Not affiliated with any grid operator. Work in progress.{' '}
              <a href="https://github.com/Lameda12/asia-grid-atlas">Source</a> · keys <kbd>/</kbd> <kbd>L</kbd> <kbd>T</kbd>{' '}
              <kbd>Esc</kbd>
              {meta && <> · built {meta.built_at.slice(0, 10)}</>}
            </p>
          </footer>
        </div>
      </div>

      {selection && (
        <FeatureCard sel={selection} countryName={names[String(selection.props.cc)] ?? ''} onClose={() => setSelection(null)} />
      )}
    </div>
  )
}
