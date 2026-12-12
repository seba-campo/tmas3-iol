import { NextResponse, type NextRequest } from "next/server";
import { getAppBaseUrl, isSecureUrl } from "@/server/auth/iol-oauth";
import { writeSessionCookies } from "@/server/auth/session";
import { getValidSessionFromRequest, McpAuthRequiredError } from "@/server/mcp/client";
import { executeOrderWithMcp } from "@/server/mcp/orders";
import { McpAuthorizationError } from "@/server/mcp/policy";
import type { ExecutionToolName } from "@/types/auth";
import type { ExecuteOrderRequest } from "@/types/orders";

const ORDER_EXECUTION_TOOLS = new Set<string>([
  "place_order",
  "place_caucion",
  "subscribe_fci",
]);

function bad(message: string) {
  return NextResponse.json({ ok: false, error: message }, { status: 400 });
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * POST /api/execute
 * Ejecuta la orden en el MCP de IOL solo tras simulación previa, token firmado y confirmación explícita.
 */
export async function handleExecute(request: NextRequest) {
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

  if (body.confirmed !== true) {
    return fail("Se requiere confirmación explícita del usuario para ejecutar.");
  }

  const { tool, ticker, amount, currency, executionToken, executionArgs } = body;
  if (typeof tool !== "string" || !ORDER_EXECUTION_TOOLS.has(tool)) {
    return fail("tool debe ser place_order, place_caucion o subscribe_fci");
  }
  if (typeof ticker !== "string" || ticker.trim().length === 0) {
    return fail("ticker inválido");
  }
  if (typeof amount !== "number" || !Number.isFinite(amount) || amount <= 0) {
    return fail("amount debe ser un número > 0");
  }
  if (currency !== "ARS" && currency !== "USD") {
    return fail('currency debe ser "ARS" o "USD"');
  }
  if (typeof executionToken !== "string" || executionToken.trim().length === 0) {
    return fail("executionToken es obligatorio");
  }
  if (!isPlainObject(executionArgs)) {
    return fail("executionArgs debe ser un objeto");
  }

  const executeReq: ExecuteOrderRequest = {
    tool: tool as ExecutionToolName,
    ticker: ticker.trim(),
    amount,
    currency,
    executionToken: executionToken.trim(),
    confirmed: true,
    executionArgs,
  };

  try {
    const executed = await executeOrderWithMcp(activeSession, executeReq);
    if (executed.updatedSession) {
      activeSession = executed.updatedSession;
      sessionRefreshed = true;
    }
    return respond(NextResponse.json(executed.response, { status: 200 }));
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
    const message = err instanceof Error ? err.message : String(err);
    console.error("[execute] error ejecutando orden en el MCP:", err);
    return respond(
      NextResponse.json(
        {
          ok: false,
          error: message || "No se pudo ejecutar la orden en el MCP de IOL",
        },
        { status: 502 },
      ),
    );
  }
}
