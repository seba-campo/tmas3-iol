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
}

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

  // 3. Scoring (0-100), normalizado contra el mejor rendimiento del grupo
  const bestReturnPct = Math.max(0, ...estimates.map((e) => e.estimate.returnPct));
  const ctx: ScoringContext = {
    amountArs: input.amountArs,
    horizonDays: input.horizonDays,
    bestReturnPct,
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
  const inflationBreakeven = calculateBreakeven(input.instruments);
  const warnings: string[] = [];
  // TODO: juntar los warnings por instrumento (prefijo "<TICKER>: ...") de calculateReturn
  //       para recommended + alternatives.
  // TODO: si inflationBreakeven !== undefined, comparar con
  //       input.assumptions.expectedMonthlyInflationPct para destacar CER o LECAP, y agregar
  //       el warning "Rendimiento real podría ser negativo con inflación alta" a las LECAP
  //       cuando breakeven < inflación esperada.
  // TODO: agregar el disclaimer "El CER tiene rezago de 1-2 meses respecto al IPC publicado".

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

/**
 * Devuelve todos los motivos de descarte de un instrumento ([] si pasa los filtros).
 */
export function getRejectionReasons(
  instrument: Instrument,
  input: EngineInput,
): RejectionReason[] {
  const reasons: RejectionReason[] = [];

  // TODO INVALID_QUOTE: tir / dirtyPrice / finalAmount no finitos (NaN, null normalizado, <= 0)
  //   o cotización "invalid" / "shown" sin TIR (el mapper de server/mcp ya debería haberla
  //   descartado o marcado).
  // TODO WRONG_CURRENCY: instrument.currency !== "ARS" (hoy el input solo trae amountArs).
  // TODO BELOW_MIN_AMOUNT: input.amountArs < (instrument.minAmount ?? DEFAULT_CAUCION_MIN_AMOUNT[currency])
  //   cuando category === "caucion".
  // TODO DURATION_EXCEEDS_HORIZON:
  //   conservative → daysToMaturity > horizonDays
  //   moderate     → daysToMaturity > horizonDays * MODERATE_HORIZON_FACTOR
  //   aggressive   → nunca se descarta por duración
  // TODO LOW_LIQUIDITY: instrument.trades < MIN_TRADES
  // TODO NEGATIVE_REAL_RETURN: category === "cer" && tir < 0 && profile === "conservative"
  // TODO RISK_TOO_HIGH: hoy la spec no define reglas por perfil más allá de la duración.

  void instrument;
  void input;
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

  // TODO por categoría:
  //   caucion → returnPct = tir * daysToMaturity / 365  (tir = rate/100, ya normalizada).
  //             Si horizonDays > 3: "Caución requiere renovación diaria".
  //   fci     → returnPct = (1 + tem) ^ (horizonDays / 30) - 1  (tem = tem30d).
  //             Warning: "Rendimiento pasado, no garantizado".
  //   lecap   → vence dentro del horizonte: returnPct = finalAmount / dirtyPrice - 1.
  //   cer     → igual que lecap pero la tir/tem es REAL: sumar la inflación del slider
  //             (docs/reglas-motor.md §8, punto 9).
  // TODO vence después del horizonte (moderado/agresivo):
  //   P_H = finalAmount / (1 + tir) ^ ((daysToMaturity - horizonDays) / 365)
  //   returnPct = P_H / dirtyPrice - 1
  //   Warnings: "Requiere venta anticipada - riesgo de precio" y
  //             "Rendimiento estimado - requiere venta anticipada".
  // TODO si leftoverDays > 0: escenario con reinversión en caución a 1 día
  //   (tasa tomada de input.instruments, nunca hardcodeada):
  //   returnPct + (1 + returnPct) * tasaCaucion1d * leftoverDays / 365
  //   Si leftoverDays > LEFTOVER_DAYS_THRESHOLD: "Requiere reinversión de días sobrantes".
  // TODO trades < LOW_LIQUIDITY_WARNING_TRADES: "Baja liquidez: pocas operaciones diarias".

  const returnPct = 0; // TODO
  return {
    returnPct,
    returnArs: input.amountArs * returnPct,
    leftoverDays,
    requiresEarlySale: leftoverDays < 0,
    warnings,
  };
}

// ---------------------------------------------------------------------------
// Scoring
// ---------------------------------------------------------------------------

/**
 * Score de 0 a 100 = base (0-50) + liquidez (5/15/25) + ajuste al horizonte (10/15/25).
 */
export function scoreInstrument(
  instrument: Instrument,
  estimate: ReturnEstimate,
  ctx: ScoringContext,
): number {
  // TODO base (0-50): 50 * max(estimate.returnPct, 0) / ctx.bestReturnPct
  //   (si bestReturnPct <= 0, base = 0).
  // TODO liquidez: ratio = ctx.amountArs / instrument.liquidityArs
  //   <= 5% → +25, <= 15% → +15, > 15% → +5 (liquidityArs <= 0 → +5).
  // TODO horizonte:
  //   vence exacto o justo antes (0 <= leftoverDays <= LEFTOVER_DAYS_THRESHOLD) → +25
  //   sobran muchos días (leftoverDays > LEFTOVER_DAYS_THRESHOLD)               → +15
  //   vence después (leftoverDays < 0)                                          → +10

  void instrument;
  void estimate;
  void ctx;
  return 0;
}

// ---------------------------------------------------------------------------
// Break-even LECAP vs CER
// ---------------------------------------------------------------------------

/**
 * Inflación mensual (en %, misma unidad que el slider) a partir de la cual conviene el CER.
 * Devuelve undefined si no hay una LECAP y un CER comparables en el input.
 */
export function calculateBreakeven(instruments: Instrument[]): number | undefined {
  // TODO: elegir el par comparable (mismo vencimiento aprox.) entre category "lecap" y "cer"
  //   con currency "ARS", válidos y con liquidez suficiente.
  // TODO: breakEvenMensual = (1 + tem_lecap) / (1 + tem_real_cer) - 1, devolver * 100.
  //   Ej. real: S29E7 (TEM 2,08%) vs X29E7 (TEM real 0,12%) → ~1,96.

  void instruments;
  return undefined;
}
