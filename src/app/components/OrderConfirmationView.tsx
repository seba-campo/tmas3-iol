"use client";

import { useState } from "react";
import { Button, buttonVariants } from "@/app/components/ui/button";
import { CATEGORY_LABELS, formatCurrency } from "@/app/lib/investment-options";
import { cn, cssVars } from "@/app/lib/utils";
import type { Instrument } from "@/types/engine";
import type {
  ExecuteOrderResponse,
  SimulateOrderResponse,
} from "@/types/orders";

interface OrderConfirmationViewProps {
  simulation: SimulateOrderResponse;
  instrument: Instrument;
  days: number;
  executing: boolean;
  executeError: string | null;
  executionResult: ExecuteOrderResponse | null;
  acceptingDdjj: boolean;
  ddjjError: string | null;
  onAcceptDdjj: () => void;
  onBack: () => void;
  onResimulate: () => void;
  onConfirmExecute: () => void;
  onReset: () => void;
}

const TOOL_OPERATION_LABELS: Record<SimulateOrderResponse["tool"], string> = {
  place_order: "Compra de instrumento",
  place_caucion: "Colocación de caución",
  subscribe_fci: "Suscripción a FCI",
  accept_ddjj: "Aceptación de Declaración Jurada",
};

export function OrderConfirmationView({
  simulation,
  instrument,
  days,
  executing,
  executeError,
  executionResult,
  acceptingDdjj,
  ddjjError,
  onAcceptDdjj,
  onBack,
  onResimulate,
  onConfirmExecute,
  onReset,
}: OrderConfirmationViewProps) {
  const [accepted, setAccepted] = useState(false);
  const [ddjjAccepted, setDdjjAccepted] = useState(false);
  const { summary, ddjj } = simulation;
  const currency = simulation.currency;

  if (executionResult) {
    return (
      <section
        aria-labelledby="order-executed-title"
        className="reveal-up mx-auto flex w-full flex-col gap-5 rounded-xl border border-border bg-card p-5"
      >
        <div className="flex flex-col gap-1.5">
          <span className="w-fit rounded-md bg-success px-2 py-0.5 text-[11px] font-semibold text-white">
            Orden enviada a IOL
          </span>
          <h2
            id="order-executed-title"
            className="text-xl font-semibold tracking-tight"
          >
            Operación procesada para {executionResult.ticker}
          </h2>
          <p className="text-sm text-muted-foreground">
            {TOOL_OPERATION_LABELS[executionResult.tool]} por{" "}
            {formatCurrency(simulation.amount, currency)}.
          </p>
        </div>

        <dl className="flex flex-col gap-2 rounded-lg bg-muted/50 p-3.5 text-sm">
          <TicketRow label="Instrumento" value={executionResult.ticker} />
          <TicketRow label="Herramienta MCP" value={executionResult.tool} />
          {executionResult.orderId && (
            <TicketRow label="ID de orden" value={executionResult.orderId} />
          )}
          {executionResult.status && (
            <TicketRow
              label="Estado"
              value={executionResult.status}
              highlight
            />
          )}
          {executionResult.message && (
            <TicketRow label="Detalle" value={executionResult.message} />
          )}
        </dl>

        {executionResult.confirmationUrl && (
          <div className="rounded-lg border border-primary/20 bg-primary/5 p-3.5 text-sm">
            <p className="font-semibold text-primary">
              IOL generó un enlace de confirmación operativa
            </p>
            <p className="mt-1 text-xs text-muted-foreground">
              Si tu cuenta usa el modo &quot;Confirmar operaciones&quot;,
              completá la autorización desde el enlace oficial de IOL.
            </p>
            <a
              href={executionResult.confirmationUrl}
              target="_blank"
              rel="noopener noreferrer"
              className={cn(
                buttonVariants({ variant: "default", size: "default" }),
                "mt-2.5",
              )}
            >
              Abrir confirmación en IOL
            </a>
          </div>
        )}

        <details className="rounded-lg border border-border p-3.5 text-xs text-muted-foreground">
          <summary className="cursor-pointer text-xs font-medium text-foreground select-none">
            Ver respuesta completa de IOL
          </summary>
          <pre className="mt-3 max-h-72 overflow-auto font-mono text-xs leading-relaxed text-foreground">
            {JSON.stringify(executionResult.rawResult, null, 2)}
          </pre>
        </details>

        <Button type="button" size="lg" className="w-full" onClick={onReset}>
          Nueva consulta
        </Button>
      </section>
    );
  }

  return (
    <div className="flex flex-col gap-5">
      <header className="flex flex-col gap-1">
        <p className="text-xs font-medium tracking-wide text-primary uppercase">
          Simulación oficial de IOL · {days} días
        </p>
        <h2 className="text-xl font-semibold tracking-tight sm:text-2xl">
          Revisá y confirmá tu orden de {simulation.ticker}
        </h2>
      </header>

      <section
        aria-labelledby="simulation-ticket-title"
        className="reveal-up flex flex-col gap-4 rounded-xl border border-border bg-card p-5"
        style={cssVars({ "--delay": "80ms" })}
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex flex-col gap-0.5">
            <h3
              id="simulation-ticket-title"
              className="text-base font-semibold"
            >
              Ticket pre-operación
            </h3>
            <p className="text-xs text-muted-foreground">
              {TOOL_OPERATION_LABELS[simulation.tool]} ·{" "}
              {CATEGORY_LABELS[instrument.category]}
            </p>
          </div>
          <span className="rounded-md border border-border px-2 py-0.5 text-[11px] font-mono text-muted-foreground">
            {simulation.tool}
          </span>
        </div>

        <dl className="flex flex-col gap-2 rounded-lg bg-muted/50 p-3.5 text-sm">
          <TicketRow
            label="Instrumento"
            value={`${simulation.ticker} (${CATEGORY_LABELS[instrument.category]})`}
          />
          <TicketRow
            label="Monto solicitado"
            value={formatCurrency(simulation.amount, currency)}
          />
          {summary.quantity !== undefined && (
            <TicketRow
              label="Nominales / Cantidad"
              value={summary.quantity.toLocaleString("es-AR")}
            />
          )}
          {summary.estimatedPrice !== undefined && (
            <TicketRow
              label="Precio estimado"
              value={formatCurrency(summary.estimatedPrice, currency, 4)}
            />
          )}
          {summary.subtotal !== undefined && (
            <TicketRow
              label="Subtotal"
              value={formatCurrency(summary.subtotal, currency, 2)}
            />
          )}
          {summary.commissions !== undefined && (
            <TicketRow
              label="Comisiones estimadas"
              value={formatCurrency(summary.commissions, currency, 2)}
            />
          )}
          {summary.taxes !== undefined && (
            <TicketRow
              label="Impuestos y derechos"
              value={formatCurrency(summary.taxes, currency, 2)}
            />
          )}
          {summary.settlement && (
            <TicketRow label="Liquidación" value={summary.settlement} />
          )}
          {summary.totalCost !== undefined && (
            <div className="border-t border-border pt-2">
              <TicketRow
                label="Total estimado"
                value={formatCurrency(summary.totalCost, currency, 2)}
                highlight
              />
            </div>
          )}
        </dl>

        <div className="rounded-lg border border-border p-3.5 text-xs">
          <p className="font-semibold text-foreground">
            Parámetros de la orden a enviar
          </p>
          <pre className="mt-2 overflow-x-auto font-mono text-xs leading-relaxed text-muted-foreground">
            {JSON.stringify(simulation.executionArgs, null, 2)}
          </pre>
        </div>

        {(simulation.rawSimulation !== undefined ||
          simulation.rawValidation !== undefined) && (
          <details className="rounded-lg border border-border p-3.5 text-xs text-muted-foreground">
            <summary className="cursor-pointer text-xs font-medium text-foreground select-none">
              Ver respuesta completa de simulación/validación de IOL
            </summary>
            <pre className="mt-3 max-h-72 overflow-auto font-mono text-xs leading-relaxed text-foreground">
              {JSON.stringify(
                {
                  simulation: simulation.rawSimulation ?? null,
                  validation: simulation.rawValidation ?? null,
                },
                null,
                2,
              )}
            </pre>
          </details>
        )}

        {ddjj?.required ? (
          <div className="flex flex-col gap-3 rounded-lg border border-amber-500/30 bg-amber-500/5 p-3.5 text-sm text-amber-700 dark:text-amber-300">
            <div className="flex flex-col gap-1">
              <p className="font-semibold">
                Reglamento del Fondo / Declaración Jurada requerida
              </p>
              {ddjj.message && (
                <p className="text-xs leading-relaxed opacity-90">
                  {ddjj.message}
                </p>
              )}
              {ddjj.text && ddjj.text !== ddjj.message && (
                <p className="text-xs leading-relaxed opacity-80">
                  {ddjj.text}
                </p>
              )}
            </div>

            {ddjj.linkUrl && (
              <div>
                <a
                  href={ddjj.linkUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={buttonVariants({ variant: "outline", size: "sm" })}
                >
                  Ver Reglamento del Fondo / DDJJ
                </a>
              </div>
            )}

            {ddjj.rawDdjj !== undefined && (
              <details className="rounded-lg border border-amber-500/20 bg-background/40 p-3 text-xs text-muted-foreground">
                <summary className="cursor-pointer font-medium text-foreground select-none">
                  Ver detalle completo de la DDJJ
                </summary>
                <pre className="mt-2 max-h-56 overflow-auto font-mono text-xs leading-relaxed text-foreground">
                  {JSON.stringify(ddjj.rawDdjj, null, 2)}
                </pre>
              </details>
            )}

            <label className="flex cursor-pointer items-start gap-2.5 text-xs">
              <input
                type="checkbox"
                checked={ddjjAccepted}
                onChange={(e) => setDdjjAccepted(e.target.checked)}
                disabled={acceptingDdjj}
                className="mt-0.5 size-4 accent-primary"
              />
              <span className="leading-relaxed text-foreground">
                Leí y acepto el Reglamento del Fondo / Declaración Jurada
                requerida por IOL.
              </span>
            </label>

            {ddjjError && (
              <p role="alert" className="text-xs font-medium text-destructive">
                {ddjjError}
              </p>
            )}

            <div>
              <Button
                type="button"
                size="sm"
                disabled={
                  !ddjjAccepted ||
                  !ddjj.acceptToolAvailable ||
                  Object.keys(ddjj.acceptArgs ?? {}).length === 0 ||
                  acceptingDdjj
                }
                onClick={onAcceptDdjj}
              >
                {acceptingDdjj
                  ? "Aceptando DDJJ y validando..."
                  : "Aceptar DDJJ y validar orden"}
              </Button>
            </div>
          </div>
        ) : (
          summary.validationValid === false &&
          summary.validationMessage && (
            <div
              role="alert"
              className="rounded-lg border border-destructive/30 bg-destructive/5 px-3.5 py-2.5 text-xs text-destructive"
            >
              Validación de IOL rechazada: {summary.validationMessage}
            </div>
          )
        )}

        {summary.warnings.length > 0 && (
          <div className="rounded-lg border border-border p-3.5">
            <p className="text-xs font-semibold text-foreground">
              Observaciones de la simulación
            </p>
            <ul className="mt-1.5 list-disc space-y-1 pl-4 text-xs leading-relaxed text-muted-foreground">
              {summary.warnings.map((w, idx) => (
                <li key={`${idx}-${w}`}>{w}</li>
              ))}
            </ul>
          </div>
        )}

        {!simulation.executionToolAvailable && (
          <div
            role="alert"
            className="flex flex-col gap-3 rounded-lg border border-amber-500/30 bg-amber-500/5 p-3.5 text-sm text-amber-700 dark:text-amber-300"
          >
            <p>
              Tu sesión actual de IOL no expone la herramienta operativa{" "}
              <code className="font-mono text-xs">{simulation.tool}</code> (por ejemplo,
              si vinculaste la cuenta en modo &quot;Solo lectura&quot; o
              &quot;Confirmar operaciones&quot;).
            </p>
            <p className="font-mono text-xs opacity-80">
              Herramientas habilitadas en esta sesión:{" "}
              {simulation.availableTools.length > 0
                ? simulation.availableTools.join(", ")
                : "ninguna"}
            </p>
            <div className="flex flex-wrap gap-2">
              <a
                href="/api/auth/iol/login"
                className={buttonVariants({ variant: "outline", size: "sm" })}
              >
                Reconectar con IOL
              </a>
              {summary.confirmationUrl && (
                <a
                  href={summary.confirmationUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={buttonVariants({ variant: "default", size: "sm" })}
                >
                  Abrir enlace de IOL
                </a>
              )}
            </div>
          </div>
        )}

        <label className="flex cursor-pointer items-start gap-3 rounded-lg border border-border p-3.5 text-sm">
          <input
            type="checkbox"
            checked={accepted}
            onChange={(e) => setAccepted(e.target.checked)}
            disabled={executing}
            className="mt-0.5 size-4 accent-primary"
          />
          <span className="leading-relaxed text-foreground">
            Confirmo que revisé la simulación oficial y autorizo enviar esta
            orden real a mi cuenta de IOL.
          </span>
        </label>

        {executeError && (
          <div
            role="alert"
            className="flex flex-col gap-3 rounded-lg border border-destructive/30 bg-destructive/5 px-3.5 py-2.5 text-sm text-destructive"
          >
            <p>{executeError}</p>
            <div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={onResimulate}
              >
                Volver a simular
              </Button>
            </div>
          </div>
        )}
      </section>

      <footer className="flex flex-col-reverse gap-2.5 border-t border-border pt-5 sm:flex-row sm:justify-between">
        <Button
          type="button"
          variant="outline"
          size="lg"
          disabled={executing}
          onClick={onBack}
        >
          Volver
        </Button>
        <Button
          type="button"
          size="lg"
          disabled={
            !accepted || !simulation.canExecute || executing || acceptingDdjj
          }
          onClick={onConfirmExecute}
        >
          {executing
            ? "Ejecutando orden en IOL..."
            : "Confirmar y ejecutar orden"}
        </Button>
      </footer>
    </div>
  );
}

function TicketRow({
  label,
  value,
  highlight = false,
}: {
  label: string;
  value: string;
  highlight?: boolean;
}) {
  return (
    <div className="flex items-center justify-between gap-3">
      <dt className="text-muted-foreground">{label}</dt>
      <dd
        className={`text-right font-semibold tabular-nums ${
          highlight ? "text-primary" : "text-foreground"
        }`}
      >
        {value}
      </dd>
    </div>
  );
}
