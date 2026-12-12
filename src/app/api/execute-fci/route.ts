import type { NextRequest } from "next/server";
import { handleExecuteFci } from "@/server/api/execute-fci";

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  return handleExecuteFci(request);
}
