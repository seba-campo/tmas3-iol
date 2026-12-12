import { ThemeToggle } from "@/app/components/ThemeToggle";

export function AdvisorHeader() {
  return (
    <header className="reveal-up flex items-start justify-between gap-4 pb-2">
      <div className="flex flex-col gap-1.5">
        <p className="text-xs font-semibold tracking-widest text-[#00727D] uppercase dark:text-primary/80">
          Simulador de inversiones
        </p>
        <h1 className="text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
          Compará instrumentos según tu perfil
        </h1>
        <p className="text-sm text-muted-foreground">
          Elegí tu perfil, el monto y el plazo. Evaluamos instrumentos reales de
          IOL con rendimiento estimado y alertas.
        </p>
      </div>
      <div className="flex shrink-0 items-center gap-2">
        <span className="hidden rounded-md border border-border px-2.5 py-1 text-xs text-muted-foreground sm:inline-block">
          MCP
        </span>
        <ThemeToggle />
      </div>
    </header>
  );
}
