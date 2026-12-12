import crypto from "node:crypto";
import type { NextRequest } from "next/server";
import type { IolTokenSet } from "@/types/auth";

const DEFAULT_IOL_MCP_URL = "https://mcp.invertironline.com";
const METADATA_TTL_MS = 60 * 60 * 1000;

export interface DiscoveredOAuthMetadata {
  issuer: string;
  resource: string;
  authorizationEndpoint: string;
  tokenEndpoint: string;
  registrationEndpoint?: string;
}

interface ProtectedResourceMetadata {
  resource?: string;
  authorization_servers?: string[];
}

interface AuthorizationServerMetadata {
  issuer?: string;
  authorization_endpoint?: string;
  token_endpoint?: string;
  registration_endpoint?: string;
}

interface TokenEndpointResponse {
  access_token?: string;
  refresh_token?: string;
  token_type?: string;
  expires_in?: number;
  scope?: string;
  error?: string;
  error_description?: string;
}

const metadataCache = new Map<
  string,
  { value: DiscoveredOAuthMetadata; expiresAt: number }
>();
const clientIdCache = new Map<string, string>();

export function getIolMcpBaseUrl(): string {
  const configured = process.env.IOL_MCP_URL?.trim();
  const base = configured && configured.length > 0 ? configured : DEFAULT_IOL_MCP_URL;
  return base.replace(/\/+$/, "");
}

export function getAppBaseUrl(req: NextRequest): string {
  const configured = process.env.APP_URL?.trim();
  if (configured && configured.length > 0) {
    return configured.replace(/\/+$/, "");
  }

  const forwardedHost = req.headers.get("x-forwarded-host");
  const forwardedProto = req.headers.get("x-forwarded-proto");
  if (forwardedHost) {
    const proto = forwardedProto || (forwardedHost.startsWith("localhost") ? "http" : "https");
    return `${proto}://${forwardedHost}`.replace(/\/+$/, "");
  }

  return req.nextUrl.origin.replace(/\/+$/, "");
}

export function isSecureUrl(url: string): boolean {
  return url.startsWith("https://");
}

export async function discoverOAuthMetadata(
  mcpBaseUrl = getIolMcpBaseUrl(),
): Promise<DiscoveredOAuthMetadata> {
  const normalizedBase = mcpBaseUrl.replace(/\/+$/, "");
  const cached = metadataCache.get(normalizedBase);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.value;
  }

  const prmRes = await fetch(
    `${normalizedBase}/.well-known/oauth-protected-resource`,
    {
      headers: { Accept: "application/json" },
      cache: "no-store",
    },
  );

  let resource = normalizedBase;
  let authServerBase = normalizedBase;

  if (prmRes.ok) {
    const prm = (await prmRes.json()) as ProtectedResourceMetadata;
    if (prm.resource) {
      resource = prm.resource.replace(/\/+$/, "");
    }
    if (Array.isArray(prm.authorization_servers) && prm.authorization_servers[0]) {
      authServerBase = prm.authorization_servers[0].replace(/\/+$/, "");
    }
  }

  const asRes = await fetch(
    `${authServerBase}/.well-known/oauth-authorization-server`,
    {
      headers: { Accept: "application/json" },
      cache: "no-store",
    },
  );
  if (!asRes.ok) {
    throw new Error(
      `No se pudo obtener metadata OAuth de IOL (${asRes.status})`,
    );
  }

  const asMeta = (await asRes.json()) as AuthorizationServerMetadata;
  if (!asMeta.authorization_endpoint || !asMeta.token_endpoint) {
    throw new Error("Metadata OAuth de IOL incompleta (faltan endpoints).");
  }

  const discovered: DiscoveredOAuthMetadata = {
    issuer: asMeta.issuer || authServerBase,
    resource,
    authorizationEndpoint: asMeta.authorization_endpoint,
    tokenEndpoint: asMeta.token_endpoint,
    registrationEndpoint: asMeta.registration_endpoint,
  };

  metadataCache.set(normalizedBase, {
    value: discovered,
    expiresAt: Date.now() + METADATA_TTL_MS,
  });

  return discovered;
}

