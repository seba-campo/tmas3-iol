import { ThemeToggle } from "@/app/components/ThemeToggle";
import { buttonVariants } from "@/app/components/ui/button";
import { cn } from "@/app/lib/utils";
import type { AuthStatus } from "@/types/auth";
import { HeroTerminalPreview } from "./HeroTerminalPreview";

interface SaasLandingProps {
  initialAuthStatus: AuthStatus;
  authFeedback?: string;
}

const AUTH_FEEDBACK_BANNERS: Record<
  string,
  { tone: "warn" | "error"; text: string }
> = {
  denied: {
    tone: "warn",
    text: "Autorización cancelada en IOL. Podés volver a intentarlo cuando quieras.",
  },
  error: {
    tone: "error",
    text: "No se pudo completar la autenticación con IOL. Intentá nuevamente.",
  },
  config_error: {
    tone: "error",
    text: "Falta configurar SESSION_SECRET en .env (mínimo 16 caracteres) para habilitar las sesiones.",
  },
};

const CAPABILITIES = [
  "LECAPs & BONCAPs",
  "Bonos CER soberanos",
  "Cauciones 1–3 días",
  "Curvas en vivo vía MCP",
  "Explicación con IA",
];

const STEPS = [
  {
    num: "01",
    title: "Conectá tu cuenta de IOL",
    description:
      "Iniciás sesión directamente en InvertirOnline vía OAuth 2.1 + PKCE. Tus credenciales nunca pasan por esta aplicación.",
  },
  {
    num: "02",
    title: "Evaluá con el motor determinístico",
    description:
      "Elegís monto, horizonte en días, perfil de riesgo e inflación esperada. Filtramos vencimientos, liquidez y break-even.",
  },
  {
    num: "03",
    title: "Simulá y confirmá con doble candado",
    description:
      "Antes de operar ves la simulación real con comisiones de IOL. Solo se ejecuta la orden si confirmás explícitamente.",
  },
];

const FAQS = [
  {
    q: "¿La IA puede inventar tasas o ejecutar órdenes por su cuenta?",
    a: "No. Todos los rendimientos, filtros y puntajes los calcula el motor determinístico con datos del MCP de IOL. La IA solo explica el resultado ya calculado, y ninguna orden se envía sin simulación previa y confirmación explícita.",
  },
  {
    q: "¿Por qué necesito conectar mi cuenta de IOL para simular?",
    a: "El servidor MCP oficial de IOL exige un token Bearer autenticado incluso para consultar curvas de rendimiento y cotizaciones de mercado.",
  },
  {
    q: "¿Qué pasa con mis datos personales y credenciales?",
    a: "El login ocurre en el dominio oficial de IOL con OAuth 2.1 + PKCE. Las herramientas de datos personales en MCP están bloqueadas y la IA nunca recibe tu saldo ni tus tenencias.",
  },
  {
    q: "¿Qué instrumentos evalúa el motor?",
    a: "Evalúa curvas soberanas en pesos a tasa fija (LECAPs/BONCAPs), bonos ajustados por CER y referencias de caución de corto plazo, descartando cotizaciones inválidas o ilíquidas.",
  },
];

