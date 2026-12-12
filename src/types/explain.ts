import type { EngineResult } from "@/types/engine";

/** Body de POST /api/explain. */
export interface ExplainRequest {
  amount: number;
  currency: "ARS" | "USD";
  horizonDays: number;
  profile: "Conservador" | "Moderado" | "Agresivo";
  engineResult: EngineResult;
  selectedTicker?: string;        // opción elegida; si falta, se explica la recomendada
}

export interface ExplainResponse {
  explanation: string;
}
