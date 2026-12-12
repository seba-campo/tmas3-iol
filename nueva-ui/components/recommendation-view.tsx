import { AllocationBreakdown } from '@/components/allocation-breakdown'
import { CommissionSummaryCard } from '@/components/commission-summary'
import { RiskProfileCard } from '@/components/portfolio-result'
import { Button } from '@/components/ui/button'
import type { CommissionSummary } from '@/lib/commissions'
import type { Currency, TermDays } from '@/lib/investment-options'
import { formatCurrency, type PortfolioProfile } from '@/lib/portfolio'

type RecommendationViewProps = {
  profile: PortfolioProfile
  amount: number
  currency: Currency
  days: TermDays
  commissions: CommissionSummary
  isConfirmed: boolean
  onBack: () => void
  onAdvance: () => void
}

export function RecommendationView({
  profile,
  amount,
  currency,
  days,
  commissions,
  isConfirmed,
  onBack,
  onAdvance,
}: RecommendationViewProps) {
  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-col gap-2">
        <p className="text-sm font-medium text-accent">Plazo de {days} días</p>
        <h2 className="text-balance text-2xl font-semibold sm:text-3xl">
          Para tu perfil te recomendamos esta cartera
        </h2>
      </header>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)] lg:items-start">
        <RiskProfileCard profile={profile} />
        <AllocationBreakdown allocations={profile.portfolio.allocations} totalAmount={amount} currency={currency} />
      </div>

      <CommissionSummaryCard summary={commissions} currency={currency} />

      <footer className="flex flex-col gap-3 border-t border-border pt-6">
        {isConfirmed && (
          <p role="status" className="text-sm text-muted-foreground">
            Cartera seleccionada. Total estimado: {formatCurrency(commissions.totalCost, currency)} entre monto y
            comisiones.
          </p>
        )}
        <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-between">
          <Button type="button" variant="outline" size="lg" onClick={onBack}>
            Volver
          </Button>
          <Button type="button" size="lg" onClick={onAdvance}>
            Avanzar
          </Button>
        </div>
      </footer>
    </div>
  )
}
