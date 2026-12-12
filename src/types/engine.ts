// src/types/engine.ts

export type RiskProfile = "conservative" | "moderate" | "aggressive";

export interface EngineInput {
  amountArs: number;              // monto a invertir, en la moneda de `currency` (el nombre es histórico)
  currency: "ARS" | "USD";        // moneda seleccionada; los instrumentos de otra moneda se descartan
  horizonDays: number;            // plazo en días
  profile: RiskProfile;           // perfil de riesgo
  instruments: Instrument[];      // datos crudos del MCP
}

export interface Instrument {
  ticker: string;                 // ej: "S29E7", "X29E7"
  category: "lecap" | "cer" | "caucion" | "fci" | "bond_usd";  // lecap = curva ars-fija-soberana, cer = ars-cer-soberana, bond_usd = curvas usd-*
  daysToMaturity: number;         // campo `days` del MCP
  maturityDate: string;           // "2027-01-29"
  tir: number;                    // DECIMAL: 0.28 = 28% efectiva anual. En CER es TIR REAL (sobre inflación)
  tem: number;                    // decimal, efectiva mensual
  dirtyPrice: number;             // precio por 100 nominales
  finalAmount: number | null;     // lo que paga al vencimiento por ese precio. null en bonos con cupones (el MCP no lo informa) y en FCI/caución
  modifiedDuration: number;
  liquidityArs: number;           // campo `cash` del MCP: monto operado (en la moneda del instrumento). 0 en FCI/caución
  trades: number;                 // cantidad de operaciones del día
  currency: "ARS" | "USD";
  minAmount?: number;             // solo caución
}

export interface EngineResult {
  recommended: ScoredInstrument;
  alternatives: ScoredInstrument[];
  discarded: DiscardedInstrument[];
  inflationBreakeven?: number;    // % mensual (ej: 1.96) por encima del cual el CER rinde más que la LECAP comparable. Solo informativo
  warnings: string[];
}

export interface EstimatedCosts {
  commission: number;          // comisión/arancel estimado del bróker
  marketFee: number;           // derechos de mercado estimados
  vat: number;                 // IVA / impuestos estimados
  totalExpenses: number;       // gastos totales estimados (commission + marketFee + vat)
  totalDebit?: number;         // monto total estimado a debitar (inversión + gastos)
  expenseRatePct?: number;     // porcentaje de gastos sobre el monto (ej. 0.61 = 0,61%)
  settlement?: string;         // plazo de liquidación informado (ej. "T1")
}

export interface ScoredInstrument {
  instrument: Instrument;
  estimatedReturnArs: number;     // ganancia en pesos al plazo
  estimatedReturnPct: number;     // rendimiento % al plazo
  score: number;                  // puntaje interno
  estimatedCosts?: EstimatedCosts;
}

export interface DiscardedInstrument {
  instrument: Instrument;
  reasons: RejectionReason[];
}

export type RejectionReason =
  | "DURATION_EXCEEDS_HORIZON"    // vence después del plazo
  | "BELOW_MIN_AMOUNT"            // monto mínimo no alcanza
  | "WRONG_CURRENCY"              // moneda no compatible
  | "RISK_TOO_HIGH"               // no va con el perfil
  | "LOW_LIQUIDITY"               // poca liquidez
  | "NEGATIVE_REAL_RETURN"        // pierde contra inflación
  | "INVALID_QUOTE";              // el MCP no pudo valuarlo (state "invalid")
