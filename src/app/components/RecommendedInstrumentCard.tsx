import { RiskGauge } from "@/app/components/RiskGauge";
import {
  CATEGORY_LABELS,
  PROFILE_LABELS,
  PROFILE_OPTIONS,
  formatCurrency,
  formatPercent,
} from "@/app/lib/investment-options";
import { cssVars } from "@/app/lib/utils";
import type { RiskProfile, ScoredInstrument } from "@/types/engine";

interface RecommendedInstrumentCardProps {
  selected: ScoredInstrument;
  isRecommended: boolean;
  profile: RiskProfile;
  inflationBreakeven?: number;
}

export function RecommendedInstrumentCard({
  selected,
  isRecommended,
  profile,
  inflationBreakeven,
}: RecommendedInstrumentCardProps) {
  const { instrument } = selected;
  const profileOption = PROFILE_OPTIONS.find((opt) => opt.level === profile);

  const tirLabel =
    instrument.category === "cer"
      ? "TIR real"
      : instrument.category === "caucion"
        ? "TNA"
        : "TIR";
  const temLabel = instrument.category === "cer" ? "TEM real" : "TEM";
  const returnPrefix = selected.estimatedReturnPct >= 0 ? "+" : "";

  const maturityText =
    instrument.category === "fci"
      ? "Rescate a demanda"
      : `Vence en ${instrument.daysToMaturity} días${
          instrument.maturityDate ? ` · ${instrument.maturityDate}` : ""
        }`;

  const liquidityLabel =
    instrument.category === "caucion" || instrument.category === "fci"
      ? "Liquidez"
      : "Operado hoy";

  const liquidityValue =
    instrument.category === "caucion" && instrument.minAmount !== undefined
      ? `Mín. ${formatCurrency(instrument.minAmount, instrument.currency, 0)}`
      : instrument.category === "caucion" || instrument.category === "fci"
        ? "Inmediata"
        : `${instrument.trades} ops · ${formatCurrency(instrument.liquidityArs, instrument.currency, 0)}`;

  return (
    <article
      aria-labelledby="recommended-instrument-title"
      className="reveal-up flex flex-col gap-6 rounded-3xl border border-border bg-card p-5 sm:p-6"
      style={cssVars({ "--delay": "80ms" })}
    >
      <div className="flex items-center gap-5">
        <RiskGauge score={selected.score} maxScore={100} />
        <div className="flex min-w-0 flex-col gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={
                isRecommended
                  ? "w-fit rounded-full bg-accent/15 px-3 py-1 text-xs font-semibold text-accent"
                  : "w-fit rounded-full bg-secondary px-3 py-1 text-xs font-semibold text-secondary-foreground"
              }
            >
              {isRecommended ? "Recomendado" : "Alternativa"}
            </span>
            <span className="w-fit rounded-full border border-border bg-muted/40 px-3 py-1 text-xs text-muted-foreground">
              Perfil {PROFILE_LABELS[profile]}
            </span>
          </div>

          <h2
            id="recommended-instrument-title"
            className="truncate text-2xl font-semibold text-balance"
          >
            {instrument.ticker}
          </h2>
          <p className="text-sm text-muted-foreground">
            {CATEGORY_LABELS[instrument.category]}
          </p>
          <span className="w-fit rounded-full bg-secondary px-3 py-1 text-xs font-medium text-secondary-foreground">
            {maturityText}
          </span>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 rounded-2xl bg-muted/40 p-4 text-sm">
        <MetricCell
          label={tirLabel}
          value={formatPercent(instrument.tir * 100)}
        />
        <MetricCell
          label={temLabel}
          value={formatPercent(instrument.tem * 100)}
        />
        <MetricCell
          label="Rendimiento al plazo"
          value={`${returnPrefix}${formatPercent(selected.estimatedReturnPct * 100)}`}
          highlight
        />
        <MetricCell label={liquidityLabel} value={liquidityValue} />
      </div>

      {profileOption && (
        <p className="text-pretty text-sm leading-relaxed text-muted-foreground">
          {profileOption.description}
        </p>
      )}

      {inflationBreakeven !== undefined && (
        <div className="rounded-2xl border border-accent/30 bg-accent/10 p-4 text-sm">
          <p className="font-semibold text-accent">
            Break-even de inflación: {formatPercent(inflationBreakeven)} mensual
          </p>
          <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
            Si la inflación mensual supera este umbral, el bono CER rinde más
            que la LECAP comparable.
          </p>
        </div>
      )}
    </article>
  );
}

function MetricCell({
  label,
  value,
  highlight = false,
}: {
  label: string;
  value: string;
  highlight?: boolean;
}) {
  return (
    <div className="flex flex-col gap-0.5">
      <span className="text-xs text-muted-foreground">{label}</span>
      <span
        className={`font-semibold tabular-nums ${
          highlight ? "text-accent" : "text-foreground"
        }`}
      >
        {value}
      </span>
    </div>
  );
}
