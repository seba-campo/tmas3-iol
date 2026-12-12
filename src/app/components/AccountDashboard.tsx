"use client";

import { useState } from "react";
import { Button } from "@/app/components/ui/button";
import { formatCurrency, formatPercent } from "@/app/lib/investment-options";
import { cn, cssVars } from "@/app/lib/utils";
import type {
  AccountCurrency,
  AccountSummary,
  CurrencyBalance,
  PortfolioHolding,
} from "@/types/account";

interface AccountDashboardProps {
  summary: AccountSummary | null;
  loading: boolean;
  error: string | null;
  onRefresh: () => void;
  onStartInvestment: () => void;
}

const DEFAULT_VISIBLE_HOLDINGS = 5;

function formatSafeMoney(amount: number, rawCurrency: string): string {
  const upper = rawCurrency.trim().toUpperCase();
  const isoCurrency: AccountCurrency | null =
    upper === "ARS" || upper === "PESO" || upper === "PESOS"
      ? "ARS"
      : upper === "USD" || upper === "MEP" || upper === "CCL"
        ? "USD"
        : null;

  if (isoCurrency) {
    const formatted = formatCurrency(amount, isoCurrency);
    if (upper === "MEP" || upper === "CCL") {
      return `${formatted} ${upper}`;
    }
    return formatted;
  }

  const formattedNumber = amount.toLocaleString("es-AR", {
    maximumFractionDigits: 2,
  });
  return upper ? `${upper} ${formattedNumber}` : formattedNumber;
}

function formatQuantity(qty: number): string {
  return qty.toLocaleString("es-AR", {
    maximumFractionDigits: Number.isInteger(qty) ? 0 : 4,
  });
}

function findBalance(
  balances: CurrencyBalance[],
  currency: AccountCurrency,
): CurrencyBalance | undefined {
  return balances.find((b) => b.currency === currency);
}

export function AccountDashboard({
  summary,
  loading,
  error,
  onRefresh,
  onStartInvestment,
}: AccountDashboardProps) {
  const [showAllHoldings, setShowAllHoldings] = useState(false);

  const arsBalance = summary ? findBalance(summary.balances, "ARS") : undefined;
  const usdBalance = summary ? findBalance(summary.balances, "USD") : undefined;

  const holdings = summary?.holdings ?? [];
  const visibleHoldings = showAllHoldings
    ? holdings
    : holdings.slice(0, DEFAULT_VISIBLE_HOLDINGS);
  const hasMoreHoldings = holdings.length > DEFAULT_VISIBLE_HOLDINGS;

  return (
    <section
      aria-labelledby="account-dashboard-title"
      className="reveal-up flex flex-col gap-6 rounded-xl border border-border bg-card p-5"
      style={cssVars({ "--delay": "40ms" })}
    >
      <header className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-col gap-1">
          <p className="text-sm font-medium text-accent">Tu cuenta en IOL</p>
          <h2
            id="account-dashboard-title"
            className="text-2xl font-semibold text-balance sm:text-3xl"
          >
            Resumen de cuenta
          </h2>
          <p className="text-sm text-muted-foreground">
            Saldo disponible para operar y detalle breve de tus tenencias
            actuales.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <Button
            type="button"
            variant="outline"
            size="lg"
            onClick={onRefresh}
            disabled={loading}
          >
            {loading ? "Actualizando..." : "Actualizar"}
          </Button>
          <Button type="button" size="lg" onClick={onStartInvestment}>
            Iniciá tu inversión
          </Button>
        </div>
      </header>

      {error && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm text-destructive"
        >
          <p>{error}</p>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={onRefresh}
            disabled={loading}
          >
            Reintentar
          </Button>
        </div>
      )}

      {summary && summary.warnings.length > 0 && (
        <div
          role="status"
          className="flex flex-col gap-1 rounded-2xl border border-amber-500/30 bg-amber-500/5 px-4 py-3 text-sm text-amber-700 dark:text-amber-300"
        >
          {summary.warnings.map((warning) => (
            <p key={warning}>{warning}</p>
          ))}
        </div>
      )}

      {loading && !summary ? (
        <DashboardSkeleton />
      ) : summary ? (
        <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <BalanceKpiCard
              label="Disponible en ARS"
              balance={arsBalance}
              currency="ARS"
            />
            <BalanceKpiCard
              label="Disponible en USD"
              balance={usdBalance}
              currency="USD"
            />
            <div className="flex flex-col justify-between gap-2 rounded-2xl border border-border bg-muted/30 p-4 sm:col-span-2 lg:col-span-1">
              <span className="text-xs font-medium text-muted-foreground">
                Tenencias valorizadas
              </span>
              <p className="text-2xl font-semibold tabular-nums text-foreground">
                {summary.portfolioTotal !== undefined
                  ? formatSafeMoney(
                      summary.portfolioTotal,
                      summary.portfolioCurrency,
                    )
                  : "—"}
              </p>
              <p className="text-xs text-muted-foreground tabular-nums">
                {summary.holdingsCount === 0
                  ? "Sin tenencias activas"
                  : summary.holdingsCount === 1
                    ? "1 activo en cartera"
                    : `${summary.holdingsCount} activos en cartera`}
              </p>
            </div>
          </div>

          <div className="flex flex-col gap-3 rounded-2xl border border-border bg-muted/20 p-4 sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-foreground">
                Tus tenencias
              </h3>
              {hasMoreHoldings && (
                <button
                  type="button"
                  onClick={() => setShowAllHoldings((prev) => !prev)}
                  className="cursor-pointer text-xs font-medium text-accent underline-offset-4 hover:underline"
                >
                  {showAllHoldings
                    ? "Ver menos"
                    : `Ver todas (${holdings.length})`}
                </button>
              )}
            </div>

            {holdings.length === 0 ? (
              <div className="flex flex-col items-start gap-2 py-2 text-sm text-muted-foreground">
                <p>
                  Todavía no registrás tenencias en tu cuenta de IOL. Cuando
                  quieras, podés empezar a evaluar opciones para invertir tu
                  saldo.
                </p>
              </div>
            ) : (
              <ul className="divide-y divide-border">
                {visibleHoldings.map((holding) => (
                  <HoldingRow
                    key={`${holding.ticker}-${holding.currency}`}
                    holding={holding}
                  />
                ))}
              </ul>
            )}
          </div>
        </>
      ) : null}
    </section>
  );
}

