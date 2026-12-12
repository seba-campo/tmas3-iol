// src/server/iol-api/account-normalizer.ts

import type {
  AccountCurrency,
  CurrencyBalance,
  PortfolioHolding,
} from "../../types/account";

type JsonRecord = Record<string, unknown>;

function isRecord(value: unknown): value is JsonRecord {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function asNum(value: unknown): number | undefined {
  if (typeof value === "number" && Number.isFinite(value)) {
    return value;
  }
  if (typeof value === "string" && value.trim() !== "") {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) {
      return parsed;
    }
  }
  return undefined;
}

function asStr(value: unknown): string | undefined {
  if (typeof value === "string") {
    const trimmed = value.trim();
    return trimmed.length > 0 ? trimmed : undefined;
  }
  return undefined;
}

function unwrapEnvelope(raw: unknown): unknown {
  let current = raw;
  for (let i = 0; i < 3; i += 1) {
    if (!isRecord(current)) break;
    if ("data" in current && current.data !== undefined && current.data !== null) {
      current = current.data;
      continue;
    }
    if ("result" in current && current.result !== undefined && current.result !== null) {
      current = current.result;
      continue;
    }
    break;
  }
  return current;
}

function normalizeAccountCurrency(value: unknown): AccountCurrency | undefined {
  const s = asStr(value)?.toLowerCase();
  if (!s) return undefined;
  if (
    s === "ars" ||
    s === "ar" ||
    s === "peso" ||
    s === "pesos" ||
    s.includes("peso_argentino") ||
    s.includes("peso argentino")
  ) {
    return "ARS";
  }
  if (
    s === "usd" ||
    s === "us" ||
    s === "dolar" ||
    s === "dolares" ||
    s.includes("dolar_estadounidense") ||
    s.includes("dolar estadounidense") ||
    s.includes("mep") ||
    s.includes("ccl")
  ) {
    return "USD";
  }
  return undefined;
}

function normalizeDisplayCurrency(value: unknown, fallback: AccountCurrency): string {
  const s = asStr(value);
  if (!s) return fallback;
  const normalized = normalizeAccountCurrency(s);
  if (normalized) return normalized;
  return s.toUpperCase();
}

function extractTermAmount(value: unknown): number | undefined {
  const direct = asNum(value);
  if (direct !== undefined) return direct;
  if (!isRecord(value)) return undefined;

  for (const key of ["t0", "T0", "t1", "T1", "t2", "T2", "t3", "T3", "immediate", "total", "amount", "valor"]) {
    const n = asNum(value[key]);
    if (n !== undefined) return n;
  }
  return undefined;
}

function parseBalanceEntry(
  entry: JsonRecord,
  fallbackCurrency?: AccountCurrency,
): CurrencyBalance | null {
  const currency =
    normalizeAccountCurrency(
      entry.currency ?? entry.moneda ?? entry.currency_code ?? entry.codigoMoneda,
    ) ?? fallbackCurrency;
  if (!currency) return null;

  let available =
    extractTermAmount(entry.available) ??
    asNum(entry.disponibleOperar) ??
    asNum(entry.disponible);
  let committed =
    extractTermAmount(entry.committed) ??
    asNum(entry.comprometido);
  let total =
    extractTermAmount(entry.totals) ??
    extractTermAmount(entry.total) ??
    asNum(entry.saldoTotal) ??
    asNum(entry.saldo);
  const availableForWithdrawal =
    asNum(entry.available_for_withdrawal) ??
    asNum(entry.availableForWithdrawal) ??
    asNum(entry.disponibleRetiro);

  if (Array.isArray(entry.saldos)) {
    const saldos = entry.saldos.filter(isRecord);
    const t0Saldo =
      saldos.find((s) => {
        const plazo = asStr(s.plazo ?? s.term)?.toLowerCase();
        return plazo === "t0" || plazo === "inmediato" || plazo === "contado";
      }) ?? saldos[0];

    if (t0Saldo) {
      available ??=
        asNum(t0Saldo.disponibleOperar) ??
        asNum(t0Saldo.disponible) ??
        asNum(t0Saldo.available);
      committed ??=
        asNum(t0Saldo.comprometido) ??
        asNum(t0Saldo.committed);
      total ??=
        asNum(t0Saldo.total) ??
        asNum(t0Saldo.saldo) ??
        asNum(t0Saldo.liquidacion);
    }
  }

  if (available === undefined && total === undefined && committed === undefined) {
    return null;
  }

  const safeAvailable = available ?? (total !== undefined && committed !== undefined ? total - committed : total ?? 0);
  const safeCommitted = committed ?? (total !== undefined ? Math.max(0, total - safeAvailable) : 0);
  const safeTotal = total ?? safeAvailable + safeCommitted;

  return {
    currency,
    total: safeTotal,
    available: safeAvailable,
    committed: safeCommitted,
    ...(availableForWithdrawal !== undefined ? { availableForWithdrawal } : {}),
  };
}

