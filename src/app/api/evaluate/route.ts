import type { NextRequest } from "next/server";
import { handleEvaluate } from "@/server/api/evaluate";

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  return handleEvaluate(request);
}
