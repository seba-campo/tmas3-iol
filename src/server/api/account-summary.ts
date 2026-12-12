import { NextResponse, type NextRequest } from "next/server";
import { getAppBaseUrl, isSecureUrl } from "../auth/iol-oauth";
import { writeSessionCookies } from "../auth/session";
import { fetchAccountSummaryWithSession } from "../mcp/account";
import {
  getValidSessionFromRequest,
  McpAuthRequiredError,
} from "../mcp/client";

const NO_STORE_HEADERS = {
  "Cache-Control": "no-store",
} as const;

/**
 * GET /api/account/summary
 * Devuelve el resumen de saldos y tenencias del usuario autenticado desde el MCP de IOL.
 */
export async function handleAccountSummary(request: NextRequest) {
  const auth = await getValidSessionFromRequest(request);
  if (!auth) {
    return NextResponse.json(
      {
        ok: false,
        error: "Se requiere autenticación con IOL. Conectá tu cuenta primero.",
      },
      { status: 401, headers: NO_STORE_HEADERS },
    );
  }

  let activeSession = auth.session;
  let sessionRefreshed = auth.refreshed;

  const respond = (res: NextResponse): NextResponse => {
    res.headers.set("Cache-Control", "no-store");
    if (sessionRefreshed) {
      writeSessionCookies(
        res,
        activeSession,
        isSecureUrl(getAppBaseUrl(request)),
      );
    }
    return res;
  };

  try {
    const fetched = await fetchAccountSummaryWithSession(activeSession);
    if (fetched.updatedSession) {
      activeSession = fetched.updatedSession;
      sessionRefreshed = true;
    }
    return respond(NextResponse.json(fetched.summary, { status: 200 }));
  } catch (err) {
    if (err instanceof McpAuthRequiredError) {
      return NextResponse.json(
        { ok: false, error: err.message },
        { status: 401, headers: NO_STORE_HEADERS },
      );
    }

    console.error("[account/summary] error consultando el MCP", err);
    return respond(
      NextResponse.json(
        {
          ok: false,
          error: "No se pudo consultar el resumen de tu cuenta en IOL.",
          ...(process.env.NODE_ENV !== "production"
            ? { detail: err instanceof Error ? err.message : String(err) }
            : {}),
        },
        { status: 502 },
      ),
    );
  }
}
