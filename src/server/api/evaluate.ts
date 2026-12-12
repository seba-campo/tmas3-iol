import { NextResponse } from "next/server";
import { evaluate, filterInstruments } from "../engine";
import { fetchAllInstruments } from "../mcp/fetchers";
import type { EngineInput, RiskProfile } from "../../types/engine";

/** Supuesto de UI (slider) cuando el cliente no manda `expectedMonthlyInflationPct`. */
export const DEFAULT_MONTHLY_INFLATION_PCT = 3.5;

const PROFILES: readonly RiskProfile[] = ["conservative", "moderate", "aggressive"];

function bad(message: string) {
  return NextResponse.json({ ok: false, error: message }, { status: 400 });
}

/**
 * POST /api/evaluate
 * Body: { amount, horizonDays, currency: "ARS"|"USD", profile, expectedMonthlyInflationPct? }
 * Responde con el EngineResult. Si ningún instrumento es viable → 422 con la lista de descartados.
 */
export async function handleEvaluate(request: Request) {
  let body: Record<string, unknown>;
  try {
    const parsed: unknown = await request.json();
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) return bad("Body inválido");
    body = parsed as Record<string, unknown>;
  } catch {
    return bad("Body no es JSON válido");
  }

  const { amount, horizonDays, currency, profile } = body;
  if (typeof amount !== "number" || !Number.isFinite(amount) || amount <= 0) return bad("amount debe ser un número > 0");
  if (typeof horizonDays !== "number" || !Number.isInteger(horizonDays) || horizonDays <= 0) {
    return bad("horizonDays debe ser un entero > 0");
  }
  if (currency !== "ARS" && currency !== "USD") return bad('currency debe ser "ARS" o "USD"');
  if (typeof profile !== "string" || !PROFILES.includes(profile as RiskProfile)) {
    return bad("profile debe ser conservative, moderate o aggressive");
  }
  const inflation = body.expectedMonthlyInflationPct ?? DEFAULT_MONTHLY_INFLATION_PCT;
  if (typeof inflation !== "number" || !Number.isFinite(inflation)) {
    return bad("expectedMonthlyInflationPct debe ser un número");
  }

  let instruments;
  try {
    instruments = await fetchAllInstruments(currency);
  } catch (err) {
    console.error("[evaluate] error consultando el MCP", err);
    return NextResponse.json({ ok: false, error: "No se pudo consultar el MCP de IOL" }, { status: 502 });
  }

  const input: EngineInput = {
    amountArs: amount,
    currency,
    horizonDays,
    profile: profile as RiskProfile,
    instruments,
    assumptions: { expectedMonthlyInflationPct: inflation },
  };

  try {
    return NextResponse.json(evaluate(input), { status: 200 });
  } catch {
    // evaluate lanza cuando todos los instrumentos se descartan (docs/reglas-motor.md §8, punto 14).
    return NextResponse.json(
      {
        ok: false,
        error: "No hay instrumentos viables para los parámetros dados",
        discarded: filterInstruments(input).discarded,
      },
      { status: 422 },
    );
  }
}
