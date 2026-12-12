import { handleInstruments } from "@/server/api/instruments";

export const dynamic = "force-dynamic";

export async function GET() {
  return handleInstruments();
}
