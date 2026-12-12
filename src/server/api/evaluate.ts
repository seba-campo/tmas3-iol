import { NextResponse, type NextRequest } from "next/server";
import { getAppBaseUrl, isSecureUrl } from "../auth/iol-oauth";
import { writeSessionCookies } from "../auth/session";
import { evaluate, filterInstruments } from "../engine";
import { getValidSessionFromRequest, McpAuthRequiredError } from "../mcp/client";
import { fetchAllInstrumentsWithSession } from "../mcp/fetchers";
import { estimateCostsForInstruments } from "../mcp/orders";
import type { EngineInput, EngineResult, RiskProfile } from "../../types/engine";

const PROFILES: readonly RiskProfile[] = ["conservative", "moderate", "aggressive"];

function bad(message: string) {
  return NextResponse.json({ ok: false, error: message }, { status: 400 });
}

/**
 * POST /api/evaluate
 * Body: { amount, horizonDays, currency: "ARS"|"USD", profile }
 * Responde con el EngineResult. Si ningún instrumento es viable → 422 con la lista de descartados.
 */
export async function handleEvaluate(request: NextRequest) {
  const auth = await getValidSessionFromRequest(request);
  if (!auth) {
    return NextResponse.json(
      { ok: false, error: "Se requiere autenticación con IOL. Conectá tu cuenta primero." },
      { status: 401 },
    );
  }
  let activeSession = auth.session;
  let sessionRefreshed = auth.refreshed;

  // Si el token se renovó, hay que guardar la sesión nueva en las cookies de la respuesta.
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
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) return fail("Body inválido");
    body = parsed as Record<string, unknown>;
  } catch {
    return fail("Body no es JSON válido");
  }

  const { amount, horizonDays, currency, profile } = body;
  if (typeof amount !== "number" || !Number.isFinite(amount) || amount <= 0) return fail("amount debe ser un número > 0");
  if (typeof horizonDays !== "number" || !Number.isInteger(horizonDays) || horizonDays <= 0) {
    return fail("horizonDays debe ser un entero > 0");
  }
  if (currency !== "ARS" && currency !== "USD") return fail('currency debe ser "ARS" o "USD"');
  if (typeof profile !== "string" || !PROFILES.includes(profile as RiskProfile)) {
    return fail("profile debe ser conservative, moderate o aggressive");
  }

  let instruments;
  try {
    const fetched = await fetchAllInstrumentsWithSession(activeSession, currency);
    instruments = fetched.instruments;
    if (fetched.updatedSession) {
      activeSession = fetched.updatedSession;
      sessionRefreshed = true;
    }
  } catch (err) {
    if (err instanceof McpAuthRequiredError) {
      return NextResponse.json({ ok: false, error: err.message }, { status: 401 });
    }
    console.error("[evaluate] error consultando el MCP", err);
    return respond(
      NextResponse.json(
        {
          ok: false,
          error: "No se pudo consultar el MCP de IOL",
          ...(process.env.NODE_ENV !== "production"
            ? { detail: err instanceof Error ? err.message : String(err) }
            : {}),
        },
        { status: 502 },
      ),
    );
  }

  const input: EngineInput = {
    amountArs: amount,
    currency,
    horizonDays,
    profile: profile as RiskProfile,
    instruments,
  };

  let engineResult: EngineResult;
  try {
    engineResult = evaluate(input);
  } catch {
    // evaluate lanza cuando todos los instrumentos se descartan (docs/reglas-motor.md §8, punto 14).
    return respond(
      NextResponse.json(
        {
          ok: false,
          error: "No hay instrumentos viables para los parámetros dados",
          discarded: filterInstruments(input).discarded,
        },
        { status: 422 },
      ),
    );
  }

  try {
    const candidates = [engineResult.recommended, ...engineResult.alternatives];
    const { costsByTicker, updatedSession } = await estimateCostsForInstruments(
      activeSession,
      candidates.map((c) => c.instrument),
      amount,
    );
    if (updatedSession) {
      activeSession = updatedSession;
      sessionRefreshed = true;
    }

    const withCosts = (item: EngineResult["recommended"]) => {
      const estimatedCosts = costsByTicker.get(item.instrument.ticker);
      return estimatedCosts ? { ...item, estimatedCosts } : item;
    };

    engineResult = {
      ...engineResult,
      recommended: withCosts(engineResult.recommended),
      alternatives: engineResult.alternatives.map(withCosts),
    };
  } catch (err) {
    if (err instanceof McpAuthRequiredError) {
      return NextResponse.json({ ok: false, error: err.message }, { status: 401 });
    }
    console.warn("[evaluate] no se pudieron estimar costos MCP:", err);
  }

  return respond(NextResponse.json(engineResult, { status: 200 }));
}
