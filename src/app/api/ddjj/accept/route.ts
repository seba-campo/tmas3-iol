import type { NextRequest } from "next/server";
import { handleAcceptDdjj } from "@/server/api/ddjj-accept";

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  return handleAcceptDdjj(request);
}
