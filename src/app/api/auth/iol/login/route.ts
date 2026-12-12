import type { NextRequest } from "next/server";
import { handleIolLogin } from "@/server/api/auth-iol";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  return handleIolLogin(req);
}
