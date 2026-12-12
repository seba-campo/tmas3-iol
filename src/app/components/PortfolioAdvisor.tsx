"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { AccountDashboard } from "@/app/components/AccountDashboard";
import { AdvisorHeader } from "@/app/components/AdvisorHeader";
import { InvestmentForm } from "@/app/components/InvestmentForm";
import IolAuthCard from "@/app/components/IolAuthCard";
import { OrderConfirmationView } from "@/app/components/OrderConfirmationView";
import { ProfileSelector } from "@/app/components/ProfileSelector";
import { RecommendationView } from "@/app/components/RecommendationView";
import { Button } from "@/app/components/ui/button";
import {
  CATEGORY_LABELS,
  DEFAULT_TERM_DAYS,
  PROFILE_LABELS,
  REJECTION_REASON_LABELS,
  defaultAmountFor,
  isTermDays,
  isValidAmount,
  type Currency,
  type TermDays,
} from "@/app/lib/investment-options";
import type { AccountSummary } from "@/types/account";
import type { AuthStatus } from "@/types/auth";
import type {
  DiscardedInstrument,
  EngineResult,
  RiskProfile,
} from "@/types/engine";
import type { ExplainRequest, ExplainResponse } from "@/types/explain";
import type {
  ExecuteOrderResponse,
  SimulateOrderResponse,
} from "@/types/orders";

