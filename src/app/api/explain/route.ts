import Anthropic from "@anthropic-ai/sdk";
import { NextRequest, NextResponse } from "next/server";

const client = new Anthropic();

export async function POST(req: NextRequest) {
  const { amount, currency, horizonDays, profile, engineResult } = await req.json();

  const rec = engineResult.recommended;
  const alts = engineResult.alternatives?.slice(0, 3) ?? [];
  const disc = engineResult.discarded ?? [];
  const warnings = engineResult.warnings ?? [];
  const breakeven = engineResult.inflationBreakeven;

  const context = `Usuario invierte ${amount.toLocaleString("es-AR")} ${currency} a ${horizonDays} días, perfil ${profile}.
Recomendado: ${rec.instrument.ticker} (${rec.instrument.category}) — retorno ${(rec.estimatedReturnPct * 100).toFixed(1)}%
Alternativas: ${alts.map((a: any) => `${a.instrument.ticker} (${(a.estimatedReturnPct * 100).toFixed(1)}%)`).join(", ")}
Descartados: ${disc.length} instrumentos
${breakeven ? `Breakeven inflación: ${breakeven.toFixed(1)}% mensual` : ""}
${warnings.length ? `Alertas: ${warnings.join(", ")}` : ""}`;

  const msg = await client.messages.create({
    model: "claude-haiku-4-5-20250414",
    max_tokens: 300,
    messages: [{ role: "user", content: context }],
    system: `Sos un asesor financiero que explica resultados de inversión en español rioplatense (voseo), claro y breve. Máximo 4 oraciones. Explicá por qué se eligió el recomendado. No uses jerga (nada de TIR, TEM, duration — decí rendimiento, plazo, riesgo).
No recomiendes nada distinto a lo que el motor eligió. Si hay fondos, mencioná que se pueden rescatar en cualquier momento. Si hay LECAPs en alternativas, aclaralo.`,
  });

  const text = msg.content[0].type === "text" ? msg.content[0].text : "";
  return NextResponse.json({ explanation: text });
}
