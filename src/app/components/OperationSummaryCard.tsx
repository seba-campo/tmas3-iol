import {
  CATEGORY_LABELS,
  formatCurrency,
  formatPercent,
  type Currency,
} from "@/app/lib/investment-options";
import { cssVars } from "@/app/lib/utils";
import type { EngineResult, ScoredInstrument } from "@/types/engine";

interface OperationSummaryCardProps {
  selected: ScoredInstrument;
  result: EngineResult;
  amount: number;
  currency: Currency;
}

export function OperationSummaryCard({
  selected,
  result,
  amount,
  currency,
}: OperationSummaryCardProps) {
  const { instrument } = selected;
  const isCer = instrument.category === "cer";
  const costs = selected.estimatedCosts;
  const grossGain = selected.estimatedReturnArs;
  const totalExpenses = costs?.totalExpenses ?? 0;
  const netGain = grossGain - totalExpenses;
  const totalEstimated = amount + netGain;
  const returnPrefix = selected.estimatedReturnPct >= 0 ? "+" : "";

  return (
    <section
      aria-labelledby="operation-summary-title"
      className="reveal-up flex flex-col gap-5 rounded-3xl border border-border bg-muted/40 p-5 sm:p-6"
      style={cssVars({ "--delay": "240ms" })}
    >
      <h2
        id="operation-summary-title"
        className="text-base font-semibold text-muted-foreground"
      >
        Resumen estimado y comisiones
      </h2>

      <dl className="flex flex-col gap-2.5 text-sm">
        <SummaryRow
          label="Instrumento seleccionado"
          value={`${instrument.ticker} (${CATEGORY_LABELS[instrument.category]})`}
        />
        <SummaryRow
          label="Monto a invertir"
          value={formatCurrency(amount, currency)}
        />

        {costs ? (
          <>
            <SummaryRow
              label="Comisión estimada"
              value={formatCurrency(costs.commission, currency, 2)}
            />
            {costs.marketFee > 0 && (
              <SummaryRow
                label="Derechos de mercado"
                value={formatCurrency(costs.marketFee, currency, 2)}
              />
            )}
            {costs.vat > 0 && (
              <SummaryRow
                label="IVA / Impuestos"
                value={formatCurrency(costs.vat, currency, 2)}
              />
            )}
            <SummaryRow
              label="Total comisiones y gastos"
              value={`${formatCurrency(costs.totalExpenses, currency, 2)}${
                costs.expenseRatePct !== undefined
                  ? ` (${formatPercent(costs.expenseRatePct)})`
                  : ""
              }`}
            />
            {costs.settlement && (
              <SummaryRow label="Liquidación" value={costs.settlement} />
            )}
          </>
        ) : (
          <SummaryRow
            label="Comisiones y gastos estimados"
            value="No informado por IOL"
          />
        )}

        <SummaryRow
          label="Rendimiento estimado al plazo"
          value={`${returnPrefix}${formatPercent(selected.estimatedReturnPct * 100)}${
            isCer ? " (real, sin inflación)" : ""
          }`}
        />
        <SummaryRow
          label="Ganancia bruta estimada"
          value={formatCurrency(grossGain, currency, 2)}
        />
        {costs && (
          <SummaryRow
            label="Ganancia neta estimada"
            value={formatCurrency(netGain, currency, 2)}
          />
        )}
        <div className="border-t border-border pt-2.5">
          <SummaryRow
            label={
              costs ? "Total neto estimado al plazo" : "Total estimado al plazo"
            }
            value={formatCurrency(totalEstimated, currency, 2)}
            highlight
          />
        </div>
      </dl>

      {result.warnings.length > 0 && (
        <div className="rounded-2xl border border-border bg-card/60 p-4">
          <p className="text-xs font-semibold text-foreground">
            Alertas del motor
          </p>
          <ul className="mt-2 list-disc space-y-1 pl-4 text-xs leading-relaxed text-muted-foreground">
            {result.warnings.map((warning, idx) => (
              <li key={`${idx}-${warning}`}>{warning}</li>
            ))}
          </ul>
        </div>
      )}

      <p className="text-pretty text-xs leading-relaxed text-muted-foreground">
        {costs
          ? "Comisiones y gastos estimados por el MCP de IOL. Los importes finales se confirman en el paso siguiente antes de operar."
          : "Los aranceles, impuestos y costos finales de IOL se calculan en el paso de simulación oficial antes de confirmar cualquier operación."}
      </p>
    </section>
  );
}

function SummaryRow({
  label,
  value,
  highlight = false,
}: {
  label: string;
  value: string;
  highlight?: boolean;
}) {
  return (
    <div className="flex items-center justify-between gap-3">
      <dt className="text-muted-foreground">{label}</dt>
      <dd
        className={`font-semibold tabular-nums ${
          highlight ? "text-accent" : "text-foreground"
        }`}
      >
        {value}
      </dd>
    </div>
  );
}
