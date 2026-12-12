// src/server/engine/index.ts
//
// Motor de reglas: puro cálculo, SIN IA. Recibe un EngineInput, devuelve un EngineResult.
// Spec completa en docs/reglas-motor.md. Esto es solo el esqueleto: cada TODO marca
// dónde va la lógica.

import type {
  DiscardedInstrument,
  EngineInput,
  EngineResult,
  Instrument,
  RejectionReason,
  RiskProfile,
  ScoredInstrument,
} from "../../types/engine";

// ---------------------------------------------------------------------------
// Constantes de reglas de negocio (docs/reglas-motor.md). NO son datos de mercado.
// ---------------------------------------------------------------------------

export const MIN_TRADES = 5;                    // trades < 5  → LOW_LIQUIDITY
export const LOW_LIQUIDITY_WARNING_TRADES = 20; // trades < 20 → warning
export const MODERATE_HORIZON_FACTOR = 1.5;     // moderado acepta vencer hasta horizonDays * 1.5
export const LEFTOVER_DAYS_THRESHOLD = 5;       // gap > 5 días → "sobran muchos días"
export const ALTERNATIVE_SCORE_RATIO = 0.5;     // alternativa: score > 50% del máximo
export const DEFAULT_CAUCION_MIN_AMOUNT = { ARS: 100_000, USD: 100 } as const;

// ---------------------------------------------------------------------------
// Tipos internos del motor
// ---------------------------------------------------------------------------

export interface FilterResult {
  eligible: Instrument[];
  discarded: DiscardedInstrument[];
}

export interface ReturnEstimate {
  returnPct: number;                  // escenario sin reinversión (va a ScoredInstrument.estimatedReturnPct)
  returnArs: number;
  returnPctWithReinvestment?: number; // solo si vence antes del horizonte y hay tasa de caución a 1 día
  returnArsWithReinvestment?: number;
  leftoverDays: number;               // horizonDays - daysToMaturity (negativo si vence después)
  requiresEarlySale: boolean;         // vence después del horizonte
  warnings: string[];
}

export interface ScoringContext {
  amountArs: number;
  horizonDays: number;
  bestReturnPct: number;              // mejor returnPct del grupo que pasó los filtros
  profile?: RiskProfile;              // perfil de riesgo; default "conservative"
}

/** Pesos máximos del score por perfil (suman 100): rendimiento + liquidez + horizonte. */
export const SCORE_WEIGHTS: Record<RiskProfile, { base: number; liquidity: number; horizon: number }> = {
  conservative: { base: 50, liquidity: 25, horizon: 25 },
  moderate: { base: 60, liquidity: 20, horizon: 20 },
  aggressive: { base: 70, liquidity: 15, horizon: 15 },
};

// ---------------------------------------------------------------------------
// Función principal
// ---------------------------------------------------------------------------

/**
 * Pipeline: filtrar → calcular rendimiento → puntuar → semáforo (verde/amarillo/rojo).
 */
export function evaluate(input: EngineInput): EngineResult {
  // 1. Filtros de descarte (rojo)
  const { eligible, discarded } = filterInstruments(input);

  // 2. Rendimiento estimado al plazo de cada instrumento que pasó los filtros
  const estimates = eligible.map((instrument) => ({
    instrument,
    estimate: calculateReturn(instrument, input),
  }));
  const warningsByInstrument = new Map<Instrument, string[]>(
    estimates.map(({ instrument, estimate }) => [instrument, estimate.warnings]),
  );

  // 3. Scoring (0-100), normalizado contra el mejor rendimiento del grupo
  const bestReturnPct = Math.max(0, ...estimates.map((e) => e.estimate.returnPct));
  const ctx: ScoringContext = {
    amountArs: input.amountArs,
    horizonDays: input.horizonDays,
    bestReturnPct,
    profile: input.profile,
  };
  const scored: ScoredInstrument[] = estimates
    .map(({ instrument, estimate }) => ({
      instrument,
      estimatedReturnArs: estimate.returnArs,
      estimatedReturnPct: estimate.returnPct,
      score: scoreInstrument(instrument, estimate, ctx),
    }))
    .sort((a, b) => b.score - a.score);

  // 4. Semáforo: verde = mayor score, amarillo = score > 50% del máximo
  const [recommended, ...rest] = scored;
  if (!recommended) {
    // TODO: decidir cómo informar "sin candidatos viables" (docs/reglas-motor.md §8, punto 14).
    throw new Error("No hay instrumentos viables para los parámetros dados");
  }
  const alternatives = rest.filter(
    (s) => s.score > recommended.score * ALTERNATIVE_SCORE_RATIO,
  );

  // 5. Break-even LECAP vs CER (solo ARS) y warnings
  const inflationBreakeven =
    input.currency === "ARS" ? calculateBreakeven(input.instruments) : undefined;
  const warnings: string[] = [];
  const shown = [recommended, ...alternatives];
  for (const s of shown) {
    for (const w of warningsByInstrument.get(s.instrument) ?? []) {
      warnings.push(`${s.instrument.ticker}: ${w}`);
    }
  }
  // El break-even es solo informativo: no hay expectativa de inflación del usuario contra qué compararlo.
  if (inflationBreakeven !== undefined) {
    warnings.push(
      `Si la inflación mensual supera ${inflationBreakeven.toFixed(2)}%, el bono CER rinde más que la LECAP comparable`,
    );
  }
  if (shown.some((s) => s.instrument.category === "cer")) {
    warnings.push("El CER tiene rezago de 1-2 meses respecto al IPC publicado");
  }

  return { recommended, alternatives, discarded, inflationBreakeven, warnings };
}

