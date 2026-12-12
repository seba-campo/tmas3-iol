"use client";

import { Button, buttonVariants } from "@/app/components/ui/button";
import { cn } from "@/app/lib/utils";
import type { AuthStatus } from "@/types/auth";
import { useIolAuthCard, type FeedbackTone } from "./useIolAuthCard";

interface IolAuthCardProps {
  initialStatus: AuthStatus;
  status?: AuthStatus;
  onStatusChange?: (status: AuthStatus) => void;
  authFeedback?: string;
}

const BANNER_STYLES: Record<FeedbackTone, string> = {
  success: "border-accent/40 bg-accent/10 text-accent",
  warn: "border-amber-400/40 bg-amber-500/10 text-amber-200",
  error: "border-destructive/40 bg-destructive/10 text-destructive",
};

export default function IolAuthCard({
  initialStatus,
  status: controlledStatus,
  onStatusChange,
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
  } = useIolAuthCard({
    initialStatus,
    status: controlledStatus,
    onStatusChange,
    authFeedback,
  });

  if (status.authenticated) {
    return (
      <section
        aria-label="Estado de conexión con IOL"
        className="reveal-up flex flex-col gap-3 rounded-3xl border border-border bg-card px-5 py-4 sm:px-6"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <span className="inline-flex items-center gap-2 rounded-full border border-accent/40 bg-accent/15 px-3 py-1 text-xs font-semibold text-accent">
              <span
                aria-hidden="true"
                className="size-2 rounded-full bg-accent"
              />
              Conectado a IOL
            </span>
            {formattedExpiry && (
              <span className="text-xs text-muted-foreground tabular-nums">
                Token válido hasta: {formattedExpiry}
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="ghost"
              size="sm"
              onClick={handleRefreshStatus}
              disabled={busy}
            >
              Verificar estado
            </Button>
            <a
              href="/api/auth/iol/login"
              className={buttonVariants({ variant: "ghost", size: "sm" })}
            >
              Reconectar
            </a>
            <Button
              variant="outline"
              size="sm"
              onClick={handleLogout}
              disabled={busy}
            >
              {busy ? "Procesando..." : "Desconectar"}
            </Button>
          </div>
        </div>

        {feedback && (
          <div
            role="status"
            className={cn(
              "rounded-2xl border px-4 py-2.5 text-sm",
              BANNER_STYLES[feedback.tone],
            )}
          >
            {feedback.text}
          </div>
        )}

        {actionError && (
          <div
            role="alert"
            className="rounded-2xl border border-destructive/40 bg-destructive/10 px-4 py-2.5 text-sm text-destructive"
          >
            {actionError}
          </div>
        )}

        <details className="text-xs text-muted-foreground">
          <summary className="cursor-pointer select-none hover:text-foreground">
            Garantías de autorización y privacidad
          </summary>
          <ul className="mt-2 list-disc space-y-1 pl-5 leading-relaxed">
            <li>Solo consultamos datos de mercado y simulaciones.</li>
            <li>
              Consultamos tu saldo y tenencias en modo lectura para mostrarte tu
              resumen; nunca accedemos a tus movimientos.
            </li>
            <li>
              Nunca ejecutamos operaciones sin simulación previa y tu
              confirmación explícita.
            </li>
          </ul>
        </details>
      </section>
    );
  }

  return (
    <section
      aria-labelledby="iol-auth-title"
      className="reveal-up mx-auto flex w-full max-w-2xl flex-col gap-5 rounded-3xl border border-border bg-card p-5 sm:p-8"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex flex-col gap-1">
          <h2 id="iol-auth-title" className="text-lg font-semibold">
            Conexión con InvertirOnline (IOL)
          </h2>
          <p className="text-sm text-muted-foreground">
            Conectá tu cuenta vía OAuth 2.1 + PKCE para consultar tasas reales
            del mercado.
          </p>
        </div>

        <span className="inline-flex items-center gap-2 rounded-full border border-border bg-muted/40 px-3 py-1 text-xs font-semibold text-muted-foreground">
          <span
            aria-hidden="true"
            className="size-2 rounded-full bg-muted-foreground"
          />
          Sin conexión a IOL
        </span>
      </div>

      {feedback && (
        <div
          role="status"
          className={cn(
            "rounded-2xl border px-4 py-3 text-sm",
            BANNER_STYLES[feedback.tone],
          )}
        >
          {feedback.text}
        </div>
      )}

      {!status.configured && (
        <div
          role="alert"
          className="rounded-2xl border border-amber-400/40 bg-amber-500/10 px-4 py-3 text-sm text-amber-200"
        >
          Configurá <code className="font-mono">SESSION_SECRET</code> en tu
          archivo <code className="font-mono">.env</code> (mínimo 16
          caracteres) para habilitar la conexión con IOL.
        </div>
      )}

      {actionError && (
        <div
          role="alert"
          className="rounded-2xl border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm text-destructive"
        >
          {actionError}
        </div>
      )}

      <div>
        <a
          href="/api/auth/iol/login"
          aria-disabled={!status.configured}
          className={cn(
            buttonVariants({ variant: "default", size: "lg" }),
            "w-full sm:w-auto",
            !status.configured && "pointer-events-none opacity-50",
          )}
        >
          Conectar con IOL
        </a>
      </div>

      <div className="border-t border-border pt-4 text-xs text-muted-foreground">
        <p className="font-semibold text-foreground">
          Garantías de autorización y privacidad:
        </p>
        <ul className="mt-2 list-disc space-y-1 pl-5 leading-relaxed">
          <li>Solo consultamos datos de mercado y simulaciones.</li>
          <li>
            Consultamos tu saldo y tenencias en modo lectura para mostrarte tu
            resumen; nunca accedemos a tus movimientos.
          </li>
          <li>
            Nunca ejecutamos operaciones sin simulación previa y tu confirmación
            explícita.
          </li>
        </ul>
      </div>
    </section>
  );
}
