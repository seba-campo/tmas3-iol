import type { NextRequest } from "next/server";
import { handleSimulate } from "@/server/api/simulate";

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  return handleSimulate(request);
}
