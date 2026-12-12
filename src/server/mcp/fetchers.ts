// src/server/mcp/fetchers.ts
//
// Llama al MCP de IOL (solo datos de mercado) y transforma las respuestas en Instrument[].
// Todas las tasas salen en decimal (0.28 = 28%). La caución, que el MCP informa en %, se
// divide por 100 acá. Nada de datos personales (get_balance / get_portfolio / get_activities).

import type { IolSession } from "../../types/auth";
import type { Instrument } from "../../types/engine";
import {
  McpAuthRequiredError,
  callMcpTool,
  withMcpSession,
  type ScopedMcpToolCaller,
} from "./client";

type Currency = Instrument["currency"];

/** Llama a una herramienta del MCP y devuelve el payload ya parseado. Se puede inyectar un mock en tests. */
export type McpCaller = (tool: string, args: Record<string, unknown>) => Promise<unknown>;

interface ToolCallResult {
  isError?: boolean;
  structuredContent?: unknown;
  content?: Array<{ type: string; text?: string }>;
}

function unwrapToolResult(tool: string, result: ToolCallResult): unknown {
  if (result.isError) throw new Error(`MCP ${tool} devolvió error: ${JSON.stringify(result.content)}`);
  if (result.structuredContent !== undefined) return result.structuredContent;
  const text = result.content?.find((c) => c.type === "text")?.text;
  if (text === undefined) throw new Error(`MCP ${tool}: respuesta sin contenido de texto`);
  try {
    return JSON.parse(text) as unknown;
  } catch (err) {
    const reason = err instanceof Error ? err.message : String(err);
    throw new Error(`MCP ${tool}: JSON inválido (${reason}): ${text.slice(0, 200)}`);
  }
}

/**
 * Adapta `callMcpTool` para llamadas individuales fuera de `withMcpSession`.
 */
function sessionCaller(session: IolSession): McpCaller {
  return async (tool, args) => {
    const { result } = await callMcpTool<ToolCallResult>(session, tool, args);
    return unwrapToolResult(tool, result);
  };
}

/**
 * Adapta una sesión MCP compartida (`withMcpSession`) a la firma `McpCaller`.
 */
function scopedCaller(call: ScopedMcpToolCaller): McpCaller {
  return async (tool, args) => {
    const result = await call<ToolCallResult>(tool, args);
    return unwrapToolResult(tool, result);
  };
}

export const CAUCION_MIN_AMOUNT_DEFAULT: Record<Currency, number> = { ARS: 100_000, USD: 100 };
export const FCI_LOOKBACK_DAYS = 30;
/** Cuántos días antes del objetivo (hace 30d) aceptamos una cuotaparte; cubre fines de semana/feriados. */
const FCI_PRICE_TOLERANCE_DAYS = 7;

const BOND_CURVES: Record<Currency, Array<{ curveId: string; category: Instrument["category"] }>> = {
  ARS: [
    { curveId: "ars-fija-soberana", category: "lecap" },
    { curveId: "ars-cer-soberana", category: "cer" },
  ],
  USD: [
    { curveId: "usd-ley-argentina", category: "bond_usd" },
    { curveId: "usd-ley-nueva-york", category: "bond_usd" },
  ],
};

const FCI_TYPES: Record<Currency, string[]> = {
  ARS: ["plazo_fijo_pesos", "renta_fija_pesos"],
  USD: ["renta_fija_dolares"],
};

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function num(v: unknown): number | null {
  return typeof v === "number" && Number.isFinite(v) ? v : null;
}

/** Algunas herramientas devuelven { result: [...] }; otras el objeto directo. */
function unwrapList(payload: unknown): unknown[] {
  if (Array.isArray(payload)) return payload;
  if (payload && typeof payload === "object" && Array.isArray((payload as { result?: unknown }).result)) {
    return (payload as { result: unknown[] }).result;
  }
  return [];
}

function isoDate(d: Date): string {
  return d.toISOString().slice(0, 10);
}

function addDays(d: Date, days: number): Date {
  return new Date(d.getTime() + days * 86_400_000);
}

// ---------------------------------------------------------------------------
// Bonos (curvas de rendimiento)
// ---------------------------------------------------------------------------

