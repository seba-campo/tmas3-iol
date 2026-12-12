import { cssVars } from '@/lib/css-vars'
import { formatCurrency, formatPercent, type Allocation } from '@/lib/portfolio'

const DONUT_RADIUS = 15.9155
const SEGMENT_COLORS = ['bg-chart-1', 'bg-chart-2', 'bg-chart-3', 'bg-chart-4', 'bg-chart-5']
const SEGMENT_STROKES = ['stroke-chart-1', 'stroke-chart-2', 'stroke-chart-3', 'stroke-chart-4', 'stroke-chart-5']

type AllocationBreakdownProps = {
  allocations: Allocation[]
  totalAmount?: number
  currency: string
}

export function AllocationBreakdown({ allocations, totalAmount, currency }: AllocationBreakdownProps) {
  let cumulativeWeight = 0

  return (
    <section
      aria-labelledby="allocation-title"
      className="reveal-up flex flex-col gap-6 rounded-3xl border border-border bg-card p-5 sm:p-6"
      style={cssVars({ '--delay': '160ms' })}
    >
      <header className="flex items-start justify-between gap-3">
        <div className="flex flex-col gap-1">
          <p className="text-sm text-muted-foreground">Cartera sugerida</p>
          <h2 id="allocation-title" className="text-xl font-semibold">
            {allocations.length} posiciones
          </h2>
        </div>
        {totalAmount !== undefined && (
          <div className="flex flex-col items-end">
            <span className="text-xs text-muted-foreground">Capital</span>
            <span className="text-lg font-semibold tabular-nums">{formatCurrency(totalAmount, currency)}</span>
          </div>
        )}
      </header>

      <div className="grid items-center gap-6 sm:grid-cols-[auto_minmax(0,1fr)]">
        <svg viewBox="0 0 42 42" className="donut-spin-in mx-auto size-48 sm:size-44" role="img" aria-label="Distribución de la cartera por activo">
          <circle cx="21" cy="21" r={DONUT_RADIUS} fill="none" strokeWidth="5" className="stroke-muted" />
          {allocations.map((allocation, index) => {
            const start = cumulativeWeight
            cumulativeWeight += allocation.weight
            return (
              <circle
                key={`${allocation.asset}-${index}`}
                cx="21"
                cy="21"
                r={DONUT_RADIUS}
                fill="none"
                strokeWidth="5"
                pathLength={100}
                strokeDasharray={`${allocation.weight} ${100 - allocation.weight}`}
                strokeDashoffset={-start}
                transform="rotate(-90 21 21)"
                className={SEGMENT_STROKES[index % SEGMENT_STROKES.length]}
              />
            )
          })}
        </svg>

        <ul className="flex flex-col gap-4">
          {allocations.map((allocation, index) => {
            const amount = totalAmount !== undefined ? (totalAmount * allocation.weight) / 100 : undefined
            return (
              <li
                key={`${allocation.asset}-${index}`}
                className="reveal-up flex flex-col gap-2"
                style={cssVars({ '--delay': `${240 + index * 80}ms` })}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex min-w-0 items-center gap-3">
                    <span
                      aria-hidden="true"
                      className={`size-2.5 shrink-0 rounded-full ${SEGMENT_COLORS[index % SEGMENT_COLORS.length]}`}
                    />
                    <div className="flex min-w-0 flex-col">
                      <p className="truncate font-medium">{allocation.asset}</p>
                      <p className="truncate text-xs text-muted-foreground">{allocation.category}</p>
                    </div>
                  </div>
                  <div className="flex shrink-0 flex-col items-end">
                    <span className="font-semibold tabular-nums">{formatPercent(allocation.weight)}</span>
                    {amount !== undefined && (
                      <span className="text-xs text-muted-foreground tabular-nums">
                        {formatCurrency(amount, currency)}
                      </span>
                    )}
                  </div>
                </div>
                <div className="h-1.5 overflow-hidden rounded-full bg-muted">
                  <div
                    className={`bar-grow h-full rounded-full ${SEGMENT_COLORS[index % SEGMENT_COLORS.length]}`}
                    style={{
                      width: `${allocation.weight}%`,
                      ...cssVars({ '--delay': `${320 + index * 80}ms` }),
                    }}
                  />
                </div>
              </li>
            )
          })}
        </ul>
      </div>
    </section>
  )
}
