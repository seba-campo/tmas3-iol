import crypto from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import {
  buildAuthorizationUrl,
  createOAuthState,
  createPkcePair,
  discoverOAuthMetadata,
  exchangeAuthorizationCode,
  getAppBaseUrl,
  isSecureUrl,
  refreshAccessToken,
  resolveClientId,
} from "@/server/auth/iol-oauth";
import {
  clearOAuthTxCookie,
  clearSessionCookies,
  isAuthConfigured,
  OAUTH_TX_MAX_AGE_SECONDS,
  readOAuthTxFromCookies,
  readSessionFromCookies,
  writeOAuthTxCookie,
  writeSessionCookies,
} from "@/server/auth/session";
import type { AuthStatus, IolSession } from "@/types/auth";

const REFRESH_LEEWAY_MS = 60 * 1000;

function statesMatch(received: string, expected: string): boolean {
  const a = Buffer.from(received, "utf8");
  const b = Buffer.from(expected, "utf8");
  if (a.length !== b.length) {
    return false;
  }
  return crypto.timingSafeEqual(a, b);
}

function redirectToHome(appBaseUrl: string, authFlag?: string): NextResponse {
  const target = new URL("/", `${appBaseUrl}/`);
  if (authFlag) {
    target.searchParams.set("auth", authFlag);
  }
  return NextResponse.redirect(target.toString(), { status: 302 });
}

export async function handleIolLogin(req: NextRequest): Promise<NextResponse> {
  const appBaseUrl = getAppBaseUrl(req);
  const secure = isSecureUrl(appBaseUrl);

  if (!isAuthConfigured()) {
    return redirectToHome(appBaseUrl, "config_error");
  }

  try {
    const metadata = await discoverOAuthMetadata();
    const redirectUri = `${appBaseUrl}/api/auth/iol/callback`;
    const clientId = await resolveClientId(metadata, redirectUri);
    const state = createOAuthState();
    const { codeVerifier, codeChallenge } = createPkcePair();

    const authUrl = buildAuthorizationUrl({
      metadata,
      clientId,
      redirectUri,
      state,
      codeChallenge,
    });

    const res = NextResponse.redirect(authUrl, { status: 302 });
    res.headers.set("Cache-Control", "no-store");
    writeOAuthTxCookie(
      res,
      {
        state,
        codeVerifier,
        clientId,
        redirectUri,
        createdAt: Date.now(),
      },
      secure,
    );
    return res;
  } catch (err) {
    const message = err instanceof Error ? err.message : "Error desconocido";
    console.error("[auth/iol/login] No se pudo iniciar OAuth:", message);
    return redirectToHome(appBaseUrl, "error");
  }
}

export async function handleIolCallback(
  req: NextRequest,
): Promise<NextResponse> {
  const appBaseUrl = getAppBaseUrl(req);
  const secure = isSecureUrl(appBaseUrl);

  if (!isAuthConfigured()) {
    return redirectToHome(appBaseUrl, "config_error");
  }

  const oauthError = req.nextUrl.searchParams.get("error");
  if (oauthError) {
    const res = redirectToHome(
      appBaseUrl,
      oauthError === "access_denied" ? "denied" : "error",
    );
    clearOAuthTxCookie(res, secure);
    return res;
  }

  const code = req.nextUrl.searchParams.get("code");
  const state = req.nextUrl.searchParams.get("state");
  const tx = readOAuthTxFromCookies(req.cookies);

  const txExpired =
    !tx || Date.now() - tx.createdAt > OAUTH_TX_MAX_AGE_SECONDS * 1000;

  if (!code || !state || !tx || txExpired || !statesMatch(state, tx.state)) {
    const res = redirectToHome(appBaseUrl, "error");
    clearOAuthTxCookie(res, secure);
    return res;
  }

  try {
    const metadata = await discoverOAuthMetadata();
    const tokens = await exchangeAuthorizationCode({
      metadata,
      clientId: tx.clientId,
      code,
      codeVerifier: tx.codeVerifier,
      redirectUri: tx.redirectUri,
    });

    const session: IolSession = {
      tokens,
      clientId: tx.clientId,
      createdAt: Date.now(),
    };

    const res = redirectToHome(appBaseUrl);
    res.headers.set("Cache-Control", "no-store");
    writeSessionCookies(res, session, secure);
    clearOAuthTxCookie(res, secure);
    return res;
  } catch (err) {
    const message = err instanceof Error ? err.message : "Error desconocido";
    console.error("[auth/iol/callback] Error al canjear código:", message);
    const res = redirectToHome(appBaseUrl, "error");
    clearOAuthTxCookie(res, secure);
    return res;
  }
}

export async function handleIolStatus(req: NextRequest): Promise<NextResponse> {
  const appBaseUrl = getAppBaseUrl(req);
  const secure = isSecureUrl(appBaseUrl);

  if (!isAuthConfigured()) {
    const body: AuthStatus = { authenticated: false, configured: false };
    return NextResponse.json(body, {
      status: 200,
      headers: { "Cache-Control": "no-store" },
    });
  }

  const session = readSessionFromCookies(req.cookies);
  if (!session) {
    const body: AuthStatus = { authenticated: false, configured: true };
    return NextResponse.json(body, {
      status: 200,
      headers: { "Cache-Control": "no-store" },
    });
  }

  const expiresInMs = session.tokens.expiresAt - Date.now();
  if (expiresInMs > REFRESH_LEEWAY_MS) {
    const body: AuthStatus = {
      authenticated: true,
      configured: true,
      expiresAt: session.tokens.expiresAt,
    };
    return NextResponse.json(body, {
      status: 200,
      headers: { "Cache-Control": "no-store" },
    });
  }

  if (session.tokens.refreshToken) {
    try {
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

      const body: AuthStatus = {
        authenticated: true,
        configured: true,
        expiresAt: refreshedTokens.expiresAt,
      };
      const res = NextResponse.json(body, {
        status: 200,
        headers: { "Cache-Control": "no-store" },
      });
      writeSessionCookies(res, updatedSession, secure);
      return res;
    } catch {
      const res = NextResponse.json(
        { authenticated: false, configured: true } satisfies AuthStatus,
        { status: 200, headers: { "Cache-Control": "no-store" } },
      );
      clearSessionCookies(res, secure);
      return res;
    }
  }

  const res = NextResponse.json(
    { authenticated: false, configured: true } satisfies AuthStatus,
    { status: 200, headers: { "Cache-Control": "no-store" } },
  );
  clearSessionCookies(res, secure);
  return res;
}

export async function handleIolLogout(req: NextRequest): Promise<NextResponse> {
  const appBaseUrl = getAppBaseUrl(req);
  const secure = isSecureUrl(appBaseUrl);

  const res = NextResponse.json(
    { ok: true, authenticated: false },
    { status: 200, headers: { "Cache-Control": "no-store" } },
  );
  clearSessionCookies(res, secure);
  clearOAuthTxCookie(res, secure);
  return res;
}
