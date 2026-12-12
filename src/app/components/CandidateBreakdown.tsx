"use client";

import { useState } from "react";

import {
  CATEGORY_LABELS,
  REJECTION_REASON_LABELS,
  formatCurrency,
  formatPercent,
  type Currency,
} from "@/app/lib/investment-options";
import { cn, cssVars } from "@/app/lib/utils";
import type { EngineResult } from "@/types/engine";

const ALTERNATIVES_LIMIT = 3;

const SEGMENT_COLORS = [
  "bg-chart-2",
  "bg-chart-1",
  "bg-chart-3",
  "bg-chart-4",
  "bg-chart-5",
];

interface CandidateBreakdownProps {
  result: EngineResult;
  selectedTicker: string;
  onSelectTicker: (ticker: string) => void;
  amount: number;
  currency: Currency;
}

export function CandidateBreakdown({
  result,
  selectedTicker,
  onSelectTicker,
  amount,
  currency,
}: CandidateBreakdownProps) {
  const [showAll, setShowAll] = useState(false);
  const candidates = [result.recommended, ...result.alternatives];
  const hiddenCount = Math.max(0, result.alternatives.length - ALTERNATIVES_LIMIT);
  const visibleCandidates = showAll
    ? candidates
    : candidates.slice(0, ALTERNATIVES_LIMIT + 1);

  return (
    <section
      aria-labelledby="candidates-title"
      className="reveal-up flex flex-col gap-6 rounded-3xl border border-border bg-card p-5 sm:p-6"
      style={cssVars({ "--delay": "160ms" })}
    >
      <header className="flex items-start justify-between gap-3">
        <div className="flex flex-col gap-1">
          <p className="text-sm text-muted-foreground">Evaluación del motor</p>
          <h2 id="candidates-title" className="text-xl font-semibold">
            {candidates.length === 1
              ? "1 opción viable"
              : `${candidates.length} opciones viables`}
          </h2>
        </div>
        <div className="flex flex-col items-end">
          <span className="text-xs text-muted-foreground">Capital</span>
          <span className="text-lg font-semibold tabular-nums">
            {formatCurrency(amount, currency)}
          </span>
        </div>
      </header>

      <ul className="flex flex-col gap-3">
        {visibleCandidates.map((item, index) => {
          const isRecommended = index === 0;
          const isSelected = item.instrument.ticker === selectedTicker;
          const colorClass = SEGMENT_COLORS[index % SEGMENT_COLORS.length];
          const barWidth = Math.max(4, Math.min(100, Math.round(item.score)));
          const maturityLabel =
            item.instrument.category === "fci"
              ? "A demanda"
              : `${item.instrument.daysToMaturity}d`;
          const returnPrefix = item.estimatedReturnPct >= 0 ? "+" : "";
          const gainPrefix = item.estimatedReturnArs >= 0 ? "+" : "";

          return (
            <li
              key={item.instrument.ticker}
              className="reveal-up"
              style={cssVars({ "--delay": `${240 + index * 70}ms` })}
            >
              <button
                type="button"
                aria-pressed={isSelected}
                onClick={() => onSelectTicker(item.instrument.ticker)}
                className={cn(
                  "flex w-full cursor-pointer flex-col gap-2.5 rounded-2xl border p-3.5 text-left transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
                  isSelected
                    ? "border-accent bg-accent/10"
                    : "border-border bg-muted/30 hover:bg-muted/50",
                )}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex min-w-0 items-center gap-3">
                    <span
                      aria-hidden="true"
                      className={`size-2.5 shrink-0 rounded-full ${colorClass}`}
                    />
                    <div className="flex min-w-0 flex-col gap-0.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="truncate font-semibold">
                          {item.instrument.ticker}
                        </span>
                        <span
                          className={
                            isRecommended
                              ? "rounded-full bg-accent/15 px-2 py-0.5 text-[11px] font-semibold text-accent"
                              : "rounded-full bg-secondary px-2 py-0.5 text-[11px] font-medium text-secondary-foreground"
                          }
                        >
                          {isRecommended ? "Recomendado" : "Alternativa"}
                        </span>
                      </div>
                      <p className="truncate text-xs text-muted-foreground">
                        {CATEGORY_LABELS[item.instrument.category]} ·{" "}
                        {maturityLabel}
                        {item.estimatedCosts !== undefined &&
                          ` · Gastos est. ${formatCurrency(
                            item.estimatedCosts.totalExpenses,
                            currency,
                            2,
                          )}`}
                      </p>
                    </div>
                  </div>

                  <div className="flex shrink-0 flex-col items-end tabular-nums">
                    <span className="font-semibold">
                      {returnPrefix}
                      {formatPercent(item.estimatedReturnPct * 100)}
                    </span>
                    <span className="text-xs text-muted-foreground">
                      {gainPrefix}
                      {formatCurrency(item.estimatedReturnArs, currency)} ·{" "}
                      {Math.round(item.score)}/100
                    </span>
                  </div>
                </div>

                <div className="h-1.5 overflow-hidden rounded-full bg-muted">
                  <div
                    className={`bar-grow h-full rounded-full ${colorClass}`}
                    style={{
                      width: `${barWidth}%`,
                      ...cssVars({ "--delay": `${300 + index * 70}ms` }),
                    }}
                  />
                </div>
              </button>
            </li>
          );
        })}
      </ul>

      {hiddenCount > 0 && (
        <button
          type="button"
          aria-expanded={showAll}
          onClick={() => setShowAll((prev) => !prev)}
          className="w-full cursor-pointer rounded-2xl border border-border bg-muted/30 px-4 py-2.5 text-sm font-medium text-foreground transition-colors hover:bg-muted/50 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
        >
          {showAll ? "Ver menos alternativas" : "Ver más alternativas"}
        </button>
      )}

      {result.discarded.length > 0 && (
        <details className="rounded-2xl border border-border bg-muted/20 p-4 text-xs text-muted-foreground">
          <summary className="cursor-pointer font-medium text-foreground select-none">
            {result.discarded.length === 1
              ? "Ver 1 instrumento descartado"
              : `Ver ${result.discarded.length} instrumentos descartados`}
          </summary>
          <ul className="mt-3 flex flex-col gap-2.5 border-t border-border pt-3">
            {result.discarded.map((item) => (
              <li
                key={item.instrument.ticker}
                className="flex flex-col gap-1.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-medium text-foreground">
                    {item.instrument.ticker}
                  </span>
                  <span>{CATEGORY_LABELS[item.instrument.category]}</span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {item.reasons.map((reason) => (
                    <span
                      key={reason}
                      className="rounded-full border border-destructive/30 bg-destructive/10 px-2 py-0.5 text-[11px] text-destructive"
                    >
                      {REJECTION_REASON_LABELS[reason]}
                    </span>
                  ))}
                </div>
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}
