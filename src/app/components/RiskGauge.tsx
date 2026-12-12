import type { CSSProperties } from "react";
import { cssVars } from "@/app/lib/utils";

const RING_RADIUS = 44;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;

interface RiskGaugeProps {
  score: number;
  maxScore?: number;
}

export function RiskGauge({ score, maxScore = 100 }: RiskGaugeProps) {
  const progress = Math.min(Math.max(score / maxScore, 0), 1);
  const offset = RING_CIRCUMFERENCE * (1 - progress);
  const displayScore =
    maxScore >= 10 ? Math.round(score).toString() : score.toFixed(1);

  return (
    <div className="group relative size-[88px] shrink-0">
      <svg
        viewBox="0 0 100 100"
        className="size-full -rotate-90"
        role="img"
        aria-label={`Puntaje ${displayScore} de ${maxScore}`}
      >
        <circle
          cx="50"
          cy="50"
          r={RING_RADIUS}
          fill="none"
          strokeWidth="3"
          className="stroke-muted"
        />
        <circle
          cx="50"
          cy="50"
          r={RING_RADIUS}
          fill="none"
          strokeWidth="4"
          strokeLinecap="round"
          strokeDasharray={RING_CIRCUMFERENCE}
          strokeDashoffset={offset}
          className="ring-progress stroke-primary"
          style={
            cssVars({
              "--ring-circumference": `${RING_CIRCUMFERENCE}`,
            }) as CSSProperties
          }
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span className="text-2xl font-semibold tabular-nums text-foreground">
          {displayScore}
        </span>
        <span className="text-[10px] text-muted-foreground">/{maxScore}</span>
      </div>
      <div className="pointer-events-none absolute -bottom-10 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-lg bg-foreground px-3 py-1.5 text-xs text-background opacity-0 shadow-lg transition-opacity group-hover:opacity-100">
        Puntaje del motor: rendimiento, liquidez y horizonte según tu perfil
      </div>
    </div>
  );
}
