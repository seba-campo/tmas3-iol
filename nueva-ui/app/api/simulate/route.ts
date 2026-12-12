import { NextResponse } from 'next/server'
import {
  isCurrency,
  isTermDays,
  isValidAmount,
  termInMonths,
  type Currency,
  type TermDays,
} from '@/lib/investment-options'
import { runMonteCarlo } from '@/lib/monte-carlo'
import { RISK_LEVELS, type RiskLevel } from '@/lib/portfolio'
import { getRecommendedPortfolio } from '@/lib/recommendations'

type SimulationRequest = {
  level: RiskLevel
  amount: number
  days: TermDays
  currency: Currency
}

function parseSimulationRequest(body: unknown): SimulationRequest | null {
  if (typeof body !== 'object' || body === null) return null

  const { level, amount, days, currency } = body as Record<string, unknown>
  if (!(RISK_LEVELS as readonly unknown[]).includes(level)) return null
  if (typeof amount !== 'number' || !isValidAmount(amount)) return null
  if (!isTermDays(days) || !isCurrency(currency)) return null

  return { level: level as RiskLevel, amount, days, currency }
}

export async function POST(request: Request) {
  let body: unknown
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: 'El cuerpo de la solicitud debe ser JSON.' }, { status: 400 })
  }

  const parsed = parseSimulationRequest(body)
  if (parsed === null) {
    return NextResponse.json(
      { error: 'Revisá el perfil, el monto, el plazo y la moneda.' },
      { status: 400 },
    )
  }

  const recommended = getRecommendedPortfolio(parsed.level)
  const profile = {
    ...recommended,
    portfolio: { ...recommended.portfolio, currency: parsed.currency },
  }

  return NextResponse.json(
    runMonteCarlo(profile, {
      initialAmount: parsed.amount,
      months: termInMonths(parsed.days),
    }),
  )
}
