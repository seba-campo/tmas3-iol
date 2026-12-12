import { NextResponse } from "next/server";

/**
 * Handler stub para listar instrumentos disponibles.
 * Por ahora devuelve HTTP 200 sin consultar el MCP ni ejecutar el motor.
 */
export async function handleInstruments() {
  return NextResponse.json(
    {
      ok: true,
      instruments: [],
      message: "Stub endpoint - sin lógica implementada",
    },
    { status: 200 },
  );
}
