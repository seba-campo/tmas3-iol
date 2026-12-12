import crypto from "node:crypto";
import type { NextResponse } from "next/server";
import type {
  ExecutionConfirmationPayload,
  IolSession,
  OAuthTransaction,
} from "@/types/auth";

export const SESSION_COOKIE_NAME = "iol_session";
export const OAUTH_TX_COOKIE_NAME = "iol_oauth_tx";
export const SESSION_MAX_AGE_SECONDS = 60 * 60 * 24 * 7;
export const OAUTH_TX_MAX_AGE_SECONDS = 60 * 10;
export const MAX_COOKIE_CHUNK_LENGTH = 3400;
export const MAX_SESSION_CHUNKS = 8;

const MIN_SESSION_SECRET_LENGTH = 16;
const CHUNK_PREFIX = "chunked:";
const OAUTH_TX_COOKIE_PATH = "/api/auth/iol";

export interface CookieReader {
  get(name: string): { value: string } | undefined;
}

export function isAuthConfigured(): boolean {
  const secret = process.env.SESSION_SECRET?.trim();
  return typeof secret === "string" && secret.length >= MIN_SESSION_SECRET_LENGTH;
}

function getEncryptionKey(): Buffer {
  const secret = process.env.SESSION_SECRET?.trim();
  if (!secret || secret.length < MIN_SESSION_SECRET_LENGTH) {
    throw new Error(
      "SESSION_SECRET no configurado o demasiado corto (mínimo 16 caracteres).",
    );
  }
  return crypto.createHash("sha256").update(secret, "utf8").digest();
}

/**
 * Cifra un payload JSON con AES-256-GCM en formato `<iv>.<tag>.<ciphertext>` (base64url).
 */
export function encryptPayload<T>(data: T): string {
  const key = getEncryptionKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  const plaintext = Buffer.from(JSON.stringify(data), "utf8");
  const encrypted = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const tag = cipher.getAuthTag();

  return [
    iv.toString("base64url"),
    tag.toString("base64url"),
    encrypted.toString("base64url"),
  ].join(".");
}

/**
 * Descifra un payload AES-256-GCM; devuelve `null` si fue alterado, expiró la clave o es inválido.
 */
export function decryptPayload<T>(encoded: string): T | null {
  if (!encoded || !isAuthConfigured()) {
    return null;
  }

  const parts = encoded.split(".");
  if (parts.length !== 3) {
    return null;
  }

  const [ivB64, tagB64, cipherB64] = parts;
  if (!ivB64 || !tagB64 || !cipherB64) {
    return null;
  }

  try {
    const key = getEncryptionKey();
    const iv = Buffer.from(ivB64, "base64url");
    const tag = Buffer.from(tagB64, "base64url");
    const ciphertext = Buffer.from(cipherB64, "base64url");

    if (iv.length !== 12 || tag.length !== 16) {
      return null;
    }

    const decipher = crypto.createDecipheriv("aes-256-gcm", key, iv);
    decipher.setAuthTag(tag);
    const decrypted = Buffer.concat([
      decipher.update(ciphertext),
      decipher.final(),
    ]);
    return JSON.parse(decrypted.toString("utf8")) as T;
  } catch {
    return null;
  }
}

function expireSessionChunks(
  res: NextResponse,
  secure: boolean,
  fromIndex = 0,
): void {
  for (let i = fromIndex; i < MAX_SESSION_CHUNKS; i += 1) {
    res.cookies.set(`${SESSION_COOKIE_NAME}.${i}`, "", {
      httpOnly: true,
      sameSite: "lax",
      secure,
      path: "/",
      maxAge: 0,
    });
  }
}