function mergeBalances(entries: CurrencyBalance[]): CurrencyBalance[] {
  const byCurrency = new Map<AccountCurrency, CurrencyBalance>();

  for (const item of entries) {
    const prev = byCurrency.get(item.currency);
    if (!prev) {
      byCurrency.set(item.currency, { ...item });
      continue;
    }
    byCurrency.set(item.currency, {
      currency: item.currency,
      total: prev.total + item.total,
      available: prev.available + item.available,
      committed: prev.committed + item.committed,
      ...(prev.availableForWithdrawal !== undefined || item.availableForWithdrawal !== undefined
        ? {
            availableForWithdrawal:
              (prev.availableForWithdrawal ?? 0) + (item.availableForWithdrawal ?? 0),
          }
        : {}),
    });
  }

  const ordered: CurrencyBalance[] = [];
  for (const currency of ["ARS", "USD"] as const) {
    const found = byCurrency.get(currency);
    if (found) ordered.push(found);
  }
  return ordered;
}

export function normalizeBalances(raw: unknown): CurrencyBalance[] {
  const payload = unwrapEnvelope(raw);
  if (!payload) return [];

  const collected: CurrencyBalance[] = [];

  if (Array.isArray(payload)) {
    for (const item of payload) {
      if (!isRecord(item)) continue;
      const parsed = parseBalanceEntry(item);
      if (parsed) collected.push(parsed);
    }
    return mergeBalances(collected);
  }

  if (!isRecord(payload)) return [];

  // Shape A: { ars: {...}, usd: {...} } (IOL /broker/accounts/AR/balances)
  for (const [key, value] of Object.entries(payload)) {
    const keyCurrency = normalizeAccountCurrency(key);
    if (keyCurrency && isRecord(value)) {
      const parsed = parseBalanceEntry(value, keyCurrency);
      if (parsed) collected.push(parsed);
    }
  }
  if (collected.length > 0) {
    return mergeBalances(collected);
  }

  // Shape B: { cuentas: [...] } / { balances: [...] } / { accounts: [...] }
  for (const listKey of ["cuentas", "balances", "accounts", "items"]) {
    const list = payload[listKey];
    if (Array.isArray(list)) {
      for (const item of list) {
        if (!isRecord(item)) continue;
        const parsed = parseBalanceEntry(item);
        if (parsed) collected.push(parsed);
      }
      if (collected.length > 0) {
        return mergeBalances(collected);
      }
    }
  }

  // Fallback: single balance object
  const single = parseBalanceEntry(payload);
  if (single) {
    return [single];
  }

  return [];
}

