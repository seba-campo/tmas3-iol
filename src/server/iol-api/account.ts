// src/server/iol-api/account.ts

import type { AccountSummary } from "../../types/account";
import type { IolSession } from "../../types/auth";
import {
  normalizeBalances,
  normalizePortfolio,
} from "./account-normalizer";

export const DEFAULT_IOL_API_URL = "https://api.iolinversiones.com";

const TOKEN_REFRESH_LEEWAY_MS = 60 * 1000;
const DEFAULT_TOKEN_TTL_MS = 15 * 60 * 1000;

export class IolApiError extends Error {
  public readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = "IolApiError";
    this.status = status;
  }
}

export class IolApiCredentialsMissingError extends Error {
  public readonly status = 503;

  constructor(
    message = "La API de IOL (api.iolinversiones.com) rechazó el token de OAuth. Configurá IOL_API_USERNAME e IOL_API_PASSWORD en .env.local para consultar saldos y tenencias.",
  ) {
    super(message);
    this.name = "IolApiCredentialsMissingError";
  }
}

class UnauthorizedApiError extends Error {
  constructor() {
    super("HTTP 401");
    this.name = "UnauthorizedApiError";
  }
}

interface CachedApiToken {
  accessToken: string;
  refreshToken?: string;
  expiresAt: number;
  baseUrl: string;
  username: string;
}

let cachedApiToken: CachedApiToken | null = null;
let inFlightAuthPromise: Promise<CachedApiToken> | null = null;

export function resetIolApiTokenCache(): void {
  cachedApiToken = null;
  inFlightAuthPromise = null;
}

export interface FetchAccountSummaryOptions {
  fetchImpl?: typeof fetch;
  apiBaseUrl?: string;
  credentials?: {
    username?: string;
    password?: string;
  };
}

function resolveApiBaseUrl(override?: string): string {
  const raw = override?.trim() || process.env.IOL_API_URL?.trim() || DEFAULT_IOL_API_URL;
  return raw.replace(/\/+$/, "");
}

