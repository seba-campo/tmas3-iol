import { cssVars } from '@/lib/css-vars'
import type { CommissionSummary } from '@/lib/commissions'
import { formatCurrency, formatPercent } from '@/lib/portfolio'

type CommissionSummaryCardProps = {
  summary: CommissionSummary
  currency: string
}

export function CommissionSummaryCard({ summary, currency }: CommissionSummaryCardProps) {
  return (
    <section
      aria-labelledby="commission-title"
      className="reveal-up flex flex-col gap-5 rounded-3xl border border-border bg-muted/40 p-5 sm:p-6"
      style={cssVars({ '--delay': '240ms' })}
    >
      <h2 id="commission-title" className="text-base font-semibold text-muted-foreground">
        Montos y comisiones
      </h2>

      <ul className="flex flex-col divide-y divide-border">
        {summary.lines.map((line, index) => (
          <li key={`${line.asset}-${index}`} className="flex items-center justify-between gap-3 py-3">
            <div className="flex min-w-0 flex-col">
              <span className="truncate font-medium">{line.asset}</span>
              <span className="text-xs text-muted-foreground">Comisión {formatPercent(line.rate * 100)}</span>
            </div>
            <div className="flex shrink-0 flex-col items-end tabular-nums">
              <span>{formatCurrency(line.amount, currency)}</span>
              <span className="text-xs text-muted-foreground">+ {formatCurrency(line.commission, currency)}</span>
            </div>
          </li>
        ))}
      </ul>

      <dl className="flex flex-col gap-2 border-t border-border pt-4 text-sm">
        <SummaryRow label="Monto invertido" value={formatCurrency(summary.invested, currency)} />
        <SummaryRow label="Comisiones estimadas" value={formatCurrency(summary.totalCommission, currency)} />
        <SummaryRow label="Total estimado" value={formatCurrency(summary.totalCost, currency)} highlight />
      </dl>

      <p className="text-pretty text-xs leading-relaxed text-muted-foreground">
        Comisiones ilustrativas según el tipo de activo. Verificá el arancel vigente antes de operar.
      </p>
    </section>
  )
}

function SummaryRow({ label, value, highlight = false }: { label: string; value: string; highlight?: boolean }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className={`font-semibold tabular-nums ${highlight ? 'text-accent' : 'text-foreground'}`}>{value}</dd>
    </div>
  )
}
