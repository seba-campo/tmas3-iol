import type { Allocation } from '@/lib/portfolio'

type CommissionRule = {
  pattern: RegExp
  rate: number
}

// Tasas ilustrativas de comisión del broker por tipo de activo, no el arancel oficial.
const COMMISSION_RULES: CommissionRule[] = [
  { pattern: /money market|fondo com/i, rate: 0 },
  { pattern: /bono|renta fija|letra|lecap/i, rate: 0.005 },
]
const DEFAULT_COMMISSION_RATE = 0.006

export type CommissionLine = {
  asset: string
  category: string
  amount: number
  rate: number
  commission: number
}

export type CommissionSummary = {
  lines: CommissionLine[]
  invested: number
  totalCommission: number
  totalCost: number
}

function commissionRateFor(allocation: Allocation) {
  const label = `${allocation.asset} ${allocation.category}`
  return COMMISSION_RULES.find((rule) => rule.pattern.test(label))?.rate ?? DEFAULT_COMMISSION_RATE
}

export function estimateCommissions(allocations: Allocation[], amount: number): CommissionSummary {
  const lines = allocations.map<CommissionLine>((allocation) => {
    const allocated = (amount * allocation.weight) / 100
    const rate = commissionRateFor(allocation)
    return {
      asset: allocation.asset,
      category: allocation.category,
      amount: Math.round(allocated),
      rate,
      commission: Math.round(allocated * rate),
    }
  })

  const totalCommission = lines.reduce((sum, line) => sum + line.commission, 0)

  return {
    lines,
    invested: amount,
    totalCommission,
    totalCost: amount + totalCommission,
  }
}
