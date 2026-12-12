// src/types/account.ts

export type AccountCurrency = "ARS" | "USD";

export interface CurrencyBalance {
  currency: AccountCurrency;
  total: number;
  available: number;
  committed: number;
  availableForWithdrawal?: number;
}

export interface PortfolioHolding {
  ticker: string;
  name: string;
  assetClass?: string;
  currency: string;
  quantity: number;
  marketValue: number;
  weightPct?: number;
  unrealizedPl?: number;
  unrealizedPlPct?: number;
}

export interface AccountSummary {
  fetchedAt: string;
  balances: CurrencyBalance[];
  portfolioTotal?: number;
  portfolioCurrency: AccountCurrency;
  holdingsCount: number;
  holdings: PortfolioHolding[];
  warnings: string[];
}
