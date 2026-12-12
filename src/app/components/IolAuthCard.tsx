"use client";

import type { AuthStatus } from "@/types/auth";
import { useIolAuthCard, type FeedbackTone } from "./useIolAuthCard";

interface IolAuthCardProps {
  initialStatus: AuthStatus;
  authFeedback?: string;
}

const BANNER_PALETTES: Record<
  FeedbackTone,
  { bg: string; border: string; color: string }
> = {
  success: { bg: "#ecfdf5", border: "#6ee7b7", color: "#065f46" },
  warn: { bg: "#fffbeb", border: "#fcd34d", color: "#92400e" },
  error: { bg: "#fef2f2", border: "#fca5a5", color: "#991b1b" },
};

export default function IolAuthCard({
  initialStatus,
  authFeedback,
}: IolAuthCardProps) {
  const {
    status,
    busy,
    actionError,
    feedback,
    formattedExpiry,
    handleRefreshStatus,
    handleLogout,
  } = useIolAuthCard({ initialStatus, authFeedback });

  const bannerPalette = feedback ? BANNER_PALETTES[feedback.tone] : undefined;

  return (
    <section
      style={{
        border: "1px solid #e5e7eb",
        borderRadius: "12px",
        padding: "1.25rem 1.5rem",
        backgroundColor: "#ffffff",
        maxWidth: "680px",
        marginTop: "1.5rem",
        boxShadow: "0 1px 2px rgba(0,0,0,0.04)",
      }}
    >
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: "1rem",
          flexWrap: "wrap",
        }}
      >
        <div>
          <h2 style={{ margin: 0, fontSize: "1.125rem", fontWeight: 600 }}>
            Conexión con InvertirOnline (IOL)
          </h2>
          <p
            style={{
              margin: "0.25rem 0 0",
              fontSize: "0.875rem",
              color: "#4b5563",
            }}
          >
            OAuth 2.1 + PKCE gestionado exclusivamente desde el servidor.
          </p>
        </div>

        <span
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: "0.4rem",
            padding: "0.25rem 0.75rem",
            borderRadius: "9999px",
            fontSize: "0.8125rem",
            fontWeight: 600,
            backgroundColor: status.authenticated ? "#dcfce7" : "#f3f4f6",
            color: status.authenticated ? "#166534" : "#374151",
            border: status.authenticated
              ? "1px solid #86efac"
              : "1px solid #d1d5db",
          }}
        >
          <span
            aria-hidden="true"
            style={{
              width: "8px",
              height: "8px",
              borderRadius: "9999px",
              backgroundColor: status.authenticated ? "#16a34a" : "#9ca3af",
            }}
          />
          {status.authenticated ? "Conectado a IOL" : "Sin conexión a IOL"}
        </span>
      </div>

      {feedback && bannerPalette && (
        <div
          role="status"
          style={{
            marginTop: "1rem",
            padding: "0.75rem 1rem",
            borderRadius: "8px",
            fontSize: "0.875rem",
            backgroundColor: bannerPalette.bg,
            border: `1px solid ${bannerPalette.border}`,
            color: bannerPalette.color,
          }}
        >
          {feedback.text}
        </div>
      )}

      {!status.configured && (
        <div
          role="alert"
          style={{
            marginTop: "1rem",
            padding: "0.75rem 1rem",
            borderRadius: "8px",
            fontSize: "0.875rem",
            backgroundColor: "#fffbeb",
            border: "1px solid #fcd34d",
            color: "#92400e",
          }}
        >
          Configurá <code>SESSION_SECRET</code> en tu archivo <code>.env</code>{" "}
          (mínimo 16 caracteres) para habilitar la conexión con IOL.
        </div>
      )}

      {actionError && (
        <div
          role="alert"
          style={{
            marginTop: "0.75rem",
            padding: "0.65rem 0.9rem",
            borderRadius: "8px",
            fontSize: "0.875rem",
            backgroundColor: "#fef2f2",
            border: "1px solid #fca5a5",
            color: "#991b1b",
          }}
        >
          {actionError}
        </div>
      )}

      <div
        style={{
          marginTop: "1.25rem",
          display: "flex",
          alignItems: "center",
          gap: "0.75rem",
          flexWrap: "wrap",
        }}
      >
        {!status.authenticated ? (
          <a
            href="/api/auth/iol/login"
            aria-disabled={!status.configured}
            style={{
              display: "inline-block",
              padding: "0.625rem 1.125rem",
              borderRadius: "8px",
              fontSize: "0.9375rem",
              fontWeight: 600,
              textDecoration: "none",
              backgroundColor: status.configured ? "#111827" : "#9ca3af",
              color: "#ffffff",
              pointerEvents: status.configured ? "auto" : "none",
            }}
          >
            Conectar con IOL
          </a>
        ) : (
          <>
            <button
              type="button"
              onClick={handleLogout}
              disabled={busy}
              style={{
                padding: "0.55rem 1rem",
                borderRadius: "8px",
                fontSize: "0.875rem",
                fontWeight: 600,
                border: "1px solid #d1d5db",
                backgroundColor: "#ffffff",
                color: "#111827",
                cursor: busy ? "not-allowed" : "pointer",
              }}
            >
              {busy ? "Procesando..." : "Desconectar"}
            </button>
            <button
              type="button"
              onClick={handleRefreshStatus}
              disabled={busy}
              style={{
                padding: "0.55rem 1rem",
                borderRadius: "8px",
                fontSize: "0.875rem",
                fontWeight: 500,
                border: "1px solid #e5e7eb",
                backgroundColor: "#f9fafb",
                color: "#374151",
                cursor: busy ? "not-allowed" : "pointer",
              }}
            >
              Verificar estado
            </button>
            {formattedExpiry && (
              <span style={{ fontSize: "0.8125rem", color: "#4b5563" }}>
                Token válido hasta: {formattedExpiry}
              </span>
            )}
          </>
        )}
      </div>

      <div
        style={{
          marginTop: "1.25rem",
          paddingTop: "1rem",
          borderTop: "1px solid #f3f4f6",
          fontSize: "0.8125rem",
          color: "#4b5563",
        }}
      >
        <strong style={{ color: "#111827" }}>
          Garantías de autorización y privacidad:
        </strong>
        <ul style={{ margin: "0.45rem 0 0", paddingLeft: "1.2rem" }}>
          <li>Solo consultamos datos de mercado y simulaciones.</li>
          <li>Nunca accedemos a tu saldo, portafolio ni movimientos.</li>
          <li>
            Nunca ejecutamos operaciones sin simulación previa y tu confirmación
            explícita.
          </li>
        </ul>
      </div>
    </section>
  );
}
