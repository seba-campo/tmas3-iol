"use client";

import { useEffect, useState } from "react";
import { AdvisorHeader } from "@/app/components/AdvisorHeader";
import { InvestmentForm } from "@/app/components/InvestmentForm";
import IolAuthCard from "@/app/components/IolAuthCard";
import { ProfileSelector } from "@/app/components/ProfileSelector";
import { RecommendationView } from "@/app/components/RecommendationView";
import { Button } from "@/app/components/ui/button";
import {
  CATEGORY_LABELS,
  DEFAULT_TERM_DAYS,
  REJECTION_REASON_LABELS,
  defaultAmountFor,
  isTermDays,
  isValidAmount,
  type Currency,
  type TermDays,
} from "@/app/lib/investment-options";
import type { AuthStatus } from "@/types/auth";
import type {
  DiscardedInstrument,
  EngineResult,
  RiskProfile,
} from "@/types/engine";

type Step = "setup" | "recommendation" | "empty";

interface PortfolioAdvisorProps {
  initialAuthStatus: AuthStatus;
  authFeedback?: string;
}

export function PortfolioAdvisor({
  initialAuthStatus,
  authFeedback,
}: PortfolioAdvisorProps) {
  const [authStatus, setAuthStatus] = useState<AuthStatus>(initialAuthStatus);

  useEffect(() => {
    setAuthStatus(initialAuthStatus);
  }, [
    initialAuthStatus.authenticated,
    initialAuthStatus.configured,
    initialAuthStatus.expiresAt,
  ]);
  const [step, setStep] = useState<Step>("setup");
  const [profile, setProfile] = useState<RiskProfile>("moderate");
  const [currency, setCurrency] = useState<Currency>("ARS");
  const [amount, setAmount] = useState<number>(defaultAmountFor("ARS"));
  const [days, setDays] = useState<TermDays>(DEFAULT_TERM_DAYS);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<EngineResult | null>(null);
  const [emptyDiscarded, setEmptyDiscarded] = useState<DiscardedInstrument[]>(
    [],
  );
  const [selectedTicker, setSelectedTicker] = useState<string | null>(null);
  const [isConfirmed, setIsConfirmed] = useState(false);

  const [debugLoading, setDebugLoading] = useState(false);
  const [debugStatus, setDebugStatus] = useState<number | null>(null);
  const [debugOutput, setDebugOutput] = useState<string | null>(null);

  const canContinue = isValidAmount(amount) && isTermDays(days);

  function handleCurrencyChange(next: Currency) {
    setCurrency(next);
    setAmount(defaultAmountFor(next));
    setError(null);
  }

  async function handleContinue() {
    if (!canContinue || loading) return;

    if (!authStatus.authenticated) {
      setError(
        "Conectá tu cuenta de IOL arriba para consultar datos reales del mercado.",
      );
      return;
    }

    setLoading(true);
    setError(null);
    setIsConfirmed(false);

    try {
      const res = await fetch("/api/evaluate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        cache: "no-store",
        body: JSON.stringify({
          amount,
          horizonDays: days,
          currency,
          profile,
        }),
      });

      const payload = (await res.json().catch(() => null)) as
        | EngineResult
        | {
            ok?: boolean;
            error?: string;
            discarded?: DiscardedInstrument[];
          }
        | null;

      if (res.status === 401) {
        setAuthStatus((prev) => ({ ...prev, authenticated: false }));
        setError(
          (payload && "error" in payload && payload.error) ||
            "Tu sesión de IOL expiró. Volvé a conectar tu cuenta para continuar.",
        );
        return;
      }

      if (res.status === 422) {
        const emptyPayload = payload as {
          error?: string;
          discarded?: DiscardedInstrument[];
        } | null;
        setError(
          emptyPayload?.error ||
            "No hay instrumentos viables para los parámetros dados.",
        );
        setEmptyDiscarded(emptyPayload?.discarded ?? []);
        setResult(null);
        setStep("empty");
        return;
      }

      if (!res.ok || !payload || !("recommended" in payload)) {
        setError(
          (payload && "error" in payload && payload.error) ||
            "No pudimos evaluar el mercado en este momento. Intentá nuevamente.",
        );
        return;
      }

      setResult(payload);
      setSelectedTicker(payload.recommended.instrument.ticker);
      setEmptyDiscarded([]);
      setStep("recommendation");
    } catch {
      setError(
        "Error de conexión al consultar el motor de evaluación. Verificá tu red e intentá otra vez.",
      );
    } finally {
      setLoading(false);
    }
  }

  function handleBack() {
    setIsConfirmed(false);
    setError(null);
    setStep("setup");
  }

  async function handleDebugEvaluate() {
    if (debugLoading) return;
    setDebugLoading(true);
    setDebugStatus(null);
    setDebugOutput(null);

    try {
      const res = await fetch("/api/evaluate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        cache: "no-store",
        body: JSON.stringify({
          amount: 1000000,
          horizonDays: 90,
          currency: "ARS",
          profile: "conservative",
        }),
      });
      setDebugStatus(res.status);
      const rawText = await res.text();
      try {
        const parsed = JSON.parse(rawText) as unknown;
        setDebugOutput(JSON.stringify(parsed, null, 2));
      } catch {
        setDebugOutput(rawText || "(respuesta vacía)");
      }
    } catch (err) {
      setDebugOutput(
        err instanceof Error ? err.message : "Error de red al consultar /api/evaluate",
      );
    } finally {
      setDebugLoading(false);
    }
  }

  const selected =
    result &&
    ([result.recommended, ...result.alternatives].find(
      (item) => item.instrument.ticker === selectedTicker,
    ) ??
      result.recommended);

  return (
    <>
      <AdvisorHeader />

      <IolAuthCard
        initialStatus={initialAuthStatus}
        status={authStatus}
        onStatusChange={(next) => {
          setAuthStatus(next);
          if (next.authenticated) {
            setError(null);
          }
        }}
        authFeedback={authFeedback}
      />

      {step === "setup" && (
        <section
          aria-labelledby="setup-title"
          className="reveal-up mx-auto flex w-full max-w-2xl flex-col gap-8 rounded-3xl border border-border bg-card p-5 sm:p-8"
        >
          <h2 id="setup-title" className="sr-only">
            Configurá tu inversión
          </h2>
          <ProfileSelector value={profile} onChange={setProfile} />
          <InvestmentForm
            currency={currency}
            amount={amount}
            days={days}
            onCurrencyChange={handleCurrencyChange}
            onAmountChange={setAmount}
            onDaysChange={setDays}
          />

          {error && (
            <div
              role="alert"
              className="rounded-2xl border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm text-destructive"
            >
              <p>{error}</p>
              {!authStatus.authenticated && authStatus.configured && (
                <a
                  href="/api/auth/iol/login"
                  className="mt-2 inline-block font-semibold underline underline-offset-4"
                >
                  Conectar con IOL
                </a>
              )}
            </div>
          )}

          <Button
            type="button"
            size="lg"
            className="w-full"
            disabled={!canContinue || loading}
            onClick={handleContinue}
          >
            {loading ? "Evaluando instrumentos de IOL..." : "Continuar"}
          </Button>
        </section>
      )}

      {step === "empty" && (
        <section
          aria-labelledby="empty-result-title"
          className="reveal-up mx-auto flex w-full max-w-2xl flex-col gap-6 rounded-3xl border border-border bg-card p-5 sm:p-8"
        >
          <div className="flex flex-col gap-2">
            <p className="text-sm font-medium text-destructive">
              Sin instrumentos viables
            </p>
            <h2
              id="empty-result-title"
              className="text-2xl font-semibold text-balance"
            >
              {error ?? "No hay instrumentos viables para los parámetros dados"}
            </h2>
            <p className="text-sm text-muted-foreground">
              Probá aumentar el plazo, ajustar el monto o elegir un perfil de
              riesgo menos restrictivo.
            </p>
          </div>

          {emptyDiscarded.length > 0 && (
            <div className="flex flex-col gap-3 rounded-2xl border border-border bg-muted/30 p-4">
              <p className="text-xs font-semibold text-foreground">
                Instrumentos evaluados y descartados ({emptyDiscarded.length})
              </p>
              <ul className="flex flex-col gap-3 text-xs">
                {emptyDiscarded.map((item) => (
                  <li
                    key={item.instrument.ticker}
                    className="flex flex-col gap-1.5 border-b border-border pb-2.5 last:border-b-0 last:pb-0"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-foreground">
                        {item.instrument.ticker}
                      </span>
                      <span className="text-muted-foreground">
                        {CATEGORY_LABELS[item.instrument.category]}
                      </span>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {item.reasons.map((reason) => (
                        <span
                          key={reason}
                          className="rounded-full border border-destructive/30 bg-destructive/10 px-2 py-0.5 text-[11px] text-destructive"
                        >
                          {REJECTION_REASON_LABELS[reason]}
                        </span>
                      ))}
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          )}

          <Button
            type="button"
            variant="outline"
            size="lg"
            onClick={handleBack}
          >
            Volver y ajustar parámetros
          </Button>
        </section>
      )}

      {step === "recommendation" && result && selected && (
        <RecommendationView
          result={result}
          selected={selected}
          profile={profile}
          amount={amount}
          currency={currency}
          days={days}
          isConfirmed={isConfirmed}
          onSelectTicker={(ticker) => {
            setSelectedTicker(ticker);
            setIsConfirmed(false);
          }}
          onBack={handleBack}
          onAdvance={() => setIsConfirmed(true)}
        />
      )}

      <section
        aria-label="Prueba rápida de /api/evaluate"
        className="mx-auto flex w-full max-w-2xl flex-col gap-3 rounded-3xl border border-border bg-card/60 p-4 sm:p-5"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-col gap-0.5">
            <p className="text-sm font-medium text-foreground">
              Chequeo rápido de endpoint
            </p>
            <p className="text-xs text-muted-foreground font-mono">
              POST /api/evaluate (1.000.000 ARS · 90d · conservative)
            </p>
          </div>
          <Button
            type="button"
            variant="secondary"
            size="default"
            disabled={debugLoading}
            onClick={handleDebugEvaluate}
          >
            {debugLoading ? "Evaluando..." : "Evaluar"}
          </Button>
        </div>

        {debugOutput !== null && (
          <div className="rounded-2xl border border-border bg-muted/40 p-4">
            <p className="mb-2 text-xs font-semibold text-muted-foreground">
              Respuesta {debugStatus !== null ? `HTTP ${debugStatus}` : "de error"}
            </p>
            <pre className="max-h-96 overflow-auto font-mono text-xs leading-relaxed text-foreground">
              {debugOutput}
            </pre>
          </div>
        )}
      </section>
    </>
  );
}
