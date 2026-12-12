"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import type { AuthStatus } from "@/types/auth";

export type FeedbackTone = "success" | "warn" | "error";

export interface AuthFeedback {
  tone: FeedbackTone;
  text: string;
}

export interface UseIolAuthCardParams {
  initialStatus: AuthStatus;
  status?: AuthStatus;
  onStatusChange?: (status: AuthStatus) => void;
  authFeedback?: string;
}

const FEEDBACK_MESSAGES: Record<string, AuthFeedback> = {
  connected: {
    tone: "success",
    text: "Sesión conectada con IOL correctamente.",
  },
  denied: {
    tone: "warn",
    text: "Autorización cancelada en IOL. Podés volver a intentarlo cuando quieras.",
  },
  error: {
    tone: "error",
    text: "No se pudo completar la autenticación con IOL. Intentá nuevamente.",
  },
  config_error: {
    tone: "error",
    text: "Falta configurar SESSION_SECRET en .env (mínimo 16 caracteres) para habilitar las sesiones.",
  },
};

function formatExpiry(expiresAt?: number): string | null {
  if (!expiresAt) return null;
  try {
    return new Intl.DateTimeFormat("es-AR", {
      dateStyle: "short",
      timeStyle: "short",
    }).format(new Date(expiresAt));
  } catch {
    return new Date(expiresAt).toISOString();
  }
}

function clearAuthQueryParam(): void {
  if (typeof window === "undefined") return;
  const url = new URL(window.location.href);
  if (!url.searchParams.has("auth")) return;
  url.searchParams.delete("auth");
  const nextUrl = `${url.pathname}${url.search}${url.hash}`;
  window.history.replaceState(null, "", nextUrl);
}

export function useIolAuthCard({
  initialStatus,
  status: controlledStatus,
  onStatusChange,
  authFeedback,
}: UseIolAuthCardParams) {
  const router = useRouter();
  const [internalStatus, setInternalStatus] =
    useState<AuthStatus>(initialStatus);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<AuthFeedback | undefined>(() => {
    if (!authFeedback) return undefined;
    if (authFeedback === "connected" && !initialStatus.authenticated) {
      return undefined;
    }
    return FEEDBACK_MESSAGES[authFeedback];
  });
  const [formattedExpiry, setFormattedExpiry] = useState<string | null>(null);

  const onStatusChangeRef = useRef(onStatusChange);
  onStatusChangeRef.current = onStatusChange;

  const status = controlledStatus ?? internalStatus;

  function updateStatus(nextStatus: AuthStatus) {
    setInternalStatus(nextStatus);
    onStatusChangeRef.current?.(nextStatus);
  }

  useEffect(() => {
    setInternalStatus(initialStatus);
  }, [
    initialStatus.authenticated,
    initialStatus.configured,
    initialStatus.expiresAt,
  ]);

  useEffect(() => {
    setFormattedExpiry(formatExpiry(status.expiresAt));
  }, [status.expiresAt]);

  useEffect(() => {
    clearAuthQueryParam();

    let cancelled = false;
    async function syncStatus() {
      try {
        const res = await fetch("/api/auth/iol/status", {
          method: "GET",
          cache: "no-store",
        });
        if (!res.ok || cancelled) return;
        const nextStatus = (await res.json()) as AuthStatus;
        if (cancelled) return;
        updateStatus(nextStatus);
        if (!nextStatus.authenticated) {
          setFeedback((prev) =>
            prev?.text === FEEDBACK_MESSAGES.connected.text ? undefined : prev,
          );
        }
      } catch {
        // Silencioso en sincronización inicial; el usuario puede reintentar manualmente.
      }
    }

    void syncStatus();
    return () => {
      cancelled = true;
    };
  }, []);

  async function handleRefreshStatus() {
    setBusy(true);
    setActionError(null);
    try {
      const res = await fetch("/api/auth/iol/status", {
        method: "GET",
        cache: "no-store",
      });
      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      }
      const nextStatus = (await res.json()) as AuthStatus;
      updateStatus(nextStatus);
      if (!nextStatus.authenticated) {
        setFeedback(undefined);
        clearAuthQueryParam();
      }
      router.refresh();
    } catch {
      setActionError("No se pudo verificar el estado de la sesión.");
    } finally {
      setBusy(false);
    }
  }

  async function handleLogout() {
    setBusy(true);
    setActionError(null);
    try {
      const res = await fetch("/api/auth/iol/logout", {
        method: "POST",
        cache: "no-store",
      });
      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      }
      updateStatus({
        authenticated: false,
        configured: status.configured,
      });
      clearAuthQueryParam();
      setFeedback({
        tone: "warn",
        text: "Sesión desconectada correctamente.",
      });
      router.refresh();
    } catch {
      setActionError("No se pudo cerrar la sesión.");
    } finally {
      setBusy(false);
    }
  }

  return {
    status,
    busy,
    actionError,
    feedback,
    formattedExpiry,
    handleRefreshStatus,
    handleLogout,
  };
}