type Step = "dashboard" | "setup" | "recommendation" | "confirm" | "empty";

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
  const [step, setStep] = useState<Step>("dashboard");
  const [accountSummary, setAccountSummary] = useState<AccountSummary | null>(
    null,
  );
  const [accountLoading, setAccountLoading] = useState(false);
  const [accountError, setAccountError] = useState<string | null>(null);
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
  const [explanation, setExplanation] = useState<string | null>(null);
  const [explaining, setExplaining] = useState(false);
  const explainAbortRef = useRef<AbortController | null>(null);
  const [selectedTicker, setSelectedTicker] = useState<string | null>(null);
  const [simulating, setSimulating] = useState(false);
  const [simulationError, setSimulationError] = useState<string | null>(null);
  const [simulation, setSimulation] = useState<SimulateOrderResponse | null>(
    null,
  );
  const [executing, setExecuting] = useState(false);
  const [executeError, setExecuteError] = useState<string | null>(null);
  const [executionResult, setExecutionResult] =
    useState<ExecuteOrderResponse | null>(null);
  const [acceptingDdjj, setAcceptingDdjj] = useState(false);
  const [ddjjError, setDdjjError] = useState<string | null>(null);

  const [debugLoading, setDebugLoading] = useState(false);
  const [debugStatus, setDebugStatus] = useState<number | null>(null);
  const [debugOutput, setDebugOutput] = useState<string | null>(null);

  const loadAccountSummary = useCallback(async () => {
    setAccountLoading(true);
    setAccountError(null);

    try {
      const res = await fetch("/api/account/summary", {
        method: "GET",
        cache: "no-store",
      });

      const payload = (await res.json().catch(() => null)) as
        | AccountSummary
        | { ok?: false; error?: string }
        | null;

      if (res.status === 401) {
        setAuthStatus((prev) => ({ ...prev, authenticated: false }));
        setAccountSummary(null);
        setAccountError(null);
        setStep("dashboard");
        return;
      }

      if (!res.ok || !payload || !("balances" in payload)) {
        setAccountError(
          (payload && "error" in payload && payload.error) ||
            "No pudimos cargar el resumen de tu cuenta en IOL.",
        );
        return;
      }

      setAccountSummary(payload);
    } catch {
      setAccountError(
        "Error de conexión al consultar tu resumen de cuenta en IOL.",
      );
    } finally {
      setAccountLoading(false);
    }
  }, []);

  useEffect(() => {
    if (authStatus.authenticated) {
      void loadAccountSummary();
    } else {
      setAccountSummary(null);
      setAccountError(null);
      setStep("dashboard");
    }
  }, [authStatus.authenticated, loadAccountSummary]);

  const canContinue = isValidAmount(amount) && isTermDays(days);

  function handleCurrencyChange(next: Currency) {
    setCurrency(next);
    setAmount(defaultAmountFor(next));
    setError(null);
  }

  // La explicación es opcional: si falla, la tarjeta muestra la descripción del perfil.
  async function loadExplanation(body: ExplainRequest) {
    explainAbortRef.current?.abort();
    const controller = new AbortController();
    explainAbortRef.current = controller;
    setExplanation(null);
    setExplaining(true);

    try {
      const res = await fetch("/api/explain", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        cache: "no-store",
        body: JSON.stringify(body),
        signal: controller.signal,
      });
      const payload = (await res.json().catch(() => null)) as
        | Partial<ExplainResponse>
        | null;

      if (controller.signal.aborted) return;
      if (res.ok && typeof payload?.explanation === "string") {
        setExplanation(payload.explanation.trim() || null);
      }
    } catch {
      // Error de red o pedido cancelado: queda el texto por defecto.
    } finally {
      if (explainAbortRef.current === controller) setExplaining(false);
    }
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
    setSimulation(null);
    setSimulationError(null);
    setExecutionResult(null);
    setExecuteError(null);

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
      void loadExplanation({
        amount,
        currency,
        horizonDays: days,
        profile: PROFILE_LABELS[profile] as ExplainRequest["profile"],
        engineResult: payload,
      });
    } catch {
      setError(
        "Error de conexión al consultar el motor de evaluación. Verificá tu red e intentá otra vez.",
      );
    } finally {
      setLoading(false);
    }
  }

  function handleBack() {
    setError(null);
    setSimulationError(null);
    setExecuteError(null);
    setStep("setup");
  }

  async function handleSimulateSelected() {
    if (!selected || simulating) return;
    setSimulating(true);
    setSimulationError(null);
    setExecuteError(null);
    setExecutionResult(null);

    try {
      const res = await fetch("/api/simulate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        cache: "no-store",
        body: JSON.stringify({
          instrument: selected.instrument,
          amount,
        }),
      });

      const payload = (await res.json().catch(() => null)) as
        | SimulateOrderResponse
        | { ok?: false; error?: string }
        | null;

      if (res.status === 401) {
        const msg =
          (payload && "error" in payload && payload.error) ||
          "Tu sesión de IOL expiró. Volvé a conectar tu cuenta para simular.";
        setAuthStatus((prev) => ({ ...prev, authenticated: false }));
        setSimulationError(msg);
        if (step === "confirm") setExecuteError(msg);
        return;
      }

      if (!res.ok || !payload || !("executionToken" in payload)) {
        const msg =
          (payload && "error" in payload && payload.error) ||
          "No pudimos simular la operación en IOL. Intentá nuevamente.";
        setSimulationError(msg);
        if (step === "confirm") setExecuteError(msg);
        return;
      }

      setSimulation(payload);
      setStep("confirm");
    } catch {
      const msg =
        "Error de conexión al simular en IOL. Verificá tu red e intentá otra vez.";
      setSimulationError(msg);
      if (step === "confirm") setExecuteError(msg);
    } finally {
      setSimulating(false);
    }
  }

  async function handleExecuteOrder() {
    if (!simulation || executing) return;
    setExecuting(true);
    setExecuteError(null);

    try {
      const res = await fetch("/api/execute", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        cache: "no-store",
        body: JSON.stringify({
          tool: simulation.tool,
          ticker: simulation.ticker,
          amount: simulation.amount,
          currency: simulation.currency,
          executionToken: simulation.executionToken,
          confirmed: true,
          executionArgs: simulation.executionArgs,
        }),
      });

      const payload = (await res.json().catch(() => null)) as
        | ExecuteOrderResponse
        | { ok?: false; error?: string }
        | null;

      if (res.status === 401) {
        setAuthStatus((prev) => ({ ...prev, authenticated: false }));
        setExecuteError(
          (payload && "error" in payload && payload.error) ||
            "Tu sesión de IOL expiró. Volvé a conectar tu cuenta.",
        );
        return;
      }

      if (!res.ok || !payload || !("rawResult" in payload)) {
        setExecuteError(
          (payload && "error" in payload && payload.error) ||
            "No se pudo ejecutar la orden en IOL.",
        );
        return;
      }

      setExecutionResult(payload);
    } catch {
      setExecuteError(
        "Error de conexión al enviar la orden a IOL. Revisá tu cuenta antes de reintentar.",
      );
    } finally {
      setExecuting(false);
    }
  }

  async function handleAcceptDdjj() {
    if (!simulation?.ddjj?.acceptToken || !simulation.ddjj.acceptArgs || !selected || acceptingDdjj) {
      return;
    }
    setAcceptingDdjj(true);
    setDdjjError(null);
    setExecuteError(null);

    try {
      const res = await fetch("/api/ddjj/accept", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        cache: "no-store",
        body: JSON.stringify({
          instrument: selected.instrument,
          amount: simulation.amount,
          acceptToken: simulation.ddjj.acceptToken,
          confirmed: true,
          acceptArgs: simulation.ddjj.acceptArgs,
        }),
      });

      const payload = (await res.json().catch(() => null)) as
        | SimulateOrderResponse
        | { ok?: false; error?: string }
        | null;

      if (res.status === 401) {
        const msg =
          (payload && "error" in payload && payload.error) ||
          "Tu sesión de IOL expiró. Volvé a conectar tu cuenta.";
        setAuthStatus((prev) => ({ ...prev, authenticated: false }));
        setDdjjError(msg);
        return;
      }

      if (!res.ok || !payload || !("executionToken" in payload)) {
        setDdjjError(
          (payload && "error" in payload && payload.error) ||
            "No se pudo aceptar la DDJJ en IOL.",
        );
        return;
      }

      setSimulation(payload);
    } catch {
      setDdjjError(
        "Error de conexión al aceptar la DDJJ en IOL. Intentá nuevamente.",
      );
    } finally {
      setAcceptingDdjj(false);
    }
  }

  function handleResetFlow() {
    setResult(null);
    setSelectedTicker(null);
    setSimulation(null);
    setSimulationError(null);
    setExecuteError(null);
    setExecutionResult(null);
    setDdjjError(null);
    setError(null);
    if (authStatus.authenticated) {
      setStep("dashboard");
      void loadAccountSummary();
    } else {
      setStep("setup");
    }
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

      {authStatus.authenticated && (
        <>
          {step === "dashboard" && (
            <AccountDashboard
              summary={accountSummary}
              loading={accountLoading}
              error={accountError}
              onRefresh={loadAccountSummary}
              onStartInvestment={() => setStep("setup")}
            />
          )}

          {step === "setup" && (
            <section
              aria-labelledby="setup-title"
              className="reveal-up mx-auto flex w-full flex-col gap-6 rounded-2xl border border-border bg-card p-6 shadow-sm dark:border-white/[0.06] dark:shadow-[0_0_30px_rgba(0,188,212,0.04)]"
            >
              <div className="flex items-center justify-between border-b border-border pb-4">
                <button
                  type="button"
                  onClick={() => {
                    setError(null);
                    setStep("dashboard");
                  }}
                  className="cursor-pointer text-sm font-medium text-muted-foreground transition-colors hover:text-foreground"
                >
                  ← Volver a mi resumen
                </button>
              </div>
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
              className="rounded-lg border border-destructive/30 bg-destructive/5 px-3.5 py-2.5 text-sm text-destructive"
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
          className="reveal-up mx-auto flex w-full flex-col gap-5 rounded-xl border border-border bg-card p-5"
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
          explanation={explanation}
          explaining={explaining}
          simulating={simulating}
          simulationError={simulationError}
          needsAuthReconnect={!authStatus.authenticated && authStatus.configured}
          onSelectTicker={(ticker) => {
            if (ticker === selected.instrument.ticker) return;
            setSelectedTicker(ticker);
            void loadExplanation({
              amount,
              currency,
              horizonDays: days,
              profile: PROFILE_LABELS[profile] as ExplainRequest["profile"],
              engineResult: result,
              selectedTicker: ticker,
            });
            setSimulationError(null);
            setSimulation(null);
          }}
          onBack={handleBack}
          onAdvance={handleSimulateSelected}
        />
      )}

      {step === "confirm" && simulation && selected && (
        <OrderConfirmationView
          simulation={simulation}
          instrument={selected.instrument}
          days={days}
          executing={executing}
          executeError={executeError}
          executionResult={executionResult}
          acceptingDdjj={acceptingDdjj}
          ddjjError={ddjjError}
          onAcceptDdjj={handleAcceptDdjj}
          onBack={() => {
            setExecuteError(null);
            setDdjjError(null);
            setStep("recommendation");
          }}
          onResimulate={handleSimulateSelected}
          onConfirmExecute={handleExecuteOrder}
          onReset={handleResetFlow}
        />
      )}
        </>
      )}

    </>
  );
}
