import { handleHealth } from "@/server/api/health";

export const dynamic = "force-dynamic";

export async function GET() {
  return handleHealth();
}
