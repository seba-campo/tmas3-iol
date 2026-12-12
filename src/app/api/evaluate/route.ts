import { handleEvaluate } from "@/server/api/evaluate";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  return handleEvaluate(request);
}