// ---------------------------------------------------------------------------
// Filtros de descarte
// ---------------------------------------------------------------------------

/**
 * Separa los instrumentos en elegibles y descartados (cada descartado con sus motivos).
 */
export function filterInstruments(input: EngineInput): FilterResult {
  const eligible: Instrument[] = [];
  const discarded: DiscardedInstrument[] = [];

  for (const instrument of input.instruments) {
    const reasons = getRejectionReasons(instrument, input);
    if (reasons.length === 0) eligible.push(instrument);
    else discarded.push({ instrument, reasons });
  }

  return { eligible, discarded };
}

/** tir / dirtyPrice finitos (y > 0 el precio); finalAmount, si existe, finito y > 0. */
function hasValidQuote(i: Instrument): boolean {
  return (
    Number.isFinite(i.tir) &&
    Number.isFinite(i.dirtyPrice) &&
    i.dirtyPrice > 0 &&
    (i.finalAmount === null || (Number.isFinite(i.finalAmount) && i.finalAmount > 0))
  );
}

/**
 * Devuelve todos los motivos de descarte de un instrumento ([] si pasa los filtros).
 */
export function getRejectionReasons(
  instrument: Instrument,
  input: EngineInput,
): RejectionReason[] {
  const reasons: RejectionReason[] = [];

  const { category } = instrument;
  const isBond = category === "lecap" || category === "cer" || category === "bond_usd";

  if (!hasValidQuote(instrument)) reasons.push("INVALID_QUOTE");
  if (instrument.currency !== input.currency) reasons.push("WRONG_CURRENCY");
  if (category === "caucion") {
    const min = instrument.minAmount ?? DEFAULT_CAUCION_MIN_AMOUNT[instrument.currency];
    if (input.amountArs < min) reasons.push("BELOW_MIN_AMOUNT");
  }
  // FCI no tiene vencimiento (rescate a demanda): no aplica el filtro de duración.
  if (category !== "fci") {
    const maxDays =
      input.profile === "conservative"
        ? input.horizonDays
        : input.profile === "moderate"
          ? input.horizonDays * MODERATE_HORIZON_FACTOR
          : Infinity;
    if (instrument.daysToMaturity > maxDays) reasons.push("DURATION_EXCEEDS_HORIZON");
  }
  // Caución y FCI no tienen `trades`/`cash` en el MCP: la regla de liquidez es solo para bonos.
  if (isBond && instrument.trades < MIN_TRADES) reasons.push("LOW_LIQUIDITY");
  if (category === "cer" && instrument.tir < 0 && input.profile === "conservative") {
    reasons.push("NEGATIVE_REAL_RETURN");
  }
  // RISK_TOO_HIGH: la spec no define reglas por perfil más allá de la duración.

  return reasons;
}

// ---------------------------------------------------------------------------
// Rendimiento estimado al plazo
// ---------------------------------------------------------------------------

/**
 * Rendimiento estimado del instrumento al horizonte del usuario.
 */
export function calculateReturn(
  instrument: Instrument,
  input: EngineInput,
): ReturnEstimate {
  const leftoverDays = input.horizonDays - instrument.daysToMaturity;
  const warnings: string[] = [];

  const { category, daysToMaturity: days } = instrument;
  const h = input.horizonDays;
  let returnPct: number;
  let requiresReinvestmentScenario = false;

  if (category === "caucion") {
    returnPct = (instrument.tir * days) / 365;
    if (h > 3) warnings.push("Caución requiere renovación diaria");
  } else if (category === "fci") {
    returnPct = Math.pow(1 + instrument.tem, h / 30) - 1;
    warnings.push("Rendimiento pasado, no garantizado");
  } else {
    // Bonos (lecap / cer / bond_usd). Sin finalAmount (bonos con cupones) se proyecta con TIR constante.
    let growth: number; // 1 + rendimiento (real en CER) hasta el horizonte o hasta el vencimiento
    if (days <= h) {
      growth =
        instrument.finalAmount !== null
          ? instrument.finalAmount / instrument.dirtyPrice
          : Math.pow(1 + instrument.tir, days / 365);
      requiresReinvestmentScenario = true;
    } else {
      // Vence después: se vende en el horizonte asumiendo TIR constante.
      const exitPrice =
        instrument.finalAmount !== null
          ? instrument.finalAmount / Math.pow(1 + instrument.tir, (days - h) / 365)
          : instrument.dirtyPrice * Math.pow(1 + instrument.tir, h / 365);
      growth = exitPrice / instrument.dirtyPrice;
      warnings.push("Requiere venta anticipada - riesgo de precio");
      warnings.push("Rendimiento estimado - requiere venta anticipada");
    }
    // En CER la tir/tem es REAL (sobre inflación) y no hay expectativa de inflación para pasarla a
    // nominal: el rendimiento queda en términos reales y no es comparable 1 a 1 con una LECAP.
    if (category === "cer") warnings.push("Rendimiento real: no incluye la inflación (CER)");
    returnPct = growth - 1;
  }

  const estimate: ReturnEstimate = {
    returnPct,
    returnArs: input.amountArs * returnPct,
    leftoverDays,
    requiresEarlySale: leftoverDays < 0,
    warnings,
  };

  // Escenario con reinversión de los días sobrantes en caución a 1 día (tasa tomada del input).
  if (requiresReinvestmentScenario && leftoverDays > 0) {
    const rate1d = caucion1dRate(input);
    if (rate1d !== undefined) {
      const withReinv = returnPct + (1 + returnPct) * rate1d * (leftoverDays / 365);
      estimate.returnPctWithReinvestment = withReinv;
      estimate.returnArsWithReinvestment = input.amountArs * withReinv;
    }
    if (leftoverDays > LEFTOVER_DAYS_THRESHOLD) warnings.push("Requiere reinversión de días sobrantes");
  }

  if (
    (category === "lecap" || category === "cer" || category === "bond_usd") &&
    instrument.trades < LOW_LIQUIDITY_WARNING_TRADES
  ) {
    warnings.push("Baja liquidez: pocas operaciones diarias");
  }

  return estimate;
}

