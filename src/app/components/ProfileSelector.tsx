"use client";

import { useState } from "react";
import { PROFILE_OPTIONS } from "@/app/lib/investment-options";
import type { RiskProfile } from "@/types/engine";

interface ProfileSelectorProps {
  value: RiskProfile;
  onChange: (level: RiskProfile) => void;
}

export function ProfileSelector({ value, onChange }: ProfileSelectorProps) {
  const [previewLevel, setPreviewLevel] = useState<RiskProfile | null>(null);
  const shownLevel = previewLevel ?? value;
  const shownOption = PROFILE_OPTIONS.find(
    (option) => option.level === shownLevel,
  );

  return (
    <fieldset className="flex flex-col gap-3">
      <legend className="mb-2 text-sm font-medium text-foreground">
        Tu perfil de riesgo
      </legend>
      <div className="grid grid-cols-3 gap-2">
        {PROFILE_OPTIONS.map((option) => (
          <label
            key={option.level}
            onPointerEnter={() => setPreviewLevel(option.level)}
            onPointerLeave={() => setPreviewLevel(null)}
            className="cursor-pointer"
          >
            <input
              type="radio"
              name="risk-profile"
              value={option.level}
              checked={value === option.level}
              onChange={() => onChange(option.level)}
              onFocus={() => setPreviewLevel(option.level)}
              onBlur={() => setPreviewLevel(null)}
              className="peer sr-only"
            />
            <span className="flex h-10 items-center justify-center rounded-xl border border-border bg-transparent px-3 text-center text-sm font-medium text-muted-foreground transition-colors peer-[:not(:checked)]:hover:bg-muted/60 peer-checked:border-primary peer-checked:bg-primary/10 peer-checked:text-foreground peer-focus-visible:ring-2 peer-focus-visible:ring-ring">
              {option.label}
            </span>
          </label>
        ))}
      </div>
      <p
        aria-live="polite"
        className="min-h-12 rounded-xl bg-muted/40 p-3 text-sm dark:bg-white/[0.03] leading-relaxed text-muted-foreground"
      >
        {shownOption?.description}
      </p>
    </fieldset>
  );
}
