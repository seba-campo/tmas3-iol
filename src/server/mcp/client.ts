import crypto from "node:crypto";
import type { NextRequest } from "next/server";
import {
  discoverOAuthMetadata,
  getIolMcpBaseUrl,
  refreshAccessToken,
} from "@/server/auth/iol-oauth";
import { readSessionFromCookies } from "@/server/auth/session";
import {
  assertToolAuthorized,
  getToolPolicy,
  type ToolAuthorizationOptions,
} from "@/server/mcp/policy";
import type { IolSession } from "@/types/auth";

const REFRESH_LEEWAY_MS = 60 * 1000;

export class McpAuthRequiredError extends Error {
  public readonly status = 401;

  constructor(message = "Se requiere autenticación con IOL.") {
    super(message);
    this.name = "McpAuthRequiredError";
  }
}

interface JsonRpcResponse<T> {
  jsonrpc?: string;
  id?: string | number | null;
  result?: T;
  error?: {
    code?: number;
    message?: string;
    data?: unknown;
  };
}

export interface McpToolDefinition {
  name: string;
  description?: string;
  inputSchema?: unknown;
}

export async function getValidSessionFromRequest(
  req: NextRequest,
): Promise<{ session: IolSession; refreshed: boolean } | null> {
  const session = readSessionFromCookies(req.cookies);
  if (!session) {
    return null;
  }

  const needsRefresh =
    session.tokens.expiresAt - Date.now() <= REFRESH_LEEWAY_MS;
  if (!needsRefresh) {
    return { session, refreshed: false };
  }

  if (!session.tokens.refreshToken) {
    return null;
  }

  try {
    const metadata = await discoverOAuthMetadata();
    const refreshedTokens = await refreshAccessToken({
      metadata,
      clientId: session.clientId,
      refreshToken: session.tokens.refreshToken,
    });
    return {
      session: {
        ...session,
        tokens: refreshedTokens,
      },
      refreshed: true,
    };
  } catch {
    return null;
  }
}

function parseMcpPayload<T>(rawText: string, contentType: string): T {
  let jsonText = rawText.trim();

  if (contentType.includes("text/event-stream") || jsonText.startsWith("event:") || jsonText.startsWith("data:")) {
    const dataLines = jsonText
      .split(/\r?\n/)
      .filter((line) => line.startsWith("data:"))
      .map((line) => line.slice("data:".length).trim())
      .filter((line) => line.length > 0 && line !== "[DONE]");

    const lastFrame = dataLines[dataLines.length - 1];
    if (!lastFrame) {
      throw new Error("Respuesta SSE vacía desde el servidor MCP de IOL.");
    }
    jsonText = lastFrame;
  }

  const parsed = JSON.parse(jsonText) as JsonRpcResponse<T>;
  if (parsed.error) {
    throw new Error(
      parsed.error.message ||
        `Error JSON-RPC del MCP (${parsed.error.code ?? "desconocido"})`,
    );
  }
  if (parsed.result === undefined) {
    throw new Error("Respuesta JSON-RPC del MCP sin campo result.");
  }
  return parsed.result;
}

async function sendMcpRpc<T>(
  session: IolSession,
  method: string,
  params: Record<string, unknown>,
): Promise<{ result: T; updatedSession?: IolSession }> {
  const endpoint = `${getIolMcpBaseUrl()}/mcp`;
  const rpcBody = JSON.stringify({
    jsonrpc: "2.0",
    id: crypto.randomUUID(),
    method,
    params,
  });

  const doPost = (accessToken: string) =>
    fetch(endpoint, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json",
        Accept: "application/json, text/event-stream",
      },
      body: rpcBody,
      cache: "no-store",
    });

  let activeSession = session;
  let updatedSession: IolSession | undefined;
  let res = await doPost(activeSession.tokens.accessToken);

  if (res.status === 401 && activeSession.tokens.refreshToken) {
    const metadata = await discoverOAuthMetadata();
    const refreshedTokens = await refreshAccessToken({
      metadata,
      clientId: activeSession.clientId,
      refreshToken: activeSession.tokens.refreshToken,
    });
    activeSession = {
      ...activeSession,
      tokens: refreshedTokens,
    };
    updatedSession = activeSession;
    res = await doPost(activeSession.tokens.accessToken);
  }

  if (res.status === 401) {
    throw new McpAuthRequiredError(
      "La sesión de IOL expiró o fue revocada. Volvé a conectar tu cuenta.",
    );
  }

  const rawText = await res.text();
  if (!res.ok) {
    throw new Error(
      `Error HTTP ${res.status} al invocar el MCP de IOL: ${rawText.slice(0, 300)}`,
    );
  }

  const contentType = res.headers.get("content-type") || "";
  const result = parseMcpPayload<T>(rawText, contentType);
  return { result, updatedSession };
}

export async function callMcpTool<T = unknown>(
  session: IolSession,
  toolName: string,
  args: Record<string, unknown> = {},
  authOptions?: ToolAuthorizationOptions,
): Promise<{ result: T; updatedSession?: IolSession }> {
  assertToolAuthorized(toolName, authOptions);
  return sendMcpRpc<T>(session, "tools/call", {
    name: toolName,
    arguments: args,
  });
}

export async function listAllowedMcpTools(
  session: IolSession,
): Promise<{ tools: McpToolDefinition[]; updatedSession?: IolSession }> {
  const { result, updatedSession } = await sendMcpRpc<{
    tools?: McpToolDefinition[];
  }>(session, "tools/list", {});

  const allowed = (result.tools ?? []).filter(
    (tool) => getToolPolicy(tool.name) !== "forbidden",
  );

  return { tools: allowed, updatedSession };
}
