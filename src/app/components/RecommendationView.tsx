import { CandidateBreakdown } from "@/app/components/CandidateBreakdown";
import { OperationSummaryCard } from "@/app/components/OperationSummaryCard";
import { RecommendedInstrumentCard } from "@/app/components/RecommendedInstrumentCard";
import { Button } from "@/app/components/ui/button";
import type { Currency, TermDays } from "@/app/lib/investment-options";
import type { EngineResult, RiskProfile, ScoredInstrument } from "@/types/engine";

interface RecommendationViewProps {
  result: EngineResult;
  selected: ScoredInstrument;
  profile: RiskProfile;
  amount: number;
  currency: Currency;
  days: TermDays;
  explanation: string | null;
  explaining: boolean;
  simulating: boolean;
  simulationError: string | null;
  needsAuthReconnect?: boolean;
  onSelectTicker: (ticker: string) => void;
  onBack: () => void;
  onAdvance: () => void;
}

export function RecommendationView({
  result,
  selected,
  profile,
  amount,
  currency,
  days,
  explanation,
  explaining,
  simulating,
  simulationError,
  needsAuthReconnect = false,
  onSelectTicker,
  onBack,
  onAdvance,
}: RecommendationViewProps) {
  const isRecommended =
    selected.instrument.ticker === result.recommended.instrument.ticker;

  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-col gap-2">
        <p className="text-sm font-medium text-accent">
          Plazo de {days} días · {currency}
        </p>
        <h2 className="text-balance text-2xl font-semibold sm:text-3xl">
          Para tu perfil te recomendamos esta inversión
        </h2>
      </header>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)] lg:items-start">
        <RecommendedInstrumentCard
          selected={selected}
          isRecommended={isRecommended}
          profile={profile}
          inflationBreakeven={result.inflationBreakeven}
        />
        <CandidateBreakdown
          result={result}
          selectedTicker={selected.instrument.ticker}
          onSelectTicker={onSelectTicker}
          amount={amount}
          currency={currency}
        />
      </div>

      <OperationSummaryCard
        selected={selected}
        result={result}
        amount={amount}
        currency={currency}
        explanation={isRecommended ? explanation : null}
        explaining={isRecommended && explaining}
      />

      <footer className="flex flex-col gap-3 border-t border-border pt-6">
        {simulationError && (
          <div
            role="alert"
            className="rounded-2xl border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm text-destructive"
          >
            <p>{simulationError}</p>
            {needsAuthReconnect && (
              <a
                href="/api/auth/iol/login"
                className="mt-2 inline-block font-semibold underline underline-offset-4"
              >
                Reconectar con IOL
              </a>
            )}
          </div>
        )}
        <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-between">
          <Button
            type="button"
            variant="outline"
            size="lg"
            disabled={simulating}
            onClick={onBack}
          >
            Volver
          </Button>
          <Button
            type="button"
            size="lg"
            disabled={simulating}
            onClick={onAdvance}
          >
            {simulating ? "Simulando en IOL..." : "Avanzar"}
          </Button>
        </div>
      </footer>
    </div>
  );
}