export async function resolveClientId(
  metadata: DiscoveredOAuthMetadata,
  redirectUri: string,
): Promise<string> {
  const staticClientId = process.env.IOL_OAUTH_CLIENT_ID?.trim();
  if (staticClientId) {
    return staticClientId;
  }

  if (!metadata.registrationEndpoint) {
    throw new Error(
      "Falta IOL_OAUTH_CLIENT_ID y el servidor no expone registration_endpoint.",
    );
  }

  const cacheKey = `${metadata.registrationEndpoint}::${redirectUri}`;
  const cachedClientId = clientIdCache.get(cacheKey);
  if (cachedClientId) {
    return cachedClientId;
  }

  const registerRes = await fetch(metadata.registrationEndpoint, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json",
    },
    body: JSON.stringify({
      client_name: "IOL Hackaton T+3",
      redirect_uris: [redirectUri],
      grant_types: ["authorization_code", "refresh_token"],
      response_types: ["code"],
      token_endpoint_auth_method: "none",
    }),
    cache: "no-store",
  });

  if (!registerRes.ok) {
    const errorText = await registerRes.text();
    throw new Error(
      `Dynamic Client Registration falló (${registerRes.status}): ${errorText.slice(0, 300)}`,
    );
  }

  const registered = (await registerRes.json()) as { client_id?: string };
  if (!registered.client_id) {
    throw new Error("El servidor de IOL no devolvió client_id en /register.");
  }

  clientIdCache.set(cacheKey, registered.client_id);
  return registered.client_id;
}

export function createPkcePair(): {
  codeVerifier: string;
  codeChallenge: string;
} {
  const codeVerifier = crypto.randomBytes(32).toString("base64url");
  const codeChallenge = crypto
    .createHash("sha256")
    .update(codeVerifier, "ascii")
    .digest("base64url");
  return { codeVerifier, codeChallenge };
}

export function createOAuthState(): string {
  return crypto.randomBytes(24).toString("base64url");
}

export function buildAuthorizationUrl(params: {
  metadata: DiscoveredOAuthMetadata;
  clientId: string;
  redirectUri: string;
  state: string;
  codeChallenge: string;
}): string {
  const url = new URL(params.metadata.authorizationEndpoint);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("client_id", params.clientId);
  url.searchParams.set("redirect_uri", params.redirectUri);
  url.searchParams.set("state", params.state);
  url.searchParams.set("code_challenge", params.codeChallenge);
  url.searchParams.set("code_challenge_method", "S256");
  url.searchParams.set("resource", params.metadata.resource);
  return url.toString();
}

function normalizeTokenResponse(
  payload: TokenEndpointResponse,
  fallbackRefreshToken?: string,
): IolTokenSet {
  if (!payload.access_token) {
    throw new Error(
      payload.error_description ||
        payload.error ||
        "Respuesta de /token sin access_token.",
    );
  }

  const expiresInSeconds =
    typeof payload.expires_in === "number" && payload.expires_in > 0
      ? payload.expires_in
      : 900;

  return {
    accessToken: payload.access_token,
    refreshToken: payload.refresh_token || fallbackRefreshToken,
    tokenType: payload.token_type || "Bearer",
    expiresAt: Date.now() + expiresInSeconds * 1000,
    scope: payload.scope,
  };
}

export async function exchangeAuthorizationCode(params: {
  metadata: DiscoveredOAuthMetadata;
  clientId: string;
  code: string;
  codeVerifier: string;
  redirectUri: string;
}): Promise<IolTokenSet> {
  const body = new URLSearchParams({
    grant_type: "authorization_code",
    client_id: params.clientId,
    code: params.code,
    redirect_uri: params.redirectUri,
    code_verifier: params.codeVerifier,
    resource: params.metadata.resource,
  });

  const res = await fetch(params.metadata.tokenEndpoint, {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
      Accept: "application/json",
    },
    body: body.toString(),
    cache: "no-store",
  });

  const rawText = await res.text();
  if (!res.ok) {
    throw new Error(
      `Intercambio de código falló (${res.status}): ${rawText.slice(0, 300)}`,
    );
  }

  const json = JSON.parse(rawText) as TokenEndpointResponse;
  return normalizeTokenResponse(json);
}

export async function refreshAccessToken(params: {
  metadata: DiscoveredOAuthMetadata;
  clientId: string;
  refreshToken: string;
}): Promise<IolTokenSet> {
  const body = new URLSearchParams({
    grant_type: "refresh_token",
    client_id: params.clientId,
    refresh_token: params.refreshToken,
    resource: params.metadata.resource,
  });

  const res = await fetch(params.metadata.tokenEndpoint, {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
      Accept: "application/json",
    },
    body: body.toString(),
    cache: "no-store",
  });

  const rawText = await res.text();
  if (!res.ok) {
    throw new Error(
      `Refresh de token falló (${res.status}): ${rawText.slice(0, 300)}`,
    );
  }

  const json = JSON.parse(rawText) as TokenEndpointResponse;
  return normalizeTokenResponse(json, params.refreshToken);
}