function resolveCredentials(override?: {
  username?: string;
  password?: string;
}): { username: string; password: string } | null {
  const username = (override?.username ?? process.env.IOL_API_USERNAME ?? "").trim();
  const password = (override?.password ?? process.env.IOL_API_PASSWORD ?? "").trim();
  if (!username || !password) {
    return null;
  }
  return { username, password };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function extractErrorMessage(payload: unknown, fallbackStatus: number): string {
  if (isRecord(payload)) {
    const err = payload.error;
    if (isRecord(err) && typeof err.message === "string" && err.message.trim()) {
      return err.message.trim();
    }
    if (typeof err === "string" && err.trim()) {
      return err.trim();
    }
    if (typeof payload.message === "string" && payload.message.trim()) {
      return payload.message.trim();
    }
    if (typeof payload.error_description === "string" && payload.error_description.trim()) {
      return payload.error_description.trim();
    }
  }
  return `Error HTTP ${fallbackStatus} al consultar la API de IOL.`;
}

async function parseJsonSafe(res: Response): Promise<unknown> {
  try {
    return (await res.json()) as unknown;
  } catch {
    return null;
  }
}

function parseTokenResponse(
  payload: unknown,
  baseUrl: string,
  username: string,
  previousRefreshToken?: string,
): CachedApiToken {
  const root = isRecord(payload) && isRecord(payload.data) ? payload.data : payload;
  if (!isRecord(root) || typeof root.access_token !== "string" || !root.access_token.trim()) {
    throw new IolApiError(502, "La API de IOL no devolvió un access_token válido.");
  }

  let expiresAt = Date.now() + DEFAULT_TOKEN_TTL_MS;
  if (typeof root.expires_at === "string") {
    const parsedTime = Date.parse(root.expires_at);
    if (Number.isFinite(parsedTime)) {
      expiresAt = parsedTime;
    }
  } else if (typeof root.expires_in === "number" && Number.isFinite(root.expires_in) && root.expires_in > 0) {
    expiresAt = Date.now() + root.expires_in * 1000;
  }

  const refreshToken =
    typeof root.refresh_token === "string" && root.refresh_token.trim()
      ? root.refresh_token.trim()
      : previousRefreshToken;

  return {
    accessToken: root.access_token.trim(),
    refreshToken,
    expiresAt,
    baseUrl,
    username,
  };
}

async function requestApiToken(params: {
  baseUrl: string;
  username: string;
  password: string;
  fetchImpl: typeof fetch;
  forcePasswordGrant: boolean;
}): Promise<CachedApiToken> {
  const { baseUrl, username, password, fetchImpl, forcePasswordGrant } = params;

  const canTryRefresh =
    !forcePasswordGrant &&
    cachedApiToken !== null &&
    cachedApiToken.baseUrl === baseUrl &&
    cachedApiToken.username === username &&
    Boolean(cachedApiToken.refreshToken);

  if (canTryRefresh && cachedApiToken?.refreshToken) {
    const refreshRes = await fetchImpl(`${baseUrl}/auth/token`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      cache: "no-store",
      body: JSON.stringify({
        grant_type: "refresh_token",
        refresh_token: cachedApiToken.refreshToken,
      }),
    });

    const refreshPayload = await parseJsonSafe(refreshRes);
    if (
      refreshRes.ok &&
      !(isRecord(refreshPayload) && refreshPayload.error)
    ) {
      const refreshed = parseTokenResponse(
        refreshPayload,
        baseUrl,
        username,
        cachedApiToken.refreshToken,
      );
      cachedApiToken = refreshed;
      return refreshed;
    }
  }

  const passwordRes = await fetchImpl(`${baseUrl}/auth/token`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json",
    },
    cache: "no-store",
    body: JSON.stringify({
      grant_type: "password",
      username,
      password,
    }),
  });

  const passwordPayload = await parseJsonSafe(passwordRes);
  if (
    !passwordRes.ok ||
    (isRecord(passwordPayload) && passwordPayload.error)
  ) {
    throw new IolApiError(
      passwordRes.status || 502,
      extractErrorMessage(passwordPayload, passwordRes.status || 502),
    );
  }

  const token = parseTokenResponse(passwordPayload, baseUrl, username);
  cachedApiToken = token;
  return token;
}

async function getApiAccessToken(params: {
  baseUrl: string;
  username: string;
  password: string;
  fetchImpl: typeof fetch;
  forcePasswordGrant?: boolean;
}): Promise<string> {
  const { baseUrl, username, password, fetchImpl, forcePasswordGrant = false } = params;

  if (
    !forcePasswordGrant &&
    cachedApiToken &&
    cachedApiToken.baseUrl === baseUrl &&
    cachedApiToken.username === username &&
    cachedApiToken.expiresAt - Date.now() > TOKEN_REFRESH_LEEWAY_MS
  ) {
    return cachedApiToken.accessToken;
  }

  if (forcePasswordGrant) {
    cachedApiToken = null;
  }

  if (!inFlightAuthPromise) {
    inFlightAuthPromise = requestApiToken({
      baseUrl,
      username,
      password,
      fetchImpl,
      forcePasswordGrant,
    }).finally(() => {
      inFlightAuthPromise = null;
    });
  }

  const token = await inFlightAuthPromise;
  return token.accessToken;
}

async function fetchIolApiJson(
  baseUrl: string,
  path: string,
  accessToken: string,
  fetchImpl: typeof fetch,
): Promise<unknown> {
  const res = await fetchImpl(`${baseUrl}${path}`, {
    method: "GET",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      Accept: "application/json",
    },
    cache: "no-store",
  });

  if (res.status === 401) {
    throw new UnauthorizedApiError();
  }

  const payload = await parseJsonSafe(res);
  if (!res.ok || (isRecord(payload) && payload.error)) {
    throw new IolApiError(
      res.status || 502,
      extractErrorMessage(payload, res.status || 502),
    );
  }

  return payload;
}

