import { CandidateBreakdown } from "@/app/components/CandidateBreakdown";
import { OperationSummaryCard } from "@/app/components/OperationSummaryCard";
import { RecommendedInstrumentCard } from "@/app/components/RecommendedInstrumentCard";
import { Button } from "@/app/components/ui/button";
import type { Currency, TermDays } from "@/app/lib/investment-options";
import type { ReactNode } from "react";
import type { EngineResult, RiskProfile, ScoredInstrument } from "@/types/engine";

// La IA a veces responde con markdown inline (**negrita**, *cursiva*).
// Lo convertimos a elementos React (sin dangerouslySetInnerHTML).
function renderInlineMarkdown(text: string): ReactNode[] {
  return text
    .split(/(\*\*[^*]+\*\*|__[^_]+__|\*[^*\s][^*]*\*)/g)
    .filter(Boolean)
    .map((part, index) => {
      if (/^(\*\*|__).+(\*\*|__)$/.test(part)) {
        return (
          <strong key={index} className="font-semibold text-foreground">
            {part.slice(2, -2)}
          </strong>
        );
      }
      if (/^\*.+\*$/.test(part)) {
        return <em key={index}>{part.slice(1, -1)}</em>;
      }
      return part;
    });
}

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
          El instrumento con mayor puntaje según tus filtros
        </h2>
        {(explaining || explanation) && (
          <p
            aria-live="polite"
            aria-busy={explaining}
            className={
              explaining
                ? "mt-2 max-w-3xl animate-pulse text-[15px] leading-relaxed text-muted-foreground sm:text-base"
                : "mt-2 max-w-3xl whitespace-pre-line text-pretty text-[15px] leading-relaxed text-foreground/85 sm:text-base"
            }
          >
            {explaining || !explanation
              ? "Generando explicación..."
              : renderInlineMarkdown(explanation)}
          </p>
        )}
        <p className="mt-1 max-w-3xl text-pretty text-[11px] leading-relaxed text-muted-foreground">
          Esta herramienta compara instrumentos con datos de mercado de IOL. No constituye asesoramiento ni recomendación de inversión. Los rendimientos estimados no garantizan resultados futuros. La decisión es tuya.
        </p>
        <details className="mt-4 mx-auto max-w-lg">
          <summary className="cursor-pointer text-center text-xs font-medium text-primary hover:text-primary/80 transition-colors">
            ¿Cómo funciona el motor?
          </summary>
          <div className="mt-3 rounded-2xl border border-border bg-muted/30 p-4 text-xs text-muted-foreground leading-relaxed space-y-2">
            <p><strong>1. Datos en tiempo real:</strong> Consultamos tasas de LECAPs, BONCAPs, bonos CER, cauciones y fondos comunes a través del MCP de IOL Inversiones.</p>
            <p><strong>2. Motor de scoring:</strong> Cada instrumento recibe un puntaje de 0 a 100 combinando rendimiento estimado, liquidez y adecuación al plazo. Los pesos se ajustan según tu perfil: conservador prioriza liquidez, agresivo prioriza rendimiento.</p>
            <p><strong>3. Semáforo:</strong> El mejor puntaje es el recomendado (verde), los que superan el 50% del máximo son alternativas (amarillo), el resto se descarta con motivo (rojo).</p>
            <p><strong>4. Explicación IA:</strong> Claude Haiku analiza el resultado del motor y lo explica en lenguaje simple, sin recomendar nada distinto.</p>
            <p><strong>5. Simulación y ejecución:</strong> Podés simular la operación con datos reales del MCP y, si querés, ejecutarla directamente desde acá.</p>
          </div>
        </details>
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