export function writeSessionCookies(
  res: NextResponse,
  session: IolSession,
  secure: boolean,
): void {
  const sealed = encryptPayload(session);
  const baseOptions = {
    httpOnly: true,
    sameSite: "lax" as const,
    secure,
    path: "/",
    maxAge: SESSION_MAX_AGE_SECONDS,
  };

  if (sealed.length <= MAX_COOKIE_CHUNK_LENGTH) {
    res.cookies.set(SESSION_COOKIE_NAME, sealed, baseOptions);
    expireSessionChunks(res, secure, 0);
    return;
  }

  const chunkCount = Math.ceil(sealed.length / MAX_COOKIE_CHUNK_LENGTH);
  if (chunkCount > MAX_SESSION_CHUNKS) {
    throw new Error("La sesión OAuth excede el tamaño máximo permitido en cookies.");
  }

  res.cookies.set(
    SESSION_COOKIE_NAME,
    `${CHUNK_PREFIX}${chunkCount}`,
    baseOptions,
  );
  for (let i = 0; i < chunkCount; i += 1) {
    const start = i * MAX_COOKIE_CHUNK_LENGTH;
    const chunk = sealed.slice(start, start + MAX_COOKIE_CHUNK_LENGTH);
    res.cookies.set(`${SESSION_COOKIE_NAME}.${i}`, chunk, baseOptions);
  }
  expireSessionChunks(res, secure, chunkCount);
}

export function readSessionFromCookies(
  cookieStore: CookieReader,
): IolSession | null {
  if (!isAuthConfigured()) {
    return null;
  }

  const root = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  if (!root) {
    return null;
  }

  let sealed = root;
  if (root.startsWith(CHUNK_PREFIX)) {
    const count = Number.parseInt(root.slice(CHUNK_PREFIX.length), 10);
    if (!Number.isInteger(count) || count <= 0 || count > MAX_SESSION_CHUNKS) {
      return null;
    }

    const parts: string[] = [];
    for (let i = 0; i < count; i += 1) {
      const part = cookieStore.get(`${SESSION_COOKIE_NAME}.${i}`)?.value;
      if (!part) {
        return null;
      }
      parts.push(part);
    }
    sealed = parts.join("");
  }

  const parsed = decryptPayload<IolSession>(sealed);
  if (
    !parsed ||
    !parsed.tokens?.accessToken ||
    typeof parsed.tokens.expiresAt !== "number" ||
    !parsed.clientId
  ) {
    return null;
  }

  return parsed;
}

export function clearSessionCookies(res: NextResponse, secure: boolean): void {
  res.cookies.set(SESSION_COOKIE_NAME, "", {
    httpOnly: true,
    sameSite: "lax",
    secure,
    path: "/",
    maxAge: 0,
  });
  expireSessionChunks(res, secure, 0);
}

export function writeOAuthTxCookie(
  res: NextResponse,
  tx: OAuthTransaction,
  secure: boolean,
): void {
  const sealed = encryptPayload(tx);
  res.cookies.set(OAUTH_TX_COOKIE_NAME, sealed, {
    httpOnly: true,
    sameSite: "lax",
    secure,
    path: OAUTH_TX_COOKIE_PATH,
    maxAge: OAUTH_TX_MAX_AGE_SECONDS,
  });
}

export function readOAuthTxFromCookies(
  cookieStore: CookieReader,
): OAuthTransaction | null {
  if (!isAuthConfigured()) {
    return null;
  }

  const raw = cookieStore.get(OAUTH_TX_COOKIE_NAME)?.value;
  if (!raw) {
    return null;
  }

  const parsed = decryptPayload<OAuthTransaction>(raw);
  if (
    !parsed ||
    !parsed.state ||
    !parsed.codeVerifier ||
    !parsed.clientId ||
    !parsed.redirectUri ||
    typeof parsed.createdAt !== "number"
  ) {
    return null;
  }

  return parsed;
}

export function clearOAuthTxCookie(res: NextResponse, secure: boolean): void {
  res.cookies.set(OAUTH_TX_COOKIE_NAME, "", {
    httpOnly: true,
    sameSite: "lax",
    secure,
    path: OAUTH_TX_COOKIE_PATH,
    maxAge: 0,
  });
}

/**
 * Firma un token efímero tras simular una orden para habilitar su ejecución (Regla 7).
 */
export function signExecutionToken(
  payload: ExecutionConfirmationPayload,
): string {
  return encryptPayload(payload);
}

export function verifyExecutionToken(
  token: string,
): ExecutionConfirmationPayload | null {
  const parsed = decryptPayload<ExecutionConfirmationPayload>(token);
  if (
    !parsed ||
    !parsed.tool ||
    !parsed.ticker ||
    typeof parsed.amount !== "number" ||
    !Number.isFinite(parsed.amount) ||
    !parsed.currency ||
    !parsed.simulationHash ||
    typeof parsed.expiresAt !== "number"
  ) {
    return null;
  }

  if (parsed.expiresAt <= Date.now()) {
    return null;
  }

  return parsed;
}
