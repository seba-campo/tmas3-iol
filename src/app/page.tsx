import { cookies } from "next/headers";
import { PortfolioAdvisor } from "@/app/components/PortfolioAdvisor";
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

  return (
    <main className="mx-auto flex w-full max-w-6xl flex-col gap-8 px-4 pb-16 pt-8 sm:px-6 lg:px-8">
      <PortfolioAdvisor
        initialAuthStatus={initialStatus}
        authFeedback={params.auth}
      />
    </main>
  );
}
