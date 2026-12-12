import type { EngineResult } from "@/types/engine";

/** Body de POST /api/explain. */
export interface ExplainRequest {
  amount: number;
  currency: "ARS" | "USD";
  horizonDays: number;
  profile: "Conservador" | "Moderado" | "Agresivo";
  engineResult: EngineResult;
}

export interface ExplainResponse {
  explanation: string;
}