/** Tasa (decimal anual) de la caución a 1 día de la moneda del input, si el MCP la informó. */
function caucion1dRate(input: EngineInput): number | undefined {
  const c = input.instruments.find(
    (i) =>
      i.category === "caucion" &&
      i.daysToMaturity === 1 &&
      i.currency === input.currency &&
      Number.isFinite(i.tir),
  );
  return c?.tir;
}

// ---------------------------------------------------------------------------
// Scoring
// ---------------------------------------------------------------------------

/**
 * Score de 0 a 100 = rendimiento + liquidez + ajuste al horizonte. Los pesos máximos
 * dependen del perfil (SCORE_WEIGHTS); los buckets de liquidez (5/15/25) y horizonte
 * (10/15/25) se escalan proporcionalmente al peso máximo del perfil.
 */
export function scoreInstrument(
  instrument: Instrument,
  estimate: ReturnEstimate,
  ctx: ScoringContext,
): number {
  const w = SCORE_WEIGHTS[ctx.profile ?? "conservative"];
  const scale = (points: number) => (points / 25) * (w.liquidity); // liquidez y horizonte pesan igual
  const base = ctx.bestReturnPct > 0 ? (w.base * Math.max(estimate.returnPct, 0)) / ctx.bestReturnPct : 0;

  // Caución y FCI son de rescate a demanda y el MCP no informa su liquidez: se tratan como la mejor.
  const onDemand = instrument.category === "caucion" || instrument.category === "fci";
  let liquidity = 5;
  if (onDemand) {
    liquidity = 25;
  } else if (instrument.liquidityArs > 0) {
    const ratio = ctx.amountArs / instrument.liquidityArs;
    liquidity = ratio <= 0.05 ? 25 : ratio <= 0.15 ? 15 : 5;
  }

  let horizon: number;
  if (instrument.category === "fci") horizon = 25; // sin vencimiento: se ajusta a cualquier plazo
  else if (estimate.leftoverDays < 0) horizon = 10;
  else if (estimate.leftoverDays <= LEFTOVER_DAYS_THRESHOLD) horizon = 25;
  else horizon = 15;

  return Math.min(100, Math.max(0, base + scale(liquidity) + scale(horizon)));
}

// ---------------------------------------------------------------------------
// Break-even LECAP vs CER
// ---------------------------------------------------------------------------

/**
 * Inflación mensual (en %, misma unidad que el slider) a partir de la cual conviene el CER.
 * Devuelve undefined si no hay una LECAP y un CER comparables en el input.
 */
export function calculateBreakeven(instruments: Instrument[]): number | undefined {
  const valid = (i: Instrument) =>
    i.currency === "ARS" &&
    Number.isFinite(i.tem) &&
    Number.isFinite(i.tir) &&
    i.trades >= MIN_TRADES &&
    i.daysToMaturity > 0;
  const lecaps = instruments.filter((i) => i.category === "lecap" && valid(i));
  const cers = instruments.filter((i) => i.category === "cer" && valid(i));

  // Par con vencimientos más cercanos; a igualdad, el más líquido.
  let best: { lecap: Instrument; cer: Instrument; gap: number; liq: number } | undefined;
  for (const lecap of lecaps) {
    for (const cer of cers) {
      const gap = Math.abs(lecap.daysToMaturity - cer.daysToMaturity);
      const liq = Math.min(lecap.liquidityArs, cer.liquidityArs);
      if (!best || gap < best.gap || (gap === best.gap && liq > best.liq)) best = { lecap, cer, gap, liq };
    }
  }
  if (!best) return undefined;
  return ((1 + best.lecap.tem) / (1 + best.cer.tem) - 1) * 100;
}
