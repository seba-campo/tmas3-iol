import type { NextRequest } from "next/server";
import { handleIolLogout } from "@/server/api/auth-iol";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  return handleIolLogout(req);
}
