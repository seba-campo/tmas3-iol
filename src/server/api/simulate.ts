import { NextResponse, type NextRequest } from "next/server";
import { getAppBaseUrl, isSecureUrl } from "@/server/auth/iol-oauth";
import { writeSessionCookies } from "@/server/auth/session";
import { getValidSessionFromRequest, McpAuthRequiredError } from "@/server/mcp/client";
import { simulateOrderWithMcp } from "@/server/mcp/orders";
import { McpAuthorizationError } from "@/server/mcp/policy";
import type { Instrument } from "@/types/engine";

const VALID_CATEGORIES = new Set<Instrument["category"]>([
  "lecap",
  "cer",
  "caucion",
  "fci",
  "bond_usd",
]);

function bad(message: string) {
  return NextResponse.json({ ok: false, error: message }, { status: 400 });
}

export function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function parseInstrument(raw: unknown): Instrument | null {
  if (!isPlainObject(raw)) return null;
  const {
    ticker,
    category,
    daysToMaturity,
    maturityDate,
    tir,
    tem,
    dirtyPrice,
    finalAmount,
    modifiedDuration,
    liquidityArs,
    trades,
    currency,
    minAmount,
  } = raw;

  if (typeof ticker !== "string" || ticker.trim().length === 0) return null;
  if (
    typeof category !== "string" ||
    !VALID_CATEGORIES.has(category as Instrument["category"])
  ) {
    return null;
  }
  if (currency !== "ARS" && currency !== "USD") return null;
  if (typeof daysToMaturity !== "number" || !Number.isFinite(daysToMaturity)) {
    return null;
  }
  if (typeof tir !== "number" || !Number.isFinite(tir)) return null;
  if (typeof dirtyPrice !== "number" || !Number.isFinite(dirtyPrice)) {
    return null;
  }

  return {
    ticker: ticker.trim(),
    category: category as Instrument["category"],
    daysToMaturity,
    maturityDate: typeof maturityDate === "string" ? maturityDate : "",
    tir,
    tem: typeof tem === "number" && Number.isFinite(tem) ? tem : 0,
    dirtyPrice,
    finalAmount:
      typeof finalAmount === "number" && Number.isFinite(finalAmount)
        ? finalAmount
        : null,
    modifiedDuration:
      typeof modifiedDuration === "number" && Number.isFinite(modifiedDuration)
        ? modifiedDuration
        : 0,
    liquidityArs:
      typeof liquidityArs === "number" && Number.isFinite(liquidityArs)
        ? liquidityArs
        : 0,
    trades: typeof trades === "number" && Number.isFinite(trades) ? trades : 0,
    currency,
    minAmount:
      typeof minAmount === "number" && Number.isFinite(minAmount)
        ? minAmount
        : undefined,
  };
}

/**
 * POST /api/simulate
 * Body: { instrument: Instrument, amount: number }
 * Simula y valida la operación en el MCP de IOL sin ejecutarla y emite un token firmado de confirmación.
 */
export async function handleSimulate(request: NextRequest) {
  const auth = await getValidSessionFromRequest(request);
  if (!auth) {
    return NextResponse.json(
      {
        ok: false,
        error: "Se requiere autenticación con IOL. Conectá tu cuenta primero.",
      },
      { status: 401 },
    );
  }

  let activeSession = auth.session;
  let sessionRefreshed = auth.refreshed;

  const respond = (res: NextResponse): NextResponse => {
    if (sessionRefreshed) {
      writeSessionCookies(res, activeSession, isSecureUrl(getAppBaseUrl(request)));
    }
    return res;
  };
  const fail = (message: string) => respond(bad(message));

  let body: Record<string, unknown>;
  try {
    const parsed: unknown = await request.json();
    if (!isPlainObject(parsed)) return fail("Body inválido");
    body = parsed;
  } catch {
    return fail("Body no es JSON válido");
  }

  const amount = body.amount;
  if (typeof amount !== "number" || !Number.isFinite(amount) || amount <= 0) {
    return fail("amount debe ser un número > 0");
  }

  const instrument = parseInstrument(body.instrument);
  if (!instrument) {
    return fail("instrument inválido o incompleto");
  }

  try {
    const simulated = await simulateOrderWithMcp(
      activeSession,
      instrument,
      amount,
    );
    if (simulated.updatedSession) {
      activeSession = simulated.updatedSession;
      sessionRefreshed = true;
    }
    return respond(NextResponse.json(simulated.response, { status: 200 }));
  } catch (err) {
    if (err instanceof McpAuthRequiredError) {
      return NextResponse.json({ ok: false, error: err.message }, { status: 401 });
    }
    if (err instanceof McpAuthorizationError) {
      return respond(
        NextResponse.json(
          { ok: false, code: err.code, error: err.message },
          { status: err.status },
        ),
      );
    }
    const detail = err instanceof Error ? err.message : String(err);
    console.error("[simulate] error simulando en el MCP:", err);
    return respond(
      NextResponse.json(
        {
          ok: false,
          error: detail || "No se pudo simular la operación en el MCP de IOL",
        },
        { status: 502 },
      ),
    );
  }
}
