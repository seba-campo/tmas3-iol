import type { NextRequest } from "next/server";
import { handleAccountSummary } from "@/server/api/account-summary";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  return handleAccountSummary(request);
}
