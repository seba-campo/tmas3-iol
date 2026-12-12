export const RISK_LEVELS = ['conservador', 'moderado', 'agresivo'] as const

export type RiskLevel = (typeof RISK_LEVELS)[number]

export type Allocation = {
  asset: string
  category: string
  weight: number
  rationale?: string
}

export type PortfolioProfile = {
  client?: { name: string }
  risk: {
    level: RiskLevel
    score: number
    horizonMonths?: number
    summary: string
  }
  portfolio: {
    totalAmount?: number
    currency: string
    allocations: Allocation[]
  }
}

type UnknownRecord = Record<string, unknown>

function isRecord(value: unknown): value is UnknownRecord {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isRiskLevel(value: unknown): value is RiskLevel {
  return typeof value === 'string' && (RISK_LEVELS as readonly string[]).includes(value)
}

function parseAllocation(item: unknown, position: number): Allocation {
  if (!isRecord(item) || typeof item.asset !== 'string' || typeof item.weight !== 'number') {
    throw new Error(`La posición ${position} necesita "asset" y "weight" numérico.`)
  }

  return {
    asset: item.asset,
    category: typeof item.category === 'string' ? item.category : 'Sin categoría',
    weight: item.weight,
    rationale: typeof item.rationale === 'string' ? item.rationale : undefined,
  }
}

export function parsePortfolioProfile(source: string): PortfolioProfile {
  let data: unknown
  try {
    data = JSON.parse(source)
  } catch {
    throw new Error('El texto no es JSON válido.')
  }

  if (!isRecord(data) || !isRecord(data.risk) || !isRecord(data.portfolio)) {
    throw new Error('El JSON debe incluir los objetos "risk" y "portfolio".')
  }

  const { risk, portfolio } = data
  const { level, score, summary, horizonMonths } = risk

  if (!isRiskLevel(level)) {
    throw new Error(`"risk.level" debe ser ${RISK_LEVELS.join(', ')}.`)
  }
  if (typeof score !== 'number' || score < 1 || score > 5) {
    throw new Error('"risk.score" debe ser un número entre 1 y 5.')
  }
  if (typeof summary !== 'string') {
    throw new Error('"risk.summary" debe ser texto.')
  }
  if (!Array.isArray(portfolio.allocations) || portfolio.allocations.length === 0) {
    throw new Error('"portfolio.allocations" debe tener al menos una posición.')
  }

  const allocations = portfolio.allocations.map((item, index) => parseAllocation(item, index + 1))
  const totalWeight = allocations.reduce((sum, item) => sum + item.weight, 0)
  if (Math.abs(totalWeight - 100) > 0.5) {
    throw new Error(`Las ponderaciones suman ${formatNumber(totalWeight)}% y deben sumar 100%.`)
  }

  const client = isRecord(data.client) && typeof data.client.name === 'string'
    ? { name: data.client.name }
    : undefined

  return {
    client,
    risk: {
      level,
      score,
      horizonMonths: typeof horizonMonths === 'number' ? horizonMonths : undefined,
      summary,
    },
    portfolio: {
      totalAmount: typeof portfolio.totalAmount === 'number' ? portfolio.totalAmount : undefined,
      currency: typeof portfolio.currency === 'string' ? portfolio.currency : 'ARS',
      allocations,
    },
  }
}

function formatNumber(value: number) {
  return value.toLocaleString('es-AR', { maximumFractionDigits: 1 })
}

export function formatPercent(value: number) {
  return `${formatNumber(value)}%`
}

export function formatCurrency(amount: number, currency: string) {
  return new Intl.NumberFormat('es-AR', {
    style: 'currency',
    currency,
    maximumFractionDigits: 0,
  }).format(amount)
}

export const SAMPLE_PROFILE_JSON = JSON.stringify(
  {
    client: { name: 'Cliente demo' },
    risk: {
      level: 'moderado',
      score: 3.4,
      horizonMonths: 36,
      summary:
        'Tolera caídas temporales de hasta 15% a cambio de un crecimiento superior a la renta fija. Prioriza liquidez en el corto plazo y diversificación entre activos locales e internacionales.',
    },
    portfolio: {
      totalAmount: 5000000,
      currency: 'ARS',
      allocations: [
        {
          asset: 'AL30',
          category: 'Bono soberano en dólares',
          weight: 30,
          rationale: 'Renta fija con cupón y alta liquidez.',
        },
        {
          asset: 'Fondo money market',
          category: 'Fondo común de inversión',
          weight: 20,
          rationale: 'Reserva para gastos y oportunidades.',
        },
        {
          asset: 'GGAL / YPFD',
          category: 'Acciones argentinas líderes',
          weight: 20,
          rationale: 'Exposición local con alta bursatilidad.',
        },
        {
          asset: 'SPY / QQQ (CEDEAR)',
          category: 'Renta variable internacional',
          weight: 20,
          rationale: 'Crecimiento diversificado en mercados desarrollados.',
        },
        {
          asset: 'GLD (CEDEAR)',
          category: 'Oro',
          weight: 10,
          rationale: 'Cobertura frente a volatilidad y pérdida de poder adquisitivo.',
        },
      ],
    },
  },
  null,
  2,
)
