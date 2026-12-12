import { cookies } from "next/headers";
import IolAuthCard from "@/app/components/IolAuthCard";
import {
  isAuthConfigured,
  readSessionFromCookies,
} from "@/server/auth/session";
import type { AuthStatus } from "@/types/auth";

export const dynamic = "force-dynamic";

export default async function HomePage({
  searchParams,
}: {
  searchParams: Promise<{ auth?: string }>;
}) {
  const params = await searchParams;
  const cookieStore = await cookies();
  const configured = isAuthConfigured();
  const session = configured ? readSessionFromCookies(cookieStore) : null;
  const now = Date.now();
  const hasUsableSession =
    session !== null &&
    (session.tokens.expiresAt > now || Boolean(session.tokens.refreshToken));

  const initialStatus: AuthStatus = {
    authenticated: hasUsableSession,
    configured,
    expiresAt: hasUsableSession ? session.tokens.expiresAt : undefined,
  };

  return (
    <main
      style={{
        fontFamily: "system-ui, sans-serif",
        padding: "2rem",
        maxWidth: "840px",
        margin: "0 auto",
        color: "#111827",
      }}
    >
      <h1 style={{ margin: 0, fontSize: "1.75rem" }}>IOL Hackaton T+3</h1>
      <p style={{ marginTop: "0.5rem", color: "#4b5563" }}>
        Asesor financiero determinístico con datos de mercado de IOL.
      </p>

      <IolAuthCard
        initialStatus={initialStatus}
        authFeedback={params.auth}
      />

      <section style={{ marginTop: "2rem" }}>
        <h2 style={{ fontSize: "1rem", fontWeight: 600 }}>
          Endpoints disponibles
        </h2>
        <ul style={{ lineHeight: 1.7, fontSize: "0.9rem", color: "#374151" }}>
          <li>
            <code>GET /api/health</code>
          </li>
          <li>
            <code>GET /api/instruments</code>
          </li>
          <li>
            <code>GET /api/auth/iol/login</code>
          </li>
          <li>
            <code>GET /api/auth/iol/callback</code>
          </li>
          <li>
            <code>GET /api/auth/iol/status</code>
          </li>
          <li>
            <code>POST /api/auth/iol/logout</code>
          </li>
        </ul>
      </section>
    </main>
  );
}
