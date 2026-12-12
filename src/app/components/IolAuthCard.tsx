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
  success: "border-success/30 bg-success/5 text-success",
  warn: "border-amber-500/30 bg-amber-500/5 text-amber-600 dark:text-amber-400",
  error: "border-destructive/30 bg-destructive/5 text-destructive",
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
        className="reveal-up flex flex-col gap-3 rounded-2xl border border-border bg-card px-5 py-4 shadow-sm dark:border-white/[0.06]"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="inline-flex items-center gap-1.5 rounded-md bg-success/10 px-2 py-0.5 text-[11px] font-semibold text-success">
              <span
                aria-hidden="true"
                className="size-1.5 rounded-full bg-success"
              />
              Conectado a IOL
            </span>
            {formattedExpiry && (
              <span className="text-[11px] text-muted-foreground tabular-nums">
                Válido hasta: {formattedExpiry}
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <Button
              variant="ghost"
              size="sm"
              onClick={handleRefreshStatus}
              disabled={busy}
            >
              Verificar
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
              {busy ? "..." : "Desconectar"}
            </Button>
          </div>
        </div>

        {feedback && (
          <div
            role="status"
            className={cn(
              "rounded-lg border px-3.5 py-2 text-sm",
              BANNER_STYLES[feedback.tone],
            )}
          >
            {feedback.text}
          </div>
        )}

        {actionError && (
          <div
            role="alert"
            className="rounded-lg border border-destructive/30 bg-destructive/5 px-3.5 py-2 text-sm text-destructive"
          >
            {actionError}
          </div>
        )}

        <details className="text-xs text-muted-foreground">
          <summary className="cursor-pointer select-none hover:text-foreground">
            Garantías de autorización y privacidad
          </summary>
          <ul className="mt-2 list-disc space-y-1 pl-5 leading-relaxed text-pretty">
            <li>
              El MCP solo consulta datos de mercado, simulaciones y ejecuciones
              confirmadas (bloquea herramientas de datos personales).
            </li>
            <li>
              Consultamos tu saldo y tenencias en modo lectura vía la API de IOL
              sin acceder a tus movimientos.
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
      className="reveal-up mx-auto flex w-full flex-col gap-4 rounded-2xl border border-border bg-card p-5 shadow-sm dark:border-white/[0.06]"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex flex-col gap-1">
          <h2 id="iol-auth-title" className="text-base font-semibold">
            Conexión con InvertirOnline (IOL)
          </h2>
          <p className="text-sm text-muted-foreground">
            Conectá tu cuenta vía OAuth 2.1 + PKCE para consultar tasas reales
            del mercado.
          </p>
        </div>

        <span className="inline-flex items-center gap-1.5 rounded-md border border-border px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
          <span
            aria-hidden="true"
            className="size-1.5 rounded-full bg-muted-foreground"
          />
          Sin conexión
        </span>
      </div>

      {feedback && (
        <div
          role="status"
          className={cn(
            "rounded-lg border px-3.5 py-2.5 text-sm",
            BANNER_STYLES[feedback.tone],
          )}
        >
          {feedback.text}
        </div>
      )}

      {!status.configured && (
        <div
          role="alert"
          className="rounded-lg border border-amber-500/30 bg-amber-500/5 px-3.5 py-2.5 text-sm text-amber-600 dark:text-amber-400"
        >
          Configurá <code className="font-mono text-xs">SESSION_SECRET</code> en
          tu archivo <code className="font-mono text-xs">.env</code> (mínimo 16
          caracteres) para habilitar la conexión con IOL.
        </div>
      )}

      {actionError && (
        <div
          role="alert"
          className="rounded-lg border border-destructive/30 bg-destructive/5 px-3.5 py-2.5 text-sm text-destructive"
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
            !status.configured && "pointer-events-none opacity-40",
          )}
        >
          Conectar con IOL
        </a>
      </div>

      <div className="border-t border-border pt-3.5 text-xs text-muted-foreground">
        <p className="font-semibold text-foreground">
          Garantías de autorización y privacidad
        </p>
        <ul className="mt-1.5 list-disc space-y-1 pl-5 leading-relaxed text-pretty">
          <li>
            El MCP solo consulta datos de mercado, simulaciones y ejecuciones
            confirmadas (bloquea herramientas de datos personales).
          </li>
          <li>
            Consultamos tu saldo y tenencias en modo lectura vía la API de IOL
            sin acceder a tus movimientos.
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
