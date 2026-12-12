import { NextResponse, type NextRequest } from "next/server";
import { isPlainObject, parseInstrument } from "@/server/api/simulate";
import { getAppBaseUrl, isSecureUrl } from "@/server/auth/iol-oauth";
import { writeSessionCookies } from "@/server/auth/session";
import { getValidSessionFromRequest, McpAuthRequiredError } from "@/server/mcp/client";
import { acceptDdjjAndResimulateWithMcp } from "@/server/mcp/orders";
import { McpAuthorizationError } from "@/server/mcp/policy";
import type { AcceptDdjjRequest } from "@/types/orders";

function bad(message: string) {
  return NextResponse.json({ ok: false, error: message }, { status: 400 });
}

/**
 * POST /api/ddjj/accept
 * Registra la aceptación explícita de una DDJJ / Reglamento del Fondo en IOL
 * y vuelve a simular/validar la orden para emitir el validation_id actualizado.
 */
export async function handleAcceptDdjj(request: NextRequest) {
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
    return fail("Se requiere confirmación explícita del usuario para aceptar la DDJJ.");
  }

  const instrument = parseInstrument(body.instrument);
  if (!instrument) {
    return fail("instrument inválido o incompleto");
  }

  const amount = body.amount;
  if (typeof amount !== "number" || !Number.isFinite(amount) || amount <= 0) {
    return fail("amount debe ser un número > 0");
  }

  const { acceptToken, acceptArgs } = body;
  if (typeof acceptToken !== "string" || acceptToken.trim().length === 0) {
    return fail("acceptToken es obligatorio");
  }
  if (!isPlainObject(acceptArgs)) {
    return fail("acceptArgs debe ser un objeto");
  }

  const reqPayload: AcceptDdjjRequest = {
    instrument,
    amount,
    acceptToken: acceptToken.trim(),
    confirmed: true,
    acceptArgs,
  };

  try {
    const accepted = await acceptDdjjAndResimulateWithMcp(
      activeSession,
      reqPayload,
    );
    if (accepted.updatedSession) {
      activeSession = accepted.updatedSession;
      sessionRefreshed = true;
    }
    return respond(NextResponse.json(accepted.response, { status: 200 }));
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
    console.error("[ddjj/accept] error aceptando DDJJ en el MCP:", err);
    return respond(
      NextResponse.json(
        {
          ok: false,
          error: message || "No se pudo aceptar la DDJJ en el MCP de IOL",
        },
        { status: 502 },
      ),
    );
  }
}
