import { NextResponse } from "next/server";

/**
 * Handler básico de healthcheck.
 * No ejecuta lógica de negocio ni accede a servicios externos.
 */
export async function handleHealth() {
  return NextResponse.json(
    {
      ok: true,
      service: "iol-hackaton-tmas3",
      timestamp: new Date().toISOString(),
    },
    { status: 200 },
  );
}
