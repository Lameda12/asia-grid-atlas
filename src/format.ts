const nf0 = new Intl.NumberFormat('en', { maximumFractionDigits: 0 })
const nf1 = new Intl.NumberFormat('en', { maximumFractionDigits: 1 })

export const fmt0 = (n: number) => nf0.format(n)
export const fmt1 = (n: number) => nf1.format(n)

export function fmtMW(mw: number): string {
  if (mw >= 10_000) return `${nf1.format(mw / 1000)} GW`
  return `${mw >= 100 ? nf0.format(mw) : nf1.format(mw)} MW`
}

export function fmtPct(p: number | null | undefined): string {
  return p == null ? '—' : `${nf0.format(p)}%`
}

export function fmtDateUTC(iso: string | null | undefined): string {
  if (!iso) return 'unknown'
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return iso
  return d.toISOString().slice(0, 16).replace('T', ' ') + ' UTC'
}

export function osmUrl(id: string): string {
  const t = { n: 'node', w: 'way', r: 'relation' }[id[0] as 'n' | 'w' | 'r']
  return `https://www.openstreetmap.org/${t}/${id.slice(1)}`
}

/** Return true if the string contains non-Latin script (Thai, Lao, Khmer, Burmese, …). */
export function isNonLatin(s: string): boolean {
  return /[^\u0000-\u024F\u1E00-\u1EFF\u2000-\u206F\s\d.,()'"\-–/&]/.test(s)
}