function parseHolding(
  rawItem: JsonRecord,
  portfolioTotalFromTop: number | undefined,
  portfolioCurrency: AccountCurrency,
): PortfolioHolding | null {
  const instrument = isRecord(rawItem.instrument)
    ? rawItem.instrument
    : isRecord(rawItem.titulo)
      ? rawItem.titulo
      : undefined;

  const ticker = asStr(
    instrument?.symbol ??
      instrument?.simbolo ??
      instrument?.ticker ??
      rawItem.symbol ??
      rawItem.simbolo ??
      rawItem.ticker,
  );
  if (!ticker) return null;

  const name =
    asStr(
      instrument?.name ??
        instrument?.descripcion ??
        instrument?.description ??
        rawItem.name ??
        rawItem.descripcion ??
        rawItem.description,
    ) ?? ticker;

  const assetClass = asStr(
    instrument?.asset_class ??
      instrument?.type ??
      instrument?.tipo ??
      rawItem.asset_class ??
      rawItem.tipo,
  );

  const currency = normalizeDisplayCurrency(
    instrument?.currency ?? instrument?.moneda ?? rawItem.currency ?? rawItem.moneda,
    portfolioCurrency,
  );

  const quantity =
    asNum(rawItem.quantity) ??
    asNum(rawItem.cantidad) ??
    asNum(rawItem.nominales) ??
    0;

  const costBasis = isRecord(rawItem.cost_basis) ? rawItem.cost_basis : undefined;
  const profitLoss = isRecord(rawItem.profit_loss) ? rawItem.profit_loss : undefined;
  const marketValueObj = isRecord(rawItem.market_value) ? rawItem.market_value : undefined;

  const weightPct =
    asNum(rawItem.portfolio_weight_percent) ??
    asNum(rawItem.weight_pct) ??
    asNum(rawItem.participacion);

  const unrealizedPl =
    asNum(profitLoss?.unrealized_pl) ??
    asNum(rawItem.unrealized_pl) ??
    asNum(rawItem.gananciaDinero);

  const unrealizedPlPct =
    asNum(profitLoss?.unrealized_pl_percent) ??
    asNum(rawItem.unrealized_pl_percent) ??
    asNum(rawItem.gananciaPorcentaje);

  // Strict precedence for marketValue (handles bonds quoted per 100 nominals):
  // 1. Explicit total valuation field
  let marketValue =
    asNum(rawItem.valuation) ??
    asNum(rawItem.valorizado) ??
    asNum(rawItem.total_value) ??
    asNum(rawItem.total_market_value) ??
    (typeof rawItem.market_value === "number" || typeof rawItem.market_value === "string"
      ? asNum(rawItem.market_value)
      : undefined) ??
    asNum(marketValueObj?.total_value) ??
    asNum(marketValueObj?.valuation) ??
    asNum(marketValueObj?.amount);

  // 2. cost_basis.total_cost + profit_loss.unrealized_pl
  if (marketValue === undefined) {
    const totalCost = asNum(costBasis?.total_cost);
    if (totalCost !== undefined && unrealizedPl !== undefined) {
      marketValue = totalCost + unrealizedPl;
    }
  }

  // 3. portfolio total_market_value * (portfolio_weight_percent / 100)
  if (
    marketValue === undefined &&
    portfolioTotalFromTop !== undefined &&
    portfolioTotalFromTop > 0 &&
    weightPct !== undefined &&
    weightPct > 0
  ) {
    marketValue = portfolioTotalFromTop * (weightPct / 100);
  }

  // 4. Fallback: quantity * current_price
  if (marketValue === undefined) {
    const currentPrice =
      asNum(marketValueObj?.current_price) ??
      asNum(rawItem.current_price) ??
      asNum(rawItem.ultimoPrecio) ??
      0;
    marketValue = quantity * currentPrice;
  }

  return {
    ticker,
    name,
    ...(assetClass ? { assetClass } : {}),
    currency,
    quantity,
    marketValue,
    ...(weightPct !== undefined ? { weightPct } : {}),
    ...(unrealizedPl !== undefined ? { unrealizedPl } : {}),
    ...(unrealizedPlPct !== undefined ? { unrealizedPlPct } : {}),
  };
}

export function normalizePortfolio(raw: unknown): {
  portfolioTotal?: number;
  portfolioCurrency: AccountCurrency;
  holdingsCount: number;
  holdings: PortfolioHolding[];
} {
  const payload = unwrapEnvelope(raw);
  if (!payload) {
    return {
      portfolioCurrency: "ARS",
      holdingsCount: 0,
      holdings: [],
    };
  }

  let portfolioCurrency: AccountCurrency = "ARS";
  let topTotal: number | undefined;
  let topCount: number | undefined;
  let rawPositions: unknown[] = [];

  if (Array.isArray(payload)) {
    rawPositions = payload;
  } else if (isRecord(payload)) {
    portfolioCurrency =
      normalizeAccountCurrency(
        payload.currency ?? payload.moneda ?? payload.valuation_currency,
      ) ?? "ARS";
    topTotal =
      asNum(payload.total_market_value) ??
      asNum(payload.valorizadoTotal) ??
      asNum(payload.total);
    const rawCount = asNum(payload.positions_count) ?? asNum(payload.count);
    if (rawCount !== undefined && Number.isInteger(rawCount) && rawCount >= 0) {
      topCount = rawCount;
    }

    for (const listKey of ["positions", "activos", "holdings", "posiciones", "items"]) {
      if (Array.isArray(payload[listKey])) {
        rawPositions = payload[listKey] as unknown[];
        break;
      }
    }
  }

  const parsedHoldings = rawPositions
    .filter(isRecord)
    .map((item) => parseHolding(item, topTotal, portfolioCurrency))
    .filter((item): item is PortfolioHolding => item !== null)
    .sort((a, b) => b.marketValue - a.marketValue);

  const portfolioTotal =
    topTotal !== undefined
      ? topTotal
      : parsedHoldings.length > 0
        ? parsedHoldings.reduce((acc, item) => acc + item.marketValue, 0)
        : undefined;

  const holdings = parsedHoldings.map((item) => {
    if (item.weightPct === undefined && portfolioTotal !== undefined && portfolioTotal > 0) {
      return {
        ...item,
        weightPct: (item.marketValue / portfolioTotal) * 100,
      };
    }
    return item;
  });

  const holdingsCount = topCount ?? holdings.length;

  return {
    ...(portfolioTotal !== undefined ? { portfolioTotal } : {}),
    portfolioCurrency,
    holdingsCount,
    holdings,
  };
}
