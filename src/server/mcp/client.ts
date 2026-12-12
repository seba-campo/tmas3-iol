// src/server/mcp/client.ts
//
// Cliente mínimo del MCP de IOL (Streamable HTTP). Solo permite herramientas de datos de
// mercado: las que devuelven datos personales (get_balance, get_portfolio, get_activities)
// y las de ejecución están bloqueadas acá (AGENTS.md, reglas 6 y 7).
//
// Variables de entorno: IOL_MCP_URL (obligatoria), IOL_MCP_TOKEN (opcional, Bearer).

import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";

export const ALLOWED_TOOLS = [
  "get_yield_curve",
  "get_yield_curves",
  "get_yield_curve_instruments",
  "get_caucion_rates",
  "get_caucion_rate",
  "get_fci_funds",
  "get_price_history",
  "get_asset_quote",
  "get_fixed_income_analytics",
] as const;

export type AllowedTool = (typeof ALLOWED_TOOLS)[number];

/** Firma que usan los fetchers; se puede inyectar un mock en tests. */
export type McpCaller = (tool: AllowedTool, args: Record<string, unknown>) => Promise<unknown>;

let clientPromise: Promise<Client> | undefined;

async function getClient(): Promise<Client> {
  if (!clientPromise) {
    const url = process.env.IOL_MCP_URL;
    if (!url) throw new Error("Falta la variable de entorno IOL_MCP_URL");
    const token = process.env.IOL_MCP_TOKEN;
    const transport = new StreamableHTTPClientTransport(new URL(url), {
      requestInit: token ? { headers: { Authorization: `Bearer ${token}` } } : undefined,
    });
    const client = new Client({ name: "tmas3-iol", version: "0.1.0" });
    clientPromise = client.connect(transport).then(() => client);
    clientPromise.catch(() => {
      clientPromise = undefined; // permitir reintento
    });
  }
  return clientPromise;
}

/** Llama a una herramienta del MCP y devuelve el payload JSON ya parseado. */
export const callMcpTool: McpCaller = async (tool, args) => {
  if (!(ALLOWED_TOOLS as readonly string[]).includes(tool)) {
    throw new Error(`Herramienta MCP no permitida: ${tool}`);
  }
  const client = await getClient();
  const res = await client.callTool({ name: tool, arguments: args });
  if (res.isError) throw new Error(`MCP ${tool} devolvió error: ${JSON.stringify(res.content)}`);
  if (res.structuredContent !== undefined) return res.structuredContent;
  const content = res.content as Array<{ type: string; text?: string }> | undefined;
  const text = content?.find((c) => c.type === "text")?.text;
  if (text === undefined) throw new Error(`MCP ${tool}: respuesta sin contenido de texto`);
  return JSON.parse(text) as unknown;
};
