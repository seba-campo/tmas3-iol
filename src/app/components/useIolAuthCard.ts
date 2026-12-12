"use client";

import { useState } from "react";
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

export function useIolAuthCard({
  initialStatus,
  status: controlledStatus,
  onStatusChange,
  authFeedback,
}: UseIolAuthCardParams) {
  const [internalStatus, setInternalStatus] =
    useState<AuthStatus>(initialStatus);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const status = controlledStatus ?? internalStatus;
  const feedback = authFeedback ? FEEDBACK_MESSAGES[authFeedback] : undefined;
  const formattedExpiry = formatExpiry(status.expiresAt);

  function updateStatus(nextStatus: AuthStatus) {
    setInternalStatus(nextStatus);
    onStatusChange?.(nextStatus);
  }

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
