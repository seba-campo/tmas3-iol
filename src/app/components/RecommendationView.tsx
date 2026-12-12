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
    <div className="flex flex-col gap-5">
      <header className="flex flex-col gap-1">
        <p className="text-xs font-medium tracking-wide text-primary uppercase">
          Plazo de {days} días · {currency}
        </p>
        <h2 className="text-xl font-semibold tracking-tight sm:text-2xl">
          Para tu perfil te recomendamos esta inversión
        </h2>
      </header>

      <div className="grid gap-5 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)] lg:items-start">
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
        explanation={explanation}
        explaining={explaining}
      />

      <footer className="flex flex-col gap-3 border-t border-border pt-5">
        {simulationError && (
          <div
            role="alert"
            className="rounded-lg border border-destructive/30 bg-destructive/5 px-3.5 py-2.5 text-sm text-destructive"
          >
            <p>{simulationError}</p>
            {needsAuthReconnect && (
              <a
                href="/api/auth/iol/login"
                className="mt-1.5 inline-block text-sm font-semibold underline underline-offset-4"
              >
                Reconectar con IOL
              </a>
            )}
          </div>
        )}
        <div className="flex flex-col-reverse gap-2.5 sm:flex-row sm:justify-between">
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
