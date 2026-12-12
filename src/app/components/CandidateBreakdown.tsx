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
  "bg-chart-1",
  "bg-chart-2",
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
      className="reveal-up flex flex-col gap-5 rounded-2xl border border-border bg-card p-5 shadow-sm dark:border-white/[0.06]"
      style={cssVars({ "--delay": "160ms" })}
    >
      <header className="flex items-start justify-between gap-3">
        <div className="flex flex-col gap-0.5">
          <p className="text-xs text-muted-foreground">Evaluación del motor</p>
          <h2 id="candidates-title" className="text-lg font-semibold">
            {candidates.length === 1
              ? "1 opción viable"
              : `${candidates.length} opciones viables`}
          </h2>
        </div>
        <div className="flex flex-col items-end">
          <span className="text-[11px] text-muted-foreground">Capital</span>
          <span className="text-base font-semibold tabular-nums">
            {formatCurrency(amount, currency)}
          </span>
        </div>
      </header>

      <ul className="flex flex-col gap-2">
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
              style={cssVars({ "--delay": `${200 + index * 60}ms` })}
            >
              <button
                type="button"
                aria-pressed={isSelected}
                onClick={() => onSelectTicker(item.instrument.ticker)}
                className={cn(
                  "flex w-full cursor-pointer flex-col gap-2 rounded-xl border p-3 text-left transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
                  isSelected
                    ? "border-primary/40 bg-primary/5"
                    : "border-border bg-transparent hover:border-primary/20",
                )}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex min-w-0 items-center gap-2.5">
                    <span
                      aria-hidden="true"
                      className={`size-2 shrink-0 rounded-full ${colorClass}`}
                    />
                    <div className="flex min-w-0 flex-col gap-0.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="truncate text-sm font-semibold">
                          {item.instrument.ticker}
                        </span>
                        <span
                          className={
                            isRecommended
                              ? "rounded-md bg-success px-1.5 py-px text-[10px] font-semibold text-white"
                              : "rounded-md bg-secondary px-1.5 py-px text-[10px] font-medium text-secondary-foreground"
                          }
                        >
                          {isRecommended ? "Mayor puntaje" : "Otra opción"}
                        </span>
                      </div>
                      <p className="truncate text-[11px] text-muted-foreground">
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
                    <span className="text-sm font-semibold">
                      {returnPrefix}
                      {formatPercent(item.estimatedReturnPct * 100)}
                    </span>
                    <span className="text-[11px] text-muted-foreground">
                      {gainPrefix}
                      {formatCurrency(item.estimatedReturnArs, currency)} ·{" "}
                      {Math.round(item.score)}/100
                    </span>
                  </div>
                </div>

                <div className="h-0.5 overflow-hidden rounded-full bg-muted">
                  <div
                    className={`bar-grow h-full rounded-full ${colorClass}`}
                    style={{
                      width: `${barWidth}%`,
                      ...cssVars({ "--delay": `${260 + index * 60}ms` }),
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
          className="w-full cursor-pointer rounded-lg border border-border bg-transparent px-3 py-2 text-xs font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
        >
          {showAll ? "Ver menos alternativas" : "Ver más alternativas"}
        </button>
      )}

      {result.discarded.length > 0 && (
        <details className="rounded-lg border border-border p-3.5 text-xs text-muted-foreground">
          <summary className="cursor-pointer text-xs font-medium text-foreground select-none">
            {result.discarded.length === 1
              ? "1 instrumento descartado"
              : `${result.discarded.length} instrumentos descartados`}
          </summary>
          <ul className="mt-3 flex flex-col gap-2 border-t border-border pt-3">
            {result.discarded.map((item) => (
              <li
                key={item.instrument.ticker}
                className="flex flex-col gap-1"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-medium text-foreground">
                    {item.instrument.ticker}
                  </span>
                  <span>{CATEGORY_LABELS[item.instrument.category]}</span>
                </div>
                <div className="flex flex-wrap gap-1">
                  {item.reasons.map((reason) => (
                    <span
                      key={reason}
                      className="rounded-md bg-destructive/10 px-1.5 py-0.5 text-[10px] text-destructive"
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
