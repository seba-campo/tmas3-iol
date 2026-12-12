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
      className="reveal-up flex flex-col gap-5 rounded-2xl border border-border bg-card p-5 shadow-sm dark:border-white/[0.06]"
      style={cssVars({ "--delay": "80ms" })}
    >
      <div className="flex items-center gap-4">
        <RiskGauge score={selected.score} maxScore={100} />
        <div className="flex min-w-0 flex-col gap-1.5">
          <div className="flex flex-wrap items-center gap-1.5">
            <span
              className={
                isRecommended
                  ? "rounded-full bg-success/90 px-2.5 py-0.5 text-[11px] font-semibold text-white shadow-sm"
                  : "rounded-full bg-secondary px-2.5 py-0.5 text-[11px] font-semibold text-secondary-foreground"
              }
            >
              {isRecommended ? "Mayor puntaje" : "Otra opción"}
            </span>
            <span className="rounded-md border border-border px-2 py-0.5 text-[11px] text-muted-foreground">
              {PROFILE_LABELS[profile]}
            </span>
          </div>

          <h2
            id="recommended-instrument-title"
            className="truncate text-xl font-semibold tracking-tight"
          >
            {instrument.ticker}
          </h2>
          <p className="text-xs text-muted-foreground">
            {CATEGORY_LABELS[instrument.category]} · {maturityText}
          </p>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 rounded-xl bg-muted/40 p-4 dark:bg-white/[0.03] text-sm">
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
        <p className="text-xs leading-relaxed text-muted-foreground">
          {profileOption.description}
        </p>
      )}

      {inflationBreakeven !== undefined && (
        <div className="rounded-lg border border-primary/20 bg-primary/5 p-3.5 text-sm">
          <p className="font-semibold text-primary">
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
      <span className="text-[11px] text-muted-foreground">{label}</span>
      <span
        className={`text-sm font-semibold tabular-nums ${
          highlight ? "text-primary" : "text-foreground"
        }`}
      >
        {value}
      </span>
    </div>
  );
}
