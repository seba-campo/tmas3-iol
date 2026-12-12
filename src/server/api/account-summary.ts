import { NextResponse, type NextRequest } from "next/server";
import { getAppBaseUrl, isSecureUrl } from "../auth/iol-oauth";
import { writeSessionCookies } from "../auth/session";
import {
  fetchAccountSummaryFromApi,
  IolApiCredentialsMissingError,
  IolApiError,
} from "../iol-api/account";
import { getValidSessionFromRequest } from "../mcp/client";

const NO_STORE_HEADERS = {
  "Cache-Control": "no-store",
} as const;

/**
 * GET /api/account/summary
 * Devuelve el resumen de saldos y tenencias del usuario autenticado desde la API REST de IOL.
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

  const respond = (res: NextResponse): NextResponse => {
    res.headers.set("Cache-Control", "no-store");
    if (auth.refreshed) {
      writeSessionCookies(
        res,
        auth.session,
        isSecureUrl(getAppBaseUrl(request)),
      );
    }
    return res;
  };

  try {
    const summary = await fetchAccountSummaryFromApi(auth.session);
    return respond(NextResponse.json(summary, { status: 200 }));
  } catch (err) {
    if (err instanceof IolApiCredentialsMissingError) {
      return respond(
        NextResponse.json(
          { ok: false, error: err.message },
          { status: 503 },
        ),
      );
    }

    if (err instanceof IolApiError) {
      console.error("[account/summary] error de la API REST de IOL:", err.status, err.message);
    } else {
      console.error("[account/summary] error consultando la API REST de IOL:", err);
    }

    return respond(
      NextResponse.json(
        {
          ok: false,
          error: "No se pudo consultar el resumen de tu cuenta en la API de IOL.",
          ...(process.env.NODE_ENV !== "production"
            ? { detail: err instanceof Error ? err.message : String(err) }
            : {}),
        },
        { status: 502 },
      ),
    );
  }
}
