import type { Allocation, PortfolioProfile } from '@/lib/portfolio'

export type AssetAssumption = {
  expectedAnnualReturn: number
  annualVolatility: number
}

export type SimulationBand = {
  month: number
  p10: number
  p50: number
  p90: number
}

export type SimulationHolding = Allocation & AssetAssumption

export type SimulationResult = {
  currency: string
  initialAmount: number
  months: number
  paths: number
  bands: SimulationBand[]
  summary: {
    medianFinal: number
    lowFinal: number
    highFinal: number
    probabilityOfLoss: number
    expectedAnnualReturn: number
    annualVolatility: number
  }
  holdings: SimulationHolding[]
}

export type SimulationOptions = {
  paths?: number
  months?: number
  initialAmount?: number
  seed?: number
}

type AssumptionRule = {
  pattern: RegExp
  assumption: AssetAssumption
}

// Supuestos ilustrativos por tipo de activo (retorno anual esperado y volatilidad anual).
const ASSUMPTION_RULES: AssumptionRule[] = [
  { pattern: /\boro\b|gold|gld/i, assumption: { expectedAnnualReturn: 0.06, annualVolatility: 0.16 } },
  { pattern: /money market|liquidez|fondo com/i, assumption: { expectedAnnualReturn: 0.05, annualVolatility: 0.02 } },
  { pattern: /bono|renta fija|letra|lecap/i, assumption: { expectedAnnualReturn: 0.08, annualVolatility: 0.12 } },
  { pattern: /argentin|local/i, assumption: { expectedAnnualReturn: 0.15, annualVolatility: 0.45 } },
  { pattern: /internacional|cedear|desarrollad/i, assumption: { expectedAnnualReturn: 0.1, annualVolatility: 0.18 } },
]

const DEFAULT_ASSUMPTION: AssetAssumption = { expectedAnnualReturn: 0.07, annualVolatility: 0.2 }

// Correlación promedio entre activos, modelada con un factor común de mercado.
const CORRELATION = 0.35
const SQRT_CORRELATION = Math.sqrt(CORRELATION)
const SQRT_IDIOSYNCRATIC = Math.sqrt(1 - CORRELATION)

const DEFAULT_PATHS = 2000
const MIN_PATHS = 200
const MAX_PATHS = 10000
const DEFAULT_HORIZON_MONTHS = 36
const MAX_MONTHS = 120
const DEFAULT_INITIAL_AMOUNT = 1_000_000
const DEFAULT_SEED = 42

function assumptionFor(allocation: Allocation): AssetAssumption {
  const label = `${allocation.asset} ${allocation.category}`
  return ASSUMPTION_RULES.find((rule) => rule.pattern.test(label))?.assumption ?? DEFAULT_ASSUMPTION
}

function clamp(value: number, min: number, max: number) {
  return Math.min(Math.max(value, min), max)
}

// Generador determinístico (mulberry32): mismos parámetros, mismo resultado.
function createRandom(seed: number) {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let t = state
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

// Box-Muller: normal estándar a partir de dos uniformes.
function standardNormal(random: () => number) {
  const u = 1 - random()
  const v = random()
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v)
}

function percentile(sorted: Float64Array, quantile: number) {
  return sorted[Math.min(sorted.length - 1, Math.floor(quantile * (sorted.length - 1)))]
}

function toBand(month: number, values: Float64Array): SimulationBand {
  const sorted = Float64Array.from(values).sort()
  return {
    month,
    p10: Math.round(percentile(sorted, 0.1)),
    p50: Math.round(percentile(sorted, 0.5)),
    p90: Math.round(percentile(sorted, 0.9)),
  }
}

export function runMonteCarlo(profile: PortfolioProfile, options: SimulationOptions = {}): SimulationResult {
  const paths = clamp(Math.round(options.paths ?? DEFAULT_PATHS), MIN_PATHS, MAX_PATHS)
  const months = clamp(
    Math.round(options.months ?? profile.risk.horizonMonths ?? DEFAULT_HORIZON_MONTHS),
    1,
    MAX_MONTHS,
  )
  const initialAmount = options.initialAmount ?? profile.portfolio.totalAmount ?? DEFAULT_INITIAL_AMOUNT
  const random = createRandom(options.seed ?? DEFAULT_SEED)

  const holdings: SimulationHolding[] = profile.portfolio.allocations.map((allocation) => ({
    ...allocation,
    ...assumptionFor(allocation),
  }))
  const weights = holdings.map((holding) => holding.weight / 100)
  // Log-retorno mensual con media aritmética igual a expectedAnnualReturn / 12.
  const monthlyDrift = holdings.map(
    (holding) => (holding.expectedAnnualReturn - holding.annualVolatility ** 2 / 2) / 12,
  )
  const monthlyVolatility = holdings.map((holding) => holding.annualVolatility / Math.sqrt(12))

  // Rebalanceo mensual a pesos objetivo: el crecimiento de la cartera es el promedio ponderado.
  const values = new Float64Array(paths).fill(initialAmount)
  const bands: SimulationBand[] = [toBand(0, values)]

  for (let month = 1; month <= months; month++) {
    for (let path = 0; path < paths; path++) {
      const marketShock = standardNormal(random)
      let growth = 0
      for (let asset = 0; asset < holdings.length; asset++) {
        const shock = SQRT_CORRELATION * marketShock + SQRT_IDIOSYNCRATIC * standardNormal(random)
        growth += weights[asset] * Math.exp(monthlyDrift[asset] + monthlyVolatility[asset] * shock)
      }
      values[path] *= growth
    }
    bands.push(toBand(month, values))
  }

  let lossCount = 0
  for (const value of values) {
    if (value < initialAmount) lossCount++
  }

  const finalBand = bands[bands.length - 1]
  const expectedAnnualReturn = holdings.reduce(
    (sum, holding, index) => sum + weights[index] * holding.expectedAnnualReturn,
    0,
  )
  const weightedVolatility = holdings.reduce(
    (sum, holding, index) => sum + weights[index] * holding.annualVolatility,
    0,
  )
  const independentVariance = holdings.reduce(
    (sum, holding, index) => sum + (weights[index] * holding.annualVolatility) ** 2,
    0,
  )
  const annualVolatility = Math.sqrt(
    independentVariance + CORRELATION * (weightedVolatility ** 2 - independentVariance),
  )

  return {
    currency: profile.portfolio.currency,
    initialAmount,
    months,
    paths,
    bands,
    summary: {
      medianFinal: finalBand.p50,
      lowFinal: finalBand.p10,
      highFinal: finalBand.p90,
      probabilityOfLoss: Math.round((lossCount / paths) * 1000) / 10,
      expectedAnnualReturn: Math.round(expectedAnnualReturn * 1000) / 10,
      annualVolatility: Math.round(annualVolatility * 1000) / 10,
    },
    holdings,
  }
}
