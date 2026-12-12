"use client";

import type { ReactNode } from "react";
import {
  AMOUNT_PRESETS,
  CURRENCIES,
  MAX_TERM_DAYS,
  TERM_DAYS,
  formatCurrency,
  isTermDays,
  isValidAmount,
  type Currency,
  type TermDays,
} from "@/app/lib/investment-options";
import { cn } from "@/app/lib/utils";

interface InvestmentFormProps {
  currency: Currency;
  amount: number;
  days: TermDays;
  onCurrencyChange: (currency: Currency) => void;
  onAmountChange: (amount: number) => void;
  onDaysChange: (days: TermDays) => void;
}

export function InvestmentForm({
  currency,
  amount,
  days,
  onCurrencyChange,
  onAmountChange,
  onDaysChange,
}: InvestmentFormProps) {
  const amountIsValid = isValidAmount(amount);
  const daysAreValid = isTermDays(days);

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-2">
        <p className="text-sm font-medium text-foreground">Moneda</p>
        <div role="group" aria-label="Moneda" className="grid grid-cols-2 gap-2">
          {CURRENCIES.map((option) => (
            <ChoiceButton
              key={option}
              pressed={currency === option}
              onClick={() => onCurrencyChange(option)}
            >
              {option}
            </ChoiceButton>
          ))}
        </div>
      </div>

      <div className="flex flex-col gap-2">
        <label
          htmlFor="investment-amount"
          className="text-sm font-medium text-foreground"
        >
          Monto a invertir
        </label>
        <div
          role="group"
          aria-label="Montos sugeridos"
          className="grid grid-cols-3 gap-2"
        >
          {AMOUNT_PRESETS[currency].map((preset) => (
            <ChoiceButton
              key={preset}
              pressed={amount === preset}
              onClick={() => onAmountChange(preset)}
            >
              {formatCurrency(preset, currency, 0)}
            </ChoiceButton>
          ))}
        </div>
        <input
          id="investment-amount"
          type="number"
          inputMode="decimal"
          min={1}
          step="any"
          value={amount > 0 ? amount : ""}
          aria-invalid={!amountIsValid}
          aria-describedby={
            amountIsValid ? undefined : "investment-amount-error"
          }
          onChange={(event) => {
            const raw = event.target.value;
            onAmountChange(raw === "" ? 0 : Number(raw));
          }}
          placeholder="Otro monto"
          className="h-10 w-full rounded-xl border border-border bg-transparent px-3 text-sm tabular-nums text-foreground placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none aria-invalid:border-destructive"
        />
        {!amountIsValid && (
          <p
            id="investment-amount-error"
            role="alert"
            className="text-xs text-destructive"
          >
            Ingresá un monto mayor a cero.
          </p>
        )}
      </div>

      <div className="flex flex-col gap-2">
        <p className="text-sm font-medium text-foreground">Plazo</p>
        <div
          role="group"
          aria-label="Plazo en días"
          className="grid grid-cols-3 gap-2"
        >
          {TERM_DAYS.map((option) => (
            <ChoiceButton
              key={option}
              pressed={days === option}
              onClick={() => onDaysChange(option)}
            >
              {option} días
            </ChoiceButton>
          ))}
        </div>
        <input
          id="investment-days"
          type="number"
          inputMode="numeric"
          min={1}
          max={MAX_TERM_DAYS}
          step={1}
          aria-label="Otros días"
          value={days > 0 ? days : ""}
          aria-invalid={!daysAreValid}
          aria-describedby={daysAreValid ? undefined : "investment-days-error"}
          onChange={(event) => {
            const raw = event.target.value;
            onDaysChange(raw === "" ? 0 : Number(raw));
          }}
          placeholder="Otros días"
          className="h-10 w-full rounded-xl border border-border bg-transparent px-3 text-sm tabular-nums text-foreground placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none aria-invalid:border-destructive"
        />
        {!daysAreValid && (
          <p
            id="investment-days-error"
            role="alert"
            className="text-xs text-destructive"
          >
            Ingresá una cantidad entera de días entre 1 y {MAX_TERM_DAYS}.
          </p>
        )}
      </div>
    </div>
  );
}

function ChoiceButton({
  pressed,
  onClick,
  children,
}: {
  pressed: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={pressed}
      onClick={onClick}
      className={cn(
        "h-10 cursor-pointer rounded-xl border px-3 text-sm font-medium tabular-nums transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
        pressed
          ? "border-primary bg-primary/10 text-foreground"
          : "border-border bg-transparent text-muted-foreground hover:text-foreground hover:border-muted-foreground/30",
      )}
    >
      {children}
    </button>
  );
}
