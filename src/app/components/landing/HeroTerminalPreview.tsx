"use client";

import { useState } from "react";
import { cn } from "@/app/lib/utils";

const ILLUSTRATIVE_LECAP_TEM = 2.08;
const ILLUSTRATIVE_CER_REAL_TEM = 0.12;
const ILLUSTRATIVE_BREAKEVEN = 1.96;

export function HeroTerminalPreview() {
  const [expectedInflation, setExpectedInflation] = useState(2.2);

  const cerWins = expectedInflation > ILLUSTRATIVE_BREAKEVEN;
  const cerEstimatedTem = ILLUSTRATIVE_CER_REAL_TEM + expectedInflation;
  const activeTicker = cerWins ? "X29E7" : "S29E7";
  const activeType = cerWins ? "CER Soberano" : "LECAP Tasa Fija";
  const activeTem = cerWins ? cerEstimatedTem : ILLUSTRATIVE_LECAP_TEM;
  const diffPct = Math.abs(cerEstimatedTem - ILLUSTRATIVE_LECAP_TEM);

  return (
    <div className="relative">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -inset-4 rounded-3xl bg-gradient-to-tr from-primary/15 via-primary/5 to-success/10 blur-2xl dark:from-primary/20 dark:via-transparent dark:to-success/15"
      />

      <div className="relative overflow-hidden rounded-2xl border border-border bg-card shadow-xl dark:border-white/[0.08]">
        {/* Terminal top bar */}
        <div className="flex items-center justify-between border-b border-border bg-muted/40 px-4 py-2.5 dark:border-white/[0.06]">
          <div className="flex items-center gap-2">
            <span className="size-2.5 rounded-full bg-destructive/70" />
            <span className="size-2.5 rounded-full bg-amber-400/70" />
            <span className="size-2.5 rounded-full bg-success/70" />
            <span className="ml-2 font-mono text-[11px] text-muted-foreground">
              engine/evaluate · demo
            </span>
          </div>
          <span className="rounded bg-primary/10 px-2 py-0.5 text-[10px] font-semibold tracking-wide text-[#00727D] uppercase dark:text-primary">
            Vista previa ilustrativa
          </span>
        </div>

        <div className="flex flex-col gap-4 p-5">
          {/* Active recommendation header */}
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-[11px] font-medium tracking-wider text-muted-foreground uppercase">
                Mejor opción para tu escenario
              </p>
              <div className="mt-1 flex items-baseline gap-2.5">
                <span className="font-mono text-2xl font-bold tracking-tight text-foreground">
                  {activeTicker}
                </span>
                <span className="rounded-md border border-border bg-muted/50 px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
                  {activeType}
                </span>
              </div>
            </div>

            <div className="text-right">
              <p className="text-[11px] text-muted-foreground">TEM estimada</p>
              <p className="font-mono text-xl font-bold text-success tabular-nums">
                {activeTem.toFixed(2)}%
              </p>
            </div>
          </div>

          {/* Metrics grid */}
          <div className="grid grid-cols-3 gap-2.5">
            <div className="rounded-xl border border-border bg-background/60 p-3 dark:border-white/[0.06]">
              <p className="text-[11px] text-muted-foreground">Plazo</p>
              <p className="mt-0.5 font-mono text-sm font-semibold tabular-nums">
                49 días
              </p>
            </div>
            <div className="rounded-xl border border-border bg-background/60 p-3 dark:border-white/[0.06]">
              <p className="text-[11px] text-muted-foreground">Break-even</p>
              <p className="mt-0.5 font-mono text-sm font-semibold text-primary tabular-nums">
                {ILLUSTRATIVE_BREAKEVEN.toFixed(2)}% / mes
              </p>
            </div>
            <div className="rounded-xl border border-border bg-background/60 p-3 dark:border-white/[0.06]">
              <p className="text-[11px] text-muted-foreground">Liquidez</p>
              <p className="mt-0.5 font-mono text-sm font-semibold text-success">
                Alta ✓
              </p>
            </div>
          </div>

          {/* Interactive break-even slider */}
          <div className="rounded-xl border border-border bg-muted/30 p-3.5 dark:border-white/[0.06]">
            <div className="flex items-center justify-between gap-2 text-xs">
              <label
                htmlFor="hero-inflation-slider"
                className="font-medium text-foreground"
              >
                Inflación mensual esperada
              </label>
              <span className="font-mono font-semibold text-foreground tabular-nums">
                {expectedInflation.toFixed(1)}%
              </span>
            </div>
            <input
              id="hero-inflation-slider"
              type="range"
              min={0.8}
              max={4.0}
              step={0.1}
              value={expectedInflation}
              onChange={(e) => setExpectedInflation(Number(e.target.value))}
              className="mt-2.5 h-1.5 w-full cursor-pointer appearance-none rounded-lg bg-border accent-primary"
            />
            <div className="mt-2 flex items-center justify-between text-[11px] text-muted-foreground">
              <span>0.8% (gana LECAP)</span>
              <span
                className={cn(
                  "font-medium",
                  cerWins
                    ? "text-success"
                    : "text-[#00727D] dark:text-primary",
                )}
              >
                {cerWins
                  ? `CER supera por +${diffPct.toFixed(2)}% mensual`
                  : `LECAP supera por +${diffPct.toFixed(2)}% mensual`}
              </span>
              <span>4.0% (gana CER)</span>
            </div>
          </div>

          {/* Pipeline status footer */}
          <div className="flex items-center justify-between border-t border-border pt-3 text-[11px] text-muted-foreground dark:border-white/[0.06]">
            <span>1. Motor determinístico</span>
            <span>→</span>
            <span>2. Simulación IOL</span>
            <span>→</span>
            <span className="font-medium text-foreground">3. Confirmación</span>
          </div>
        </div>
      </div>
    </div>
  );
}
