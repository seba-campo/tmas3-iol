import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import {
  StreamableHTTPClientTransport,
  StreamableHTTPError,
} from "@modelcontextprotocol/sdk/client/streamableHttp.js";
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
const SESSION_EXPIRED_MESSAGE =
  "La sesión de IOL expiró o fue revocada. Volvé a conectar tu cuenta.";

export class McpAuthRequiredError extends Error {
  public readonly status = 401;

  constructor(message = "Se requiere autenticación con IOL.") {
    super(message);
    this.name = "McpAuthRequiredError";
  }
}

export interface McpToolDefinition {
  name: string;
  description?: string;
  inputSchema?: unknown;
}

export type ScopedMcpToolCaller = <T = unknown>(
  toolName: string,
  args?: Record<string, unknown>,
  authOptions?: ToolAuthorizationOptions,
) => Promise<T>;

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

function getMcpEndpointUrl(): URL {
  return new URL(getIolMcpBaseUrl());
}

function isHttp401Error(err: unknown): boolean {
  if (err instanceof StreamableHTTPError && err.code === 401) {
    return true;
  }
  return err instanceof Error && /\b401\b/.test(err.message);
}

async function tryConnectMcpClient(accessToken: string): Promise<Client> {
  const transport = new StreamableHTTPClientTransport(getMcpEndpointUrl(), {
    requestInit: {
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    },
  });
  const client = new Client({ name: "tmas3-iol", version: "0.1.0" });
  try {
    await client.connect(transport);
    return client;
  } catch (err) {
    await client.close().catch(() => {});
    throw err;
  }
}

async function connectMcpClient(
  session: IolSession,
): Promise<{ client: Client; activeSession: IolSession; updatedSession?: IolSession }> {
  try {
    const client = await tryConnectMcpClient(session.tokens.accessToken);
    return { client, activeSession: session };
  } catch (err) {
    if (!isHttp401Error(err)) {
      throw err;
    }

    if (!session.tokens.refreshToken) {
      throw new McpAuthRequiredError(SESSION_EXPIRED_MESSAGE);
    }

    const metadata = await discoverOAuthMetadata();
    const refreshedTokens = await refreshAccessToken({
      metadata,
      clientId: session.clientId,
      refreshToken: session.tokens.refreshToken,
    });
    const updatedSession: IolSession = {
      ...session,
      tokens: refreshedTokens,
    };

    try {
      const client = await tryConnectMcpClient(updatedSession.tokens.accessToken);
      return { client, activeSession: updatedSession, updatedSession };
    } catch (retryErr) {
      if (isHttp401Error(retryErr)) {
        throw new McpAuthRequiredError(SESSION_EXPIRED_MESSAGE);
      }
      throw retryErr;
    }
  }
}

async function fetchAllAllowedTools(
  client: Client,
): Promise<McpToolDefinition[]> {
  const allTools: Array<{
    name: string;
    description?: string;
    inputSchema?: unknown;
  }> = [];
  let cursor: string | undefined;

  for (let page = 0; page < 10; page += 1) {
    const res = await client.listTools(cursor ? { cursor } : undefined);
    allTools.push(...(res.tools ?? []));
    if (!res.nextCursor) break;
    cursor = res.nextCursor;
  }

  if (process.env.NODE_ENV !== "production") {
    console.info(
      "[mcp/client] tools/list del servidor:",
      allTools.map((t) => t.name),
    );
  }

  return allTools
    .filter((tool) => getToolPolicy(tool.name) !== "forbidden")
    .map((tool) => ({
      name: tool.name,
      description: tool.description,
      inputSchema: tool.inputSchema,
    }));
}

export async function withMcpSession<T>(
  session: IolSession,
  run: (
    callTool: ScopedMcpToolCaller,
    listTools: () => Promise<McpToolDefinition[]>,
  ) => Promise<T>,
): Promise<{ result: T; updatedSession?: IolSession }> {
  const { client, updatedSession } = await connectMcpClient(session);

  const callTool: ScopedMcpToolCaller = async <R = unknown>(
    toolName: string,
    args: Record<string, unknown> = {},
    authOptions?: ToolAuthorizationOptions,
  ): Promise<R> => {
    assertToolAuthorized(toolName, authOptions);
    try {
      const res = await client.callTool({ name: toolName, arguments: args });
      return res as R;
    } catch (err) {
      if (isHttp401Error(err)) {
        throw new McpAuthRequiredError(SESSION_EXPIRED_MESSAGE);
      }
      throw err;
    }
  };

  const listTools = async (): Promise<McpToolDefinition[]> => {
    try {
      return await fetchAllAllowedTools(client);
    } catch (err) {
      if (isHttp401Error(err)) {
        throw new McpAuthRequiredError(SESSION_EXPIRED_MESSAGE);
      }
      throw err;
    }
  };

  try {
    const result = await run(callTool, listTools);
    return { result, updatedSession };
  } finally {
    await client.close().catch(() => {});
  }
}

export async function callMcpTool<T = unknown>(
  session: IolSession,
  toolName: string,
  args: Record<string, unknown> = {},
  authOptions?: ToolAuthorizationOptions,
): Promise<{ result: T; updatedSession?: IolSession }> {
  assertToolAuthorized(toolName, authOptions);
  return withMcpSession(session, (call) => call<T>(toolName, args, authOptions));
}

export async function listAllowedMcpTools(
  session: IolSession,
): Promise<{ tools: McpToolDefinition[]; updatedSession?: IolSession }> {
  const { client, updatedSession } = await connectMcpClient(session);
  try {
    const allowed = await fetchAllAllowedTools(client);
    return { tools: allowed, updatedSession };
  } catch (err) {
    if (isHttp401Error(err)) {
      throw new McpAuthRequiredError(SESSION_EXPIRED_MESSAGE);
    }
    throw err;
  } finally {
    await client.close().catch(() => {});
  }
}
