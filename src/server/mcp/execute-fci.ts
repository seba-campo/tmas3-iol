// src/server/mcp/execute-fci.ts
//
// Suscripción a un FCI en dos pasos (Regla 7: solo después de simular + confirmar):
//   validate_fci_subscription({ asset, amount }) -> validation_id
//   subscribe_fci({ validation_id })

import type { ScopedMcpToolCaller } from "./client";

interface ToolCallResult {
  isError?: boolean;
  structuredContent?: unknown;
  content?: Array<{ type: string; text?: string }>;
}

export interface SubscribeFciParams {
  asset: string;
  amount: number;
  /** Token de confirmación firmado emitido tras la simulación. */
  executionToken: string;
}

function parsePayload(tool: string, result: ToolCallResult): Record<string, unknown> {
  if (result.isError) {
    throw new Error(`MCP ${tool} devolvió error: ${JSON.stringify(result.content)}`);
  }
  if (result.structuredContent !== undefined) {
    return result.structuredContent as Record<string, unknown>;
  }
  const text = result.content?.find((c) => c.type === "text")?.text;
  if (text === undefined) throw new Error(`MCP ${tool}: respuesta sin contenido de texto`);
  return JSON.parse(text) as Record<string, unknown>;
}

export async function subscribeFci(
  call: ScopedMcpToolCaller,
  { asset, amount, executionToken }: SubscribeFciParams,
): Promise<unknown> {
  const validation = parsePayload(
    "validate_fci_subscription",
    await call<ToolCallResult>("validate_fci_subscription", { asset, amount }),
  );

  const validationId = validation.validation_id;
  if (typeof validationId !== "string" || validationId === "") {
    throw new Error("validate_fci_subscription no devolvió validation_id");
  }

  const result = await call<ToolCallResult>(
    "subscribe_fci",
    { validation_id: validationId },
    { executionToken, ticker: asset, amount },
  );
  return parsePayload("subscribe_fci", result);
}
