'use client'

import { useState } from 'react'
import { InvestmentForm } from '@/components/investment-form'
import { ProfileSelector } from '@/components/profile-selector'
import { RecommendationView } from '@/components/recommendation-view'
import { Button } from '@/components/ui/button'
import { estimateCommissions } from '@/lib/commissions'
import {
  DEFAULT_TERM_DAYS,
  defaultAmountFor,
  isTermDays,
  isValidAmount,
  type Currency,
  type TermDays,
} from '@/lib/investment-options'
import type { RiskLevel } from '@/lib/portfolio'
import { getRecommendedPortfolio } from '@/lib/recommendations'

type Step = 'setup' | 'recommendation'

export function PortfolioAdvisor() {
  const [step, setStep] = useState<Step>('setup')
  const [level, setLevel] = useState<RiskLevel>('moderado')
  const [currency, setCurrency] = useState<Currency>('ARS')
  const [amount, setAmount] = useState(defaultAmountFor('ARS'))
  const [days, setDays] = useState<TermDays>(DEFAULT_TERM_DAYS)
  const [isConfirmed, setIsConfirmed] = useState(false)

  const canContinue = isValidAmount(amount) && isTermDays(days)

  function handleCurrencyChange(next: Currency) {
    setCurrency(next)
    setAmount(defaultAmountFor(next))
  }

  function handleContinue() {
    if (!canContinue) return
    setIsConfirmed(false)
    setStep('recommendation')
  }

  function handleBack() {
    setIsConfirmed(false)
    setStep('setup')
  }

  if (step === 'setup') {
    return (
      <section
        aria-labelledby="setup-title"
        className="reveal-up mx-auto flex w-full max-w-2xl flex-col gap-8 rounded-3xl border border-border bg-card p-5 sm:p-8"
      >
        <h2 id="setup-title" className="sr-only">
          Configurá tu inversión
        </h2>
        <ProfileSelector value={level} onChange={setLevel} />
        <InvestmentForm
          currency={currency}
          amount={amount}
          days={days}
          onCurrencyChange={handleCurrencyChange}
          onAmountChange={setAmount}
          onDaysChange={setDays}
        />
        <Button type="button" size="lg" className="w-full" disabled={!canContinue} onClick={handleContinue}>
          Continuar
        </Button>
      </section>
    )
  }

  const profile = getRecommendedPortfolio(level)

  return (
    <RecommendationView
      profile={profile}
      amount={amount}
      currency={currency}
      days={days}
      commissions={estimateCommissions(profile.portfolio.allocations, amount)}
      isConfirmed={isConfirmed}
      onBack={handleBack}
      onAdvance={() => setIsConfirmed(true)}
    />
  )
}
