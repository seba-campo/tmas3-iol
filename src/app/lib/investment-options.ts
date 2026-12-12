import type {
  Instrument,
  RejectionReason,
  RiskProfile,
} from "@/types/engine";

export const CURRENCIES = ["ARS", "USD"] as const;
export type Currency = Instrument["currency"];

export const TERM_DAYS = [30, 60, 90] as const;
export type TermDays = number;

export const DEFAULT_TERM_DAYS: TermDays = 30;
export const MAX_TERM_DAYS = 3650;

export const AMOUNT_PRESETS: Record<Currency, readonly number[]> = {
  ARS: [500_000, 1_000_000, 2_000_000],
  USD: [500, 1_000, 2_000],
};

const MAX_AMOUNT = 1_000_000_000_000;

export function defaultAmountFor(currency: Currency): number {
  return AMOUNT_PRESETS[currency][1];
}

export function isValidAmount(amount: number): boolean {
  return Number.isFinite(amount) && amount > 0 && amount <= MAX_AMOUNT;
}

export function isTermDays(value: unknown): value is TermDays {
  return (
    typeof value === "number" &&
    Number.isInteger(value) &&
    value >= 1 &&
    value <= MAX_TERM_DAYS
  );
}

export interface ProfileOption {
  level: RiskProfile;
  label: string;
  description: string;
}

export const PROFILE_OPTIONS: readonly ProfileOption[] = [
  {
    level: "conservative",
    label: "Conservador",
    description:
      "Prioriza preservar el capital y vencer dentro de tu plazo. Evita ventas anticipadas y rendimientos reales negativos.",
  },
  {
    level: "moderate",
    label: "Moderado",
    description:
      "Equilibra rendimiento y plazo. Acepta instrumentos que venzan hasta un 50% más allá de tu horizonte.",
  },
  {
    level: "aggressive",
    label: "Agresivo",
    description:
      "Prioriza mayor rendimiento esperado sin limitar el vencimiento, aceptando venta anticipada y volatilidad de precio.",
  },
];

export const PROFILE_LABELS: Record<RiskProfile, string> = {
  conservative: "Conservador",
  moderate: "Moderado",
  aggressive: "Agresivo",
};

export const CATEGORY_LABELS: Record<Instrument["category"], string> = {
  lecap: "LECAP / BONCAP",
  cer: "Bono CER",
  caucion: "Caución",
  fci: "FCI",
  bond_usd: "Bono USD",
};

export const REJECTION_REASON_LABELS: Record<RejectionReason, string> = {
  DURATION_EXCEEDS_HORIZON: "Vence después del plazo permitido",
  BELOW_MIN_AMOUNT: "Monto menor al mínimo requerido",
  WRONG_CURRENCY: "Moneda incompatible",
  RISK_TOO_HIGH: "Riesgo incompatible con el perfil",
  LOW_LIQUIDITY: "Poca liquidez diaria",
  NEGATIVE_REAL_RETURN: "Rendimiento real negativo",
  INVALID_QUOTE: "Cotización inválida o sin tasa",
};

export function formatCurrency(
  amount: number,
  currency: Currency,
  maxDecimals?: number,
): string {
  const decimals = maxDecimals ?? (currency === "USD" ? 2 : 0);
  return new Intl.NumberFormat("es-AR", {
    style: "currency",
    currency,
    maximumFractionDigits: decimals,
  }).format(amount);
}

/**
 * Formatea un valor ya expresado en puntos porcentuales (ej. `3.4` -> `"3,4%"`).
 * Los campos decimales del motor (`tir`, `tem`, `estimatedReturnPct`) deben multiplicarse por 100 antes.
 */
export function formatPercent(pctValue: number, maxDecimals = 2): string {
  const formatted = pctValue.toLocaleString("es-AR", {
    maximumFractionDigits: maxDecimals,
  });
  return `${formatted}%`;
}
