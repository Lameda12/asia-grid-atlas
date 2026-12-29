import type { DataLabel } from '../types'

const TITLE: Record<DataLabel, string> = {
  Measured: 'Operator-published actuals',
  Scheduled: 'Market dispatch or schedule, not metered',
  Annual: 'Yearly statistics',
  Mapped: 'From OpenStreetMap tags',
  'No data': 'No source publishes this',
}

/** The data-provenance tag that goes on every number. */
export function Label({ kind, children }: { kind: DataLabel; children?: React.ReactNode }) {
  return (
    <span className={`label label-${kind.replace(' ', '-').toLowerCase()}`} title={TITLE[kind]}>
      {kind}
      {children ? <span className="label-extra"> · {children}</span> : null}
    </span>
  )
}
