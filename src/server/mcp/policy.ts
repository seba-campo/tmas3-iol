import { verifyExecutionToken } from "@/server/auth/session";
import type { McpToolPolicy } from "@/types/auth";

export const READ_ONLY_TOOLS = new Set<string>([
  "get_yield_curves",
  "get_yield_curve",
  "get_yield_curve_instruments",
  "get_fixed_income_analytics",
  "get_caucion_rates",
  "get_caucion_rate",
  "get_fci_funds",
  "get_asset_info",
  "get_asset_quote",
  "get_ddjj",
  "get_price_history",
  "simulate_fixed_income_by_amount",
  "validate_order",
  "validate_caucion",
  "validate_fci_subscription",
<<<<<<< HEAD
  "get_balance",
  "get_portfolio",
=======
  "accept_ddjj",
  "subscribe_fci",
>>>>>>> main
]);

export const EXECUTION_TOOLS = new Set<string>([
  "place_order",
  "place_caucion",
  "subscribe_fci",
  "accept_ddjj",
]);

export const FORBIDDEN_TOOLS = new Set<string>([
  "get_activities",
]);

export type McpAuthorizationErrorCode =
  | "FORBIDDEN_PERSONAL_DATA"
  | "UNKNOWN_TOOL"
  | "EXECUTION_CONFIRMATION_REQUIRED"
  | "INVALID_EXECUTION_CONFIRMATION";

export class McpAuthorizationError extends Error {
  public readonly status = 403;
  public readonly code: McpAuthorizationErrorCode;

  constructor(code: McpAuthorizationErrorCode, message: string) {
    super(message);
    this.name = "McpAuthorizationError";
    this.code = code;
  }
}

export interface ToolAuthorizationOptions {
  executionToken?: string;
  ticker?: string;
  amount?: number;
  currency?: "ARS" | "USD";
}

export function getToolPolicy(toolName: string): McpToolPolicy {
  if (FORBIDDEN_TOOLS.has(toolName)) {
    return "forbidden";
  }
  if (READ_ONLY_TOOLS.has(toolName)) {
    return "read";
  }
  if (EXECUTION_TOOLS.has(toolName)) {
    return "execute";
  }
  return "forbidden";
}

/**
 * Aplica los guardrails de autorización antes de cualquier llamada al MCP de IOL:
 * - Regla 6: `get_balance` y `get_portfolio` están habilitados en solo lectura para mostrar el resumen de cuenta del usuario autenticado; `get_activities` permanece bloqueado y se aplica default-deny.
 * - Regla 7: exige token de confirmación firmado emitido tras simular para herramientas de ejecución.
 */
export function assertToolAuthorized(
  toolName: string,
  options?: ToolAuthorizationOptions,
): void {
  if (FORBIDDEN_TOOLS.has(toolName)) {
    throw new McpAuthorizationError(
      "FORBIDDEN_PERSONAL_DATA",
      `La herramienta '${toolName}' está prohibida por política de privacidad (Regla 6: sin acceso a datos personales).`,
    );
  }

  const policy = getToolPolicy(toolName);
  if (policy === "forbidden") {
    throw new McpAuthorizationError(
      "UNKNOWN_TOOL",
      `La herramienta '${toolName}' no está habilitada en la allowlist del MCP.`,
    );
  }

  if (policy === "execute") {
    const token = options?.executionToken;
    if (!token) {
      throw new McpAuthorizationError(
        "EXECUTION_CONFIRMATION_REQUIRED",
        `La herramienta de ejecución '${toolName}' requiere una simulación previa y confirmación explícita del usuario (Regla 7).`,
      );
    }

    const payload = verifyExecutionToken(token);
    if (!payload || payload.tool !== toolName) {
      throw new McpAuthorizationError(
        "INVALID_EXECUTION_CONFIRMATION",
        "El token de confirmación de ejecución es inválido, expiró o no coincide con la operación.",
      );
    }

    if (options?.ticker !== undefined && payload.ticker !== options.ticker) {
      throw new McpAuthorizationError(
        "INVALID_EXECUTION_CONFIRMATION",
        "El token de confirmación no coincide con el ticker a ejecutar.",
      );
    }

    if (options?.amount !== undefined && payload.amount !== options.amount) {
      throw new McpAuthorizationError(
        "INVALID_EXECUTION_CONFIRMATION",
        "El token de confirmación no coincide con el monto simulado.",
      );
    }

    if (
      options?.currency !== undefined &&
      payload.currency !== options.currency
    ) {
      throw new McpAuthorizationError(
        "INVALID_EXECUTION_CONFIRMATION",
        "El token de confirmación no coincide con la moneda simulada.",
      );
    }
  }
}
