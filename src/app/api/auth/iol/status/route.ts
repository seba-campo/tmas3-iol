import type { NextRequest } from "next/server";
import { handleIolStatus } from "@/server/api/auth-iol";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  return handleIolStatus(req);
}