interface DualFetchResult {
  unauthorized: boolean;
  balanceOutcome: PromiseSettledResult<unknown>;
  portfolioOutcome: PromiseSettledResult<unknown>;
}

async function fetchBothEndpoints(
  baseUrl: string,
  accessToken: string,
  fetchImpl: typeof fetch,
): Promise<DualFetchResult> {
  const [balanceOutcome, portfolioOutcome] = await Promise.allSettled([
    fetchIolApiJson(baseUrl, "/broker/accounts/AR/balances", accessToken, fetchImpl),
    fetchIolApiJson(
      baseUrl,
      "/broker/accounts/AR/positions?valuation_currency=ARS",
      accessToken,
      fetchImpl,
    ),
  ]);

  const unauthorized =
    (balanceOutcome.status === "rejected" &&
      balanceOutcome.reason instanceof UnauthorizedApiError) ||
    (portfolioOutcome.status === "rejected" &&
      portfolioOutcome.reason instanceof UnauthorizedApiError);

  return { unauthorized, balanceOutcome, portfolioOutcome };
}

export async function fetchAccountSummaryFromApi(
  session: IolSession,
  options?: FetchAccountSummaryOptions,
): Promise<AccountSummary> {
  const fetchImpl = options?.fetchImpl ?? fetch;
  const baseUrl = resolveApiBaseUrl(options?.apiBaseUrl);

  // Paso A: intentar primero con el Bearer token OAuth de la sesión actual.
  let result = await fetchBothEndpoints(baseUrl, session.tokens.accessToken, fetchImpl);

  // Paso B: si la REST API devuelve 401, intentar fallback con credenciales REST API.
  if (result.unauthorized) {
    const creds = resolveCredentials(options?.credentials);
    if (!creds) {
      throw new IolApiCredentialsMissingError();
    }

    const apiToken = await getApiAccessToken({
      baseUrl,
      username: creds.username,
      password: creds.password,
      fetchImpl,
    });
    result = await fetchBothEndpoints(baseUrl, apiToken, fetchImpl);

    // Si el token cacheado también dio 401, forzar grant_type=password una vez.
    if (result.unauthorized) {
      const freshToken = await getApiAccessToken({
        baseUrl,
        username: creds.username,
        password: creds.password,
        fetchImpl,
        forcePasswordGrant: true,
      });
      result = await fetchBothEndpoints(baseUrl, freshToken, fetchImpl);

      if (result.unauthorized) {
        throw new IolApiError(
          401,
          "La API de IOL rechazó la autenticación configurada.",
        );
      }
    }
  }

  const { balanceOutcome, portfolioOutcome } = result;
  if (
    balanceOutcome.status === "rejected" &&
    portfolioOutcome.status === "rejected"
  ) {
    throw balanceOutcome.reason;
  }

  const warnings: string[] = [];

  let balances = normalizeBalances(null);
  if (balanceOutcome.status === "fulfilled") {
    balances = normalizeBalances(balanceOutcome.value);
  } else {
    console.warn("[iol-api/account] error consultando balances:", balanceOutcome.reason);
    warnings.push("No pudimos obtener tus saldos disponibles en este momento.");
  }

  let portfolio = normalizePortfolio(null);
  if (portfolioOutcome.status === "fulfilled") {
    portfolio = normalizePortfolio(portfolioOutcome.value);
  } else {
    console.warn("[iol-api/account] error consultando positions:", portfolioOutcome.reason);
    warnings.push(
      "No pudimos obtener el detalle de tus tenencias en este momento.",
    );
  }

  return {
    fetchedAt: new Date().toISOString(),
    balances,
    ...(portfolio.portfolioTotal !== undefined
      ? { portfolioTotal: portfolio.portfolioTotal }
      : {}),
    portfolioCurrency: portfolio.portfolioCurrency,
    holdingsCount: portfolio.holdingsCount,
    holdings: portfolio.holdings,
    warnings,
  };
}
