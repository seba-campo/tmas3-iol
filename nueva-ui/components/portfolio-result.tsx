import { RiskGauge } from '@/components/risk-gauge'
import { cssVars } from '@/lib/css-vars'
import type { PortfolioProfile, RiskLevel } from '@/lib/portfolio'

const LEVEL_LABELS: Record<RiskLevel, string> = {
  conservador: 'Conservador',
  moderado: 'Moderado',
  agresivo: 'Agresivo',
}

type RiskProfileCardProps = {
  profile: PortfolioProfile
}

export function RiskProfileCard({ profile }: RiskProfileCardProps) {
  const { client, risk } = profile

  return (
    <article
      aria-labelledby="risk-profile-title"
      className="reveal-up flex flex-col gap-6 rounded-3xl border border-border bg-card p-5 sm:p-6"
      style={cssVars({ '--delay': '80ms' })}
    >
      <div className="flex items-center gap-5">
        <RiskGauge score={risk.score} />
        <div className="flex min-w-0 flex-col gap-2">
          <p className="text-sm text-muted-foreground">Perfil de riesgo</p>
          <h2 id="risk-profile-title" className="text-2xl font-semibold text-balance">
            {LEVEL_LABELS[risk.level]}
          </h2>
          {client && <p className="text-sm text-muted-foreground">Cliente: {client.name}</p>}
          {risk.horizonMonths !== undefined && (
            <span className="w-fit rounded-full bg-secondary px-3 py-1 text-xs font-medium text-secondary-foreground">
              Horizonte: {risk.horizonMonths} meses
            </span>
          )}
        </div>
      </div>
      <p className="text-pretty leading-relaxed text-muted-foreground">{risk.summary}</p>
    </article>
  )
}
