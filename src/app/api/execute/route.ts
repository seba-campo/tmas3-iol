import type { NextRequest } from "next/server";
import { handleExecute } from "@/server/api/execute";

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  return handleExecute(request);
}
