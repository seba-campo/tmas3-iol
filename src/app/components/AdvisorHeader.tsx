export function AdvisorHeader() {
  return (
    <header className="reveal-up flex flex-col gap-4 border-b border-border pb-6 sm:flex-row sm:items-end sm:justify-between">
      <div className="flex max-w-2xl flex-col gap-2">
        <p className="text-sm font-medium text-accent">Asesor de inversiones</p>
        <h1 className="text-balance text-3xl font-semibold sm:text-4xl">
          Perfil y cartera sugerida
        </h1>
        <p className="text-pretty text-muted-foreground">
          Elegí tu perfil, el monto y el plazo, y evaluamos instrumentos reales
          de IOL con su rendimiento estimado y alertas.
        </p>
      </div>
      <p className="w-fit rounded-full border border-border bg-card px-4 py-2 text-sm text-muted-foreground">
        Powered by MCP
      </p>
    </header>
  );
}
