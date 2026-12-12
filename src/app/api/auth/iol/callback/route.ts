import type { NextRequest } from "next/server";
import { handleIolCallback } from "@/server/api/auth-iol";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  return handleIolCallback(req);
}