export function SaasLanding({
  initialAuthStatus,
  authFeedback,
}: SaasLandingProps) {
  const feedbackBanner = authFeedback
    ? AUTH_FEEDBACK_BANNERS[authFeedback]
    : undefined;
  const canConnect = initialAuthStatus.configured;

  return (
    <div className="min-h-dvh">
      {/* Sticky Navbar */}
      <header className="sticky top-0 z-40 border-b border-border/80 bg-background/80 backdrop-blur-md dark:border-white/[0.06]">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
          <a href="#" className="flex items-center gap-2.5">
            <span className="flex size-8 items-center justify-center rounded-lg bg-primary/15 font-mono text-xs font-bold text-[#00727D] ring-1 ring-primary/30 dark:text-primary">
              RF
            </span>
            <span className="text-sm font-semibold tracking-tight text-foreground">
              IOL Renta Fija
            </span>
            <span className="hidden rounded border border-border px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground sm:inline-block">
              MCP
            </span>
          </a>

          <nav
            aria-label="Navegación principal"
            className="hidden items-center gap-6 text-sm text-muted-foreground md:flex"
          >
            <a
              href="#motor"
              className="transition-colors hover:text-foreground"
            >
              Motor
            </a>
            <a
              href="#flujo"
              className="transition-colors hover:text-foreground"
            >
              Cómo funciona
            </a>
            <a
              href="#seguridad"
              className="transition-colors hover:text-foreground"
            >
              Seguridad
            </a>
            <a href="#faq" className="transition-colors hover:text-foreground">
              FAQ
            </a>
          </nav>

          <div className="flex items-center gap-2">
            <ThemeToggle />
            <a
              href="/api/auth/iol/login"
              aria-disabled={!canConnect}
              className={cn(
                buttonVariants({ variant: "default", size: "sm" }),
                !canConnect && "pointer-events-none opacity-40",
              )}
            >
              Conectar con IOL
            </a>
          </div>
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-6xl flex-col gap-20 px-4 pb-20 pt-10 sm:px-6 lg:pt-16">
        {/* Feedback Banner */}
        {feedbackBanner && (
          <div
            role="status"
            className={cn(
              "rounded-xl border px-4 py-3 text-sm",
              feedbackBanner.tone === "warn"
                ? "border-amber-500/30 bg-amber-500/5 text-amber-600 dark:text-amber-400"
                : "border-destructive/30 bg-destructive/5 text-destructive",
            )}
          >
            {feedbackBanner.text}
          </div>
        )}

        {/* Hero Section (Split Layout) */}
        <section className="reveal-up grid items-center gap-10 lg:grid-cols-12 lg:gap-12">
          <div className="flex flex-col gap-6 lg:col-span-6">
            <div className="inline-flex w-fit items-center gap-2 rounded-full border border-primary/30 bg-primary/10 px-3 py-1 text-xs font-medium text-[#00727D] dark:text-primary">
              <span
                aria-hidden="true"
                className="size-1.5 rounded-full bg-success"
              />
              Conectado al MCP oficial de IOL
            </div>

            <h1 className="text-balance text-3xl font-bold tracking-tight text-foreground sm:text-5xl sm:leading-[1.1]">
              Renta fija argentina, calculada con datos reales de IOL.
            </h1>

            <p className="max-w-xl text-pretty text-base leading-relaxed text-muted-foreground sm:text-lg">
              Compará LECAPs, BONCAPs, bonos CER y cauciones según tu plazo y
              perfil. Un motor determinístico hace las cuentas; la IA solo las
              explica en lenguaje claro.
            </p>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <a
                href="/api/auth/iol/login"
                aria-disabled={!canConnect}
                className={cn(
                  buttonVariants({ variant: "default", size: "lg" }),
                  !canConnect && "pointer-events-none opacity-40",
                )}
              >
                Conectar con IOL
              </a>
              <a
                href="#flujo"
                className={buttonVariants({ variant: "outline", size: "lg" })}
              >
                Ver cómo funciona
              </a>
            </div>

            <div className="flex flex-wrap items-center gap-x-5 gap-y-2 pt-2 text-xs text-muted-foreground">
              <span className="inline-flex items-center gap-1.5">
                <span className="text-success">✓</span> OAuth 2.1 + PKCE
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="text-success">✓</span> Cero tasas inventadas
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="text-success">✓</span> Doble confirmación
              </span>
            </div>
          </div>

          <div className="lg:col-span-6">
            <HeroTerminalPreview />
          </div>
        </section>

        {/* Capabilities Strip */}
        <section
          aria-label="Instrumentos y capacidades"
          className="rounded-2xl border border-border bg-card/60 px-5 py-4 dark:border-white/[0.06]"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span className="text-xs font-semibold tracking-wider text-muted-foreground uppercase">
              Cobertura de mercado
            </span>
            <div className="flex flex-wrap items-center gap-2">
              {CAPABILITIES.map((item) => (
                <span
                  key={item}
                  className="rounded-lg border border-border bg-background/70 px-3 py-1 text-xs font-medium text-foreground dark:border-white/[0.06]"
                >
                  {item}
                </span>
              ))}
            </div>
          </div>
        </section>

        {/* Bento Grid */}
        <section id="motor" className="scroll-mt-24 flex flex-col gap-6">
          <div className="flex flex-col gap-2">
            <p className="text-xs font-semibold tracking-widest text-[#00727D] uppercase dark:text-primary">
              Motor de evaluación
            </p>
            <h2 className="text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
              Precisión cuantitativa sin planillas manuales
            </h2>
            <p className="max-w-2xl text-sm text-muted-foreground sm:text-base">
              Cada recomendación nace de reglas explícitas sobre curvas de
              rendimiento reales, nunca de estimaciones generativas.
            </p>
          </div>

          <div className="grid gap-4 md:grid-cols-6">
            {/* Card 1 */}
            <article className="flex flex-col justify-between gap-4 rounded-2xl border border-border bg-card p-6 dark:border-white/[0.06] md:col-span-4">
              <div className="flex flex-col gap-2">
                <span className="w-fit rounded-md bg-primary/10 px-2.5 py-1 font-mono text-[11px] font-semibold text-[#00727D] dark:text-primary">
                  DETERMINÍSTICO
                </span>
                <h3 className="text-lg font-semibold text-foreground">
                  Cálculos exactos antes de cualquier explicación
                </h3>
                <p className="text-sm leading-relaxed text-muted-foreground">
                  Normalizamos tasas de curvas soberanas y cauciones, calculamos
                  el rendimiento directo al vencimiento y rankeamos opciones por
                  puntaje de riesgo/retorno. La IA recibe el resultado cerrado y
                  lo traduce a español claro.
                </p>
              </div>
              <div className="rounded-xl border border-border bg-background/70 px-4 py-3 font-mono text-xs text-muted-foreground dark:border-white/[0.06]">
                rendimiento = finalAmount / dirtyPrice - 1
              </div>
            </article>

            {/* Card 2 */}
            <article className="flex flex-col justify-between gap-4 rounded-2xl border border-border bg-card p-6 dark:border-white/[0.06] md:col-span-2">
              <div className="flex flex-col gap-2">
                <span className="w-fit rounded-md bg-success/10 px-2.5 py-1 font-mono text-[11px] font-semibold text-success">
                  CER VS. LECAP
                </span>
                <h3 className="text-lg font-semibold text-foreground">
                  Break-even de inflación
                </h3>
                <p className="text-sm leading-relaxed text-muted-foreground">
                  Calculamos la inflación mensual exacta a la que un bono CER
                  empata a una LECAP y te dejamos ajustarla con un slider.
                </p>
              </div>
              <p className="font-mono text-xs text-muted-foreground">
                TIR real + inflación esperada
              </p>
            </article>

            {/* Card 3 */}
            <article className="flex flex-col justify-between gap-4 rounded-2xl border border-border bg-card p-6 dark:border-white/[0.06] md:col-span-2">
              <div className="flex flex-col gap-2">
                <span className="w-fit rounded-md border border-border bg-muted/50 px-2.5 py-1 font-mono text-[11px] font-semibold text-foreground">
                  FILTROS DE RIESGO
                </span>
                <h3 className="text-lg font-semibold text-foreground">
                  Liquidez y plazo bajo control
                </h3>
                <p className="text-sm leading-relaxed text-muted-foreground">
                  Descartamos cotizaciones inválidas, instrumentos con bajo
                  volumen operado o vencimientos que excedan tu horizonte.
                </p>
              </div>
              <p className="font-mono text-xs text-muted-foreground">
                cash · trades · daysToMaturity
              </p>
            </article>

            {/* Card 4 */}
            <article className="flex flex-col justify-between gap-4 rounded-2xl border border-border bg-card p-6 dark:border-white/[0.06] md:col-span-4">
              <div className="flex flex-col gap-2">
                <span className="w-fit rounded-md bg-primary/10 px-2.5 py-1 font-mono text-[11px] font-semibold text-[#00727D] dark:text-primary">
                  DOBLE CANDADO
                </span>
                <h3 className="text-lg font-semibold text-foreground">
                  Recomendar → Simular → Confirmar
                </h3>
                <p className="text-sm leading-relaxed text-muted-foreground">
                  Ninguna operación se ejecuta a ciegas. Primero simulamos la
                  compra con comisiones reales en IOL, emitimos un token de
                  confirmación de corta duración y recién ejecutamos tras tu
                  confirmación explícita.
                </p>
              </div>
              <div className="flex flex-wrap gap-2 text-xs text-muted-foreground">
                <span className="rounded-md border border-border px-2.5 py-1 dark:border-white/[0.06]">
                  simulate_fixed_income_by_amount
                </span>
                <span className="rounded-md border border-border px-2.5 py-1 dark:border-white/[0.06]">
                  confirmToken firmado
                </span>
              </div>
            </article>
          </div>
        </section>

        {/* 3-Step Flow */}
        <section id="flujo" className="scroll-mt-24 flex flex-col gap-6">
          <div className="flex flex-col gap-2">
            <p className="text-xs font-semibold tracking-widest text-[#00727D] uppercase dark:text-primary">
              Cómo funciona
            </p>
            <h2 className="text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
              De pesos parados a orden simulada en tres pasos
            </h2>
          </div>

          <div className="grid gap-4 md:grid-cols-3">
            {STEPS.map((step) => (
              <div
                key={step.num}
                className="flex flex-col gap-3 rounded-2xl border border-border bg-card p-6 dark:border-white/[0.06]"
              >
                <span className="font-mono text-xs font-bold text-primary">
                  {step.num}
                </span>
                <h3 className="text-base font-semibold text-foreground">
                  {step.title}
                </h3>
                <p className="text-sm leading-relaxed text-muted-foreground">
                  {step.description}
                </p>
              </div>
            ))}
          </div>
        </section>

        {/* Security & Privacy */}
        <section
          id="seguridad"
          className="scroll-mt-24 rounded-2xl border border-border bg-card p-6 sm:p-8 dark:border-white/[0.06]"
        >
          <div className="grid gap-8 lg:grid-cols-12 lg:items-center">
            <div className="flex flex-col gap-3 lg:col-span-5">
              <p className="text-xs font-semibold tracking-widest text-[#00727D] uppercase dark:text-primary">
                Seguridad & Privacidad
              </p>
              <h2 className="text-2xl font-bold tracking-tight text-foreground">
                Arquitectura diseñada para proteger tu cuenta
              </h2>
              <p className="text-sm leading-relaxed text-muted-foreground">
                El navegador nunca accede a tus tokens OAuth. Toda la sesión
                vive cifrada en el servidor Next.js con políticas estrictas de
                acceso.
              </p>
            </div>

            <div className="grid gap-3 sm:grid-cols-3 lg:col-span-7">
              <div className="rounded-xl border border-border bg-background/60 p-4 dark:border-white/[0.06]">
                <p className="text-sm font-semibold text-foreground">
                  Cookies cifradas
                </p>
                <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">
                  Sesión guardada en cookies HttpOnly cifradas con AES-256-GCM y
                  refresh automático.
                </p>
              </div>
              <div className="rounded-xl border border-border bg-background/60 p-4 dark:border-white/[0.06]">
                <p className="text-sm font-semibold text-foreground">
                  MCP restringido
                </p>
                <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">
                  Bloqueo duro sobre herramientas personales de MCP; solo datos
                  de mercado y simulación.
                </p>
              </div>
              <div className="rounded-xl border border-border bg-background/60 p-4 dark:border-white/[0.06]">
                <p className="text-sm font-semibold text-foreground">
                  IA sin datos privados
                </p>
                <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">
                  Tu saldo y tenencias se leen solo en la UI y nunca se envían
                  al modelo de lenguaje.
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* FAQ */}
        <section id="faq" className="scroll-mt-24 flex flex-col gap-6">
          <div className="flex flex-col gap-2">
            <p className="text-xs font-semibold tracking-widest text-[#00727D] uppercase dark:text-primary">
              Preguntas frecuentes
            </p>
            <h2 className="text-2xl font-bold tracking-tight text-foreground">
              Lo que necesitás saber antes de conectar
            </h2>
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            {FAQS.map((item) => (
              <div
                key={item.q}
                className="rounded-2xl border border-border bg-card p-5 dark:border-white/[0.06]"
              >
                <h3 className="text-sm font-semibold text-foreground">
                  {item.q}
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
                  {item.a}
                </p>
              </div>
            ))}
          </div>
        </section>

        {/* Final CTA */}
        <section className="relative overflow-hidden rounded-2xl border border-primary/25 bg-gradient-to-br from-primary/10 via-card to-card p-8 text-center sm:p-12">
          <div className="mx-auto flex max-w-xl flex-col items-center gap-4">
            <h2 className="text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
              Empezá a evaluar renta fija con datos reales de hoy
            </h2>
            <p className="text-sm text-muted-foreground sm:text-base">
              Conectá tu cuenta de InvertirOnline en segundos y compará
              instrumentos según tu horizonte.
            </p>
            <a
              href="/api/auth/iol/login"
              aria-disabled={!canConnect}
              className={cn(
                buttonVariants({ variant: "default", size: "lg" }),
                "mt-2",
                !canConnect && "pointer-events-none opacity-40",
              )}
            >
              Conectar con IOL
            </a>
          </div>
        </section>
      </main>

      <footer className="mx-auto w-full max-w-6xl px-4 pb-10 sm:px-6">
        <p className="border-t border-border pt-6 text-pretty text-xs leading-relaxed text-muted-foreground">
          Los rendimientos mostrados son estimativos y no garantizan resultados
          futuros. Invertir conlleva riesgos, incluyendo la posible pérdida del
          capital. Esta herramienta es informativa y no constituye asesoramiento
          financiero profesional.
        </p>
      </footer>
    </div>
  );
}