interface CurvePoint {
  ticker?: string;
  state?: string;
  days?: number;
  maturity_date?: string;
  dirty_price?: number | null;
  final_amount?: number | null;
  tir?: number | null;
  tem?: number | null;
  modified_duration?: number | null;
  trades?: number | null;
  cash?: number | null;
}

/**
 * Bonos de las curvas de la moneda pedida. Descarta state !== "fitted" y TIR negativa.
 * `finalAmount` queda en null cuando el MCP no lo informa (bonos con cupones).
 */
export async function fetchBonds(
  session: IolSession,
  currency: Currency,
  call: McpCaller = sessionCaller(session),
): Promise<Instrument[]> {
  const curves = await Promise.all(
    BOND_CURVES[currency].map(async ({ curveId, category }) => {
      const payload = (await call("get_yield_curve", { curve_id: curveId })) as { points?: CurvePoint[] };
      return { category, points: payload.points ?? [] };
    }),
  );

  const out: Instrument[] = [];
  for (const { category, points } of curves) {
    for (const p of points) {
      if (p.state !== "fitted") continue;
      const tir = num(p.tir);
      const dirtyPrice = num(p.dirty_price);
      const days = num(p.days);
      if (!p.ticker || tir === null || tir < 0 || dirtyPrice === null || days === null) continue;
      out.push({
        ticker: p.ticker,
        category,
        daysToMaturity: days,
        maturityDate: p.maturity_date ?? "",
        tir,
        tem: num(p.tem) ?? Math.pow(1 + tir, 30 / 365) - 1,
        dirtyPrice,
        finalAmount: num(p.final_amount),
        modifiedDuration: num(p.modified_duration) ?? 0,
        liquidityArs: num(p.cash) ?? 0,
        trades: num(p.trades) ?? 0,
        currency,
      });
    }
  }
  return out;
}

// ---------------------------------------------------------------------------
// Caución
// ---------------------------------------------------------------------------

interface CaucionRow {
  days?: number;
  due_date?: string;
  rate?: number | null; // en %, ej. 27.2; puede venir null
  min_amount?: number | null;
}

/**
 * Tasas de caución colocadora a 1-3 días. Si el MCP trae `rate: null` el instrumento igual se
 * emite, con tir/tem NaN, para que el motor lo descarte como INVALID_QUOTE.
 */
export async function fetchCaucion(
  session: IolSession,
  currency: Currency,
  call: McpCaller = sessionCaller(session),
): Promise<Instrument[]> {
  const raw = await call("get_caucion_rates", { currency });
  console.log("[DEBUG fetchCaucion] raw:", JSON.stringify(raw));
  const rows = unwrapList(raw) as CaucionRow[];
  console.log("[DEBUG fetchCaucion] rows after unwrap:", rows.length);
  const out: Instrument[] = [];
  for (const r of rows) {
    const days = num(r.days);
    if (days === null) continue;
    const rate = num(r.rate);
    const tir = rate === null ? Number.NaN : rate / 100;
    out.push({
      ticker: `CAUCION-${currency}-${days}D`,
      category: "caucion",
      daysToMaturity: days,
      maturityDate: r.due_date?.slice(0, 10) ?? "",
      tir,
      tem: (tir * 30) / 365,
      dirtyPrice: 100,
      finalAmount: null,
      modifiedDuration: days / 365,
      liquidityArs: 0,
      trades: 0,
      currency,
      minAmount: num(r.min_amount) ?? CAUCION_MIN_AMOUNT_DEFAULT[currency],
    });
  }
  return out;
}

// ---------------------------------------------------------------------------
// FCI
// ---------------------------------------------------------------------------

interface FciFund {
  description?: string;
  asset?: string;
  market?: string;
  currency?: string;
  operable?: boolean;
}

interface PriceBar {
  date?: string;
  close?: number;
}

/**
 * Fondos de renta fija / plazo fijo con rendimiento a 30 días calculado desde la cuotaparte
 * (get_price_history): tem30d = cuotaparteHoy / cuotaparte30d - 1. Los fondos sin historia
 * suficiente o con error en la consulta se omiten.
 */
