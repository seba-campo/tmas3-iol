import Anthropic from "@anthropic-ai/sdk";
import { NextRequest, NextResponse } from "next/server";

const client = new Anthropic();

export async function POST(req: NextRequest) {
  const { amount, currency, horizonDays, profile, engineResult, selectedTicker } = await req.json();

  const rec = engineResult.recommended;
  const alts = engineResult.alternatives?.slice(0, 3) ?? [];
  const disc = engineResult.discarded ?? [];
  const warnings = engineResult.warnings ?? [];
  const breakeven = engineResult.inflationBreakeven;
  const chosen = [rec, ...(engineResult.alternatives ?? [])].find(
    (item: any) => item.instrument.ticker === selectedTicker
  );
  const alternative = chosen && chosen !== rec ? chosen : null;
  const describe = (item: any) =>
    `${item.instrument.ticker} (${item.instrument.category}) — retorno ${(item.estimatedReturnPct * 100).toFixed(1)}%, vence en ${item.instrument.daysToMaturity} días`;

  const context = `Usuario invierte ${amount.toLocaleString("es-AR")} ${currency} a ${horizonDays} días, perfil ${profile}.
Mayor puntaje del comparador: ${describe(rec)}${alternative ? `\nElegido por el usuario (otra opción): ${describe(alternative)}` : ""}
Otras opciones: ${alts.map((a: any) => `${a.instrument.ticker} (${(a.estimatedReturnPct * 100).toFixed(1)}%)`).join(", ")}
Descartados: ${disc.length} instrumentos
${breakeven ? `Breakeven inflación: ${breakeven.toFixed(1)}% mensual` : ""}
${warnings.length ? `Alertas: ${warnings.join(", ")}` : ""}`;

  const msg = await client.messages.create({
    model: "claude-haiku-4-5-20251001",
    max_tokens: 300,
    messages: [{ role: "user", content: context }],
    system: `Explicás en lenguaje simple los resultados de un simulador que compara instrumentos de inversión según los filtros del usuario. Español rioplatense (voseo), claro y breve. Máximo 4 oraciones. ${alternative ? "Describí la opción que eligió el usuario y en qué se diferencia de la de mayor puntaje." : "Describí por qué ese instrumento obtuvo el mayor puntaje según los filtros."} No uses jerga (nada de TIR, TEM, duration — decí rendimiento, plazo, riesgo).
No des consejos ni recomendaciones: nunca digas "te recomiendo", "te conviene", "deberías" ni "es la mejor opción para vos". Solo describí datos y diferencias; la decisión es del usuario. No menciones instrumentos que no estén en los datos. Si hay fondos, mencioná que se pueden rescatar en cualquier momento. Si hay LECAPs en alternativas, aclaralo.`,
  });

  const text = msg.content[0].type === "text" ? msg.content[0].text : "";
  return NextResponse.json({ explanation: text });
}
