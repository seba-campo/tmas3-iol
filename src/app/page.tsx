import { cookies } from "next/headers";
import { PortfolioAdvisor } from "@/app/components/PortfolioAdvisor";
import { SaasLanding } from "@/app/components/landing/SaasLanding";
import {
  isAuthConfigured,
  readSessionFromCookies,
} from "@/server/auth/session";
import type { AuthStatus } from "@/types/auth";

export const dynamic = "force-dynamic";

export default async function HomePage({
  searchParams,
}: {
  searchParams: Promise<{ auth?: string }>;
}) {
  const params = await searchParams;
  const cookieStore = await cookies();
  const configured = isAuthConfigured();
  const session = configured ? readSessionFromCookies(cookieStore) : null;
  const now = Date.now();
  const hasUsableSession =
    session !== null &&
    (session.tokens.expiresAt > now || Boolean(session.tokens.refreshToken));

  const initialStatus: AuthStatus = {
    authenticated: hasUsableSession,
    configured,
    expiresAt: hasUsableSession ? session.tokens.expiresAt : undefined,
  };

  if (!hasUsableSession) {
    return (
      <SaasLanding
        initialAuthStatus={initialStatus}
        authFeedback={params.auth}
      />
    );
  }

  return (
    <>
      <main className="mx-auto flex w-full max-w-[800px] flex-col gap-6 px-4 pb-10 pt-6 sm:px-6">
        <PortfolioAdvisor
          initialAuthStatus={initialStatus}
          authFeedback={params.auth}
        />
      </main>
      <footer className="mx-auto w-full max-w-[800px] px-4 pb-10 sm:px-6">
        <p className="border-t border-border pt-5 text-pretty text-xs leading-relaxed text-muted-foreground">
          Los rendimientos mostrados son estimativos y no garantizan resultados
          futuros. Invertir conlleva riesgos, incluyendo la posible pérdida del
          capital. Esta herramienta es informativa y no constituye asesoramiento
          financiero profesional.
        </p>
      </footer>
    </>
  );
}