export async function fetchFCI(
  session: IolSession,
  currency: Currency,
  call: McpCaller = sessionCaller(session),
  now: Date = new Date(),
): Promise<Instrument[]> {
  const lists = await Promise.all(FCI_TYPES[currency].map((t) => call("get_fci_funds", { fci_type: t })));
  const funds = (lists.flatMap(unwrapList) as FciFund[]).filter(
    (f, idx, all) => f.asset && f.operable !== false && all.findIndex((g) => g.asset === f.asset) === idx,
  );

  const target = isoDate(addDays(now, -FCI_LOOKBACK_DAYS));
  const earliestOk = isoDate(addDays(now, -FCI_LOOKBACK_DAYS - FCI_PRICE_TOLERANCE_DAYS));
  const from = isoDate(addDays(now, -FCI_LOOKBACK_DAYS - FCI_PRICE_TOLERANCE_DAYS - 3));
  const to = isoDate(now);

  const settled = await Promise.allSettled(
    funds.map(async (f): Promise<Instrument | null> => {
      const payload = (await call("get_price_history", {
        symbol: f.asset,
        market: f.market ?? "BCBA",
        from_date: from,
        to_date: to,
      })) as { bars?: PriceBar[] };
      const bars = (payload.bars ?? [])
        .filter((b): b is Required<PriceBar> => typeof b.date === "string" && typeof b.close === "number" && b.close > 0)
        .sort((a, b) => a.date.localeCompare(b.date));
      const today = bars[bars.length - 1];
      const past = [...bars].reverse().find((b) => b.date <= target && b.date >= earliestOk);
      if (!today || !past) return null;

      const tem30d = today.close / past.close - 1;
      return {
        ticker: f.asset as string,
        category: "fci",
        daysToMaturity: 0, // rescate a demanda, sin vencimiento
        maturityDate: today.date,
        tir: Math.pow(1 + tem30d, 365 / 30) - 1,
        tem: tem30d,
        dirtyPrice: today.close, // cuotaparte actual
        finalAmount: null,
        modifiedDuration: 0,
        liquidityArs: 0,
        trades: 0,
        currency: f.currency === "USD" ? "USD" : f.currency === "ARS" ? "ARS" : currency,
      };
    }),
  );

  return settled.flatMap((s) => (s.status === "fulfilled" && s.value ? [s.value] : []));
}

// ---------------------------------------------------------------------------
// Todo junto
// ---------------------------------------------------------------------------

export async function fetchAllInstrumentsWithSession(
  session: IolSession,
  currency: Currency,
  call?: McpCaller,
): Promise<{ instruments: Instrument[]; updatedSession?: IolSession }> {
  const runWithCaller = async (activeCall: McpCaller): Promise<Instrument[]> => {
    const settled = await Promise.allSettled([
      fetchBonds(session, currency, activeCall),
      fetchCaucion(session, currency, activeCall),
      fetchFCI(session, currency, activeCall),
    ]);

    const [bondsRes, caucionRes, fciRes] = settled;
    const count = (r: PromiseSettledResult<Instrument[]>) => (r.status === "fulfilled" ? r.value.length : "rejected");
    console.log("[DEBUG fetchAll]", { bonds: count(bondsRes), caucion: count(caucionRes), fci: count(fciRes) });

    const instruments: Instrument[] = [];
    let firstRejection: unknown;
    let rejectionCount = 0;

    for (const outcome of settled) {
      if (outcome.status === "fulfilled") {
        instruments.push(...outcome.value);
        continue;
      }
      if (outcome.reason instanceof McpAuthRequiredError) {
        throw outcome.reason;
      }
      rejectionCount += 1;
      if (firstRejection === undefined) {
        firstRejection = outcome.reason;
      }
      console.warn("[mcp/fetchers] error parcial:", outcome.reason);
    }

    if (rejectionCount === settled.length) {
      throw firstRejection;
    }

    return instruments;
  };

  if (call) {
    return { instruments: await runWithCaller(call) };
  }

  const { result, updatedSession } = await withMcpSession(session, (rawCall) =>
    runWithCaller(scopedCaller(rawCall)),
  );
  return { instruments: result, updatedSession };
}

export async function fetchAllInstruments(
  session: IolSession,
  currency: Currency,
  call?: McpCaller,
): Promise<Instrument[]> {
  const { instruments } = await fetchAllInstrumentsWithSession(session, currency, call);
  return instruments;
}
