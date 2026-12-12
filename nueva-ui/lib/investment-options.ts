export const CURRENCIES = ['ARS', 'USD'] as const
export type Currency = (typeof CURRENCIES)[number]

export const TERM_DAYS = [30, 60, 90] as const
export type TermDays = number

export const DEFAULT_TERM_DAYS: TermDays = 30
export const MAX_TERM_DAYS = 3650

export const AMOUNT_PRESETS: Record<Currency, readonly number[]> = {
  ARS: [500_000, 1_000_000, 2_000_000],
  USD: [500, 1_000, 2_000],
}

const MAX_AMOUNT = 1_000_000_000_000
const DAYS_PER_MONTH = 30

export function defaultAmountFor(currency: Currency) {
  return AMOUNT_PRESETS[currency][1]
}

export function isValidAmount(amount: number) {
  return Number.isFinite(amount) && amount > 0 && amount <= MAX_AMOUNT
}

export function isCurrency(value: unknown): value is Currency {
  return (CURRENCIES as readonly unknown[]).includes(value)
}

export function isTermDays(value: unknown): value is TermDays {
  return typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= MAX_TERM_DAYS
}

export function termInMonths(days: TermDays) {
  return days / DAYS_PER_MONTH
}
