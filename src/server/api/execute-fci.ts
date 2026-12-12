import { NextResponse, type NextRequest } from "next/server";
import { getAppBaseUrl, isSecureUrl } from "../auth/iol-oauth";
import { writeSessionCookies } from "../auth/session";
import { callMcpTool, getValidSessionFromRequest, McpAuthRequiredError } from "../mcp/client";
import { McpAuthorizationError } from "../mcp/policy";
import type { IolSession } from "../../types/auth";

interface ToolCallResult {
  isError?: boolean;
  structuredContent?: unknown;
  content?: Array<{ type: string; text?: string }>;
}

function unwrap(tool: string, result: ToolCallResult): Record<string, unknown> {
  if (result.isError) throw new Error(`MCP ${tool} devolvió error: ${JSON.stringify(result.content)}`);
  if (result.structuredContent !== undefined) return result.structuredContent as Record<string, unknown>;
  const text = result.content?.find((c) => c.type === "text")?.text;
  if (text === undefined) throw new Error(`MCP ${tool}: respuesta sin contenido de texto`);
  return JSON.parse(text) as Record<string, unknown>;
}

/**
 * POST /api/execute-fci
 * Body: { asset, amount, executionToken? }
 * Flujo: validate_fci_subscription -> (validation_id) -> subscribe_fci.
 * subscribe_fci sigue protegido por la Regla 7: exige un executionToken firmado tras la simulación.
 */
export async function handleExecuteFci(request: NextRequest) {
  const auth = await getValidSessionFromRequest(request);
  if (!auth) {
    return NextResponse.json(
      { ok: false, error: "Se requiere autenticación con IOL. Conectá tu cuenta primero." },
      { status: 401 },
    );
  }
  let activeSession: IolSession = auth.session;
  let sessionRefreshed = auth.refreshed;

  const respond = (res: NextResponse): NextResponse => {
    if (sessionRefreshed) {
      writeSessionCookies(res, activeSession, isSecureUrl(getAppBaseUrl(request)));
    }
    return res;
  };
  const json = (body: unknown, status = 200) => respond(NextResponse.json(body, { status }));

  let body: Record<string, unknown>;
  try {
    const parsed: unknown = await request.json();
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
      return json({ ok: false, error: "Body inválido" }, 400);
    }
    body = parsed as Record<string, unknown>;
  } catch {
    return json({ ok: false, error: "Body no es JSON válido" }, 400);
  }

  const { asset, amount, executionToken } = body;
  if (typeof asset !== "string" || asset.trim() === "") {
    return json({ ok: false, error: "asset debe ser un string no vacío" }, 400);
  }
  if (typeof amount !== "number" || !Number.isFinite(amount) || amount <= 0) {
    return json({ ok: false, error: "amount debe ser un número > 0" }, 400);
  }
  if (executionToken !== undefined && typeof executionToken !== "string") {
    return json({ ok: false, error: "executionToken debe ser string" }, 400);
  }

  const call = async (tool: string, args: Record<string, unknown>, authOptions?: Parameters<typeof callMcpTool>[3]) => {
    const { result, updatedSession } = await callMcpTool<ToolCallResult>(activeSession, tool, args, authOptions);
    if (updatedSession) {
      activeSession = updatedSession;
      sessionRefreshed = true;
    }
    return unwrap(tool, result);
  };

  try {
    const validation = await call("validate_fci_subscription", { asset, amount });

    if (typeof validation.confirmation_url === "string" && validation.confirmation_url) {
      return json({ ok: true, needsConfirmation: true, url: validation.confirmation_url });
    }
    if (validation.requires_ddjj) {
      return json({ ok: false, error: "Requiere aceptar DDJJ del fondo" });
    }

    const validationId = validation.validation_id;
    if (typeof validationId !== "string" || validationId === "") {
      return json({ ok: false, error: "La validación no devolvió validation_id", detail: validation }, 422);
    }

    const result = await call(
      "subscribe_fci",
      { validation_id: validationId, asset, amount },
      { executionToken, ticker: asset, amount },
    );
    return json(result);
  } catch (err) {
    if (err instanceof McpAuthRequiredError) {
      return NextResponse.json({ ok: false, error: err.message }, { status: 401 });
    }
    if (err instanceof McpAuthorizationError) {
      return json({ ok: false, error: err.message, code: err.code }, err.status);
    }
    console.error("[execute-fci] error", err);
    return json(
      {
        ok: false,
        error: "No se pudo ejecutar la suscripción al FCI",
        ...(process.env.NODE_ENV !== "production"
          ? { detail: err instanceof Error ? err.message : String(err) }
          : {}),
      },
      502,
    );
  }
}