function BalanceKpiCard({
  label,
  balance,
  currency,
}: {
  label: string;
  balance?: CurrencyBalance;
  currency: AccountCurrency;
}) {
  return (
    <div className="flex flex-col justify-between gap-2 rounded-2xl border border-border bg-muted/30 p-4">
      <span className="text-xs font-medium text-muted-foreground">{label}</span>
      <p className="text-2xl font-semibold tabular-nums text-foreground">
        {balance ? formatCurrency(balance.available, currency) : "—"}
      </p>
      <p className="text-xs text-muted-foreground tabular-nums">
        {balance ? (
          <>
            Total: {formatCurrency(balance.total, currency)}
            {balance.committed > 0 &&
              ` · Comprometido: ${formatCurrency(balance.committed, currency)}`}
          </>
        ) : (
          "Sin saldo informado"
        )}
      </p>
    </div>
  );
}

function HoldingRow({ holding }: { holding: PortfolioHolding }) {
  const plPct = holding.unrealizedPlPct;
  const hasPlPct = typeof plPct === "number" && Number.isFinite(plPct);
  const plPositive = hasPlPct && plPct >= 0;

  return (
    <li className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-1 last:pb-1">
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-semibold text-foreground">
            {holding.ticker}
          </span>
          {holding.assetClass && (
            <span className="rounded-full border border-border bg-background/60 px-2 py-0.5 text-[11px] text-muted-foreground">
              {holding.assetClass}
            </span>
          )}
        </div>
        <p className="truncate text-xs text-muted-foreground">{holding.name}</p>
        <p className="text-xs text-muted-foreground tabular-nums">
          Cant.: {formatQuantity(holding.quantity)}
          {holding.weightPct !== undefined &&
            ` · ${formatPercent(holding.weightPct, 1)} de la cartera`}
        </p>
      </div>

      <div className="flex flex-col items-end gap-1 text-right">
        <span className="text-sm font-semibold tabular-nums text-foreground">
          {formatSafeMoney(holding.marketValue, holding.currency)}
        </span>
        {hasPlPct && (
          <span
            className={cn(
              "rounded-full px-2 py-0.5 text-[11px] font-semibold tabular-nums",
              plPositive
                ? "bg-accent/15 text-accent"
                : "bg-destructive/15 text-destructive",
            )}
          >
            {plPositive ? "+" : ""}
            {formatPercent(plPct, 2)}
          </span>
        )}
      </div>
    </li>
  );
}

function DashboardSkeleton() {
  return (
    <div className="flex flex-col gap-4" aria-busy="true" aria-label="Cargando resumen de cuenta">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {[0, 1, 2].map((idx) => (
          <div
            key={idx}
            className={cn(
              "flex flex-col gap-3 rounded-2xl border border-border bg-muted/30 p-4",
              idx === 2 && "sm:col-span-2 lg:col-span-1",
            )}
          >
            <div className="h-3 w-28 animate-pulse rounded bg-muted" />
            <div className="h-7 w-36 animate-pulse rounded bg-muted" />
            <div className="h-3 w-40 animate-pulse rounded bg-muted" />
          </div>
        ))}
      </div>
      <div className="flex flex-col gap-3 rounded-2xl border border-border bg-muted/20 p-4 sm:p-5">
        <div className="h-4 w-28 animate-pulse rounded bg-muted" />
        {[0, 1, 2].map((idx) => (
          <div
            key={idx}
            className="flex items-center justify-between gap-4 border-t border-border pt-3 first:border-t-0 first:pt-0"
          >
            <div className="flex flex-col gap-1.5">
              <div className="h-4 w-20 animate-pulse rounded bg-muted" />
              <div className="h-3 w-44 animate-pulse rounded bg-muted" />
            </div>
            <div className="flex flex-col items-end gap-1.5">
              <div className="h-4 w-24 animate-pulse rounded bg-muted" />
              <div className="h-4 w-14 animate-pulse rounded-full bg-muted" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
