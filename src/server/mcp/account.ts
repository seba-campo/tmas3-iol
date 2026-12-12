// src/server/mcp/account.ts

import type { AccountSummary } from "../../types/account";
import type { IolSession } from "../../types/auth";
import {
  normalizeBalances,
  normalizePortfolio,
} from "./account-normalizer";
import {
  McpAuthRequiredError,
  withMcpSession,
  type McpToolDefinition,
} from "./client";

interface ToolCallRawResult {
  isError?: boolean;
  structuredContent?: unknown;
  content?: Array<{ type: string; text?: string }>;
}

interface JsonSchemaProperty {
  type?: string | string[];
  enum?: unknown[];
  anyOf?: Array<{ enum?: unknown[]; type?: string }>;
  oneOf?: Array<{ enum?: unknown[]; type?: string }>;
}

interface JsonSchemaObject {
  properties?: Record<string, JsonSchemaProperty>;
}

function extractEnumValues(prop?: JsonSchemaProperty): string[] | undefined {
  if (!prop) return undefined;
  const direct = Array.isArray(prop.enum)
    ? prop.enum.filter((v): v is string => typeof v === "string")
    : [];
  if (direct.length > 0) return direct;

  const variants = [...(prop.anyOf ?? []), ...(prop.oneOf ?? [])];
  const nested = variants.flatMap((variant) =>
    Array.isArray(variant.enum)
      ? variant.enum.filter((v): v is string => typeof v === "string")
      : [],
  );
  return nested.length > 0 ? nested : undefined;
}

function coerceToSchemaEnum(
  value: string,
  prop?: JsonSchemaProperty,
): string {
  const allowed = extractEnumValues(prop);
  if (!allowed || allowed.length === 0) return value;
  const exact = allowed.find((entry) => entry.toLowerCase() === value.toLowerCase());
  if (exact) return exact;
  if (value.toUpperCase() === "AR") {
    const argentinaMatch = allowed.find((entry) =>
      entry.toLowerCase().includes("argentin"),
    );
    if (argentinaMatch) return argentinaMatch;
  }
  return allowed[0];
}

function buildBalanceArgs(toolDef?: McpToolDefinition): Record<string, unknown> {
  if (!toolDef || toolDef.inputSchema === undefined) {
    return { country: "AR" };
  }
  const objSchema =
    typeof toolDef.inputSchema === "object" && toolDef.inputSchema !== null
      ? (toolDef.inputSchema as JsonSchemaObject)
      : undefined;
  const properties = objSchema?.properties;
  if (!properties || Object.keys(properties).length === 0) {
    return {};
  }

  const out: Record<string, unknown> = {};
  for (const propName of Object.keys(properties)) {
    const normalized = propName.toLowerCase();
    if (normalized === "country" || normalized === "pais") {
      out[propName] = coerceToSchemaEnum("AR", properties[propName]);
    }
  }
  return out;
}

function buildPortfolioArgs(toolDef?: McpToolDefinition): Record<string, unknown> {
  if (!toolDef || toolDef.inputSchema === undefined) {
    return { country: "AR" };
  }
  const objSchema =
    typeof toolDef.inputSchema === "object" && toolDef.inputSchema !== null
      ? (toolDef.inputSchema as JsonSchemaObject)
      : undefined;
  const properties = objSchema?.properties;
  if (!properties || Object.keys(properties).length === 0) {
    return {};
  }

  const out: Record<string, unknown> = {};
  for (const propName of Object.keys(properties)) {
    const normalized = propName.toLowerCase();
    if (normalized === "country" || normalized === "pais") {
      out[propName] = coerceToSchemaEnum("AR", properties[propName]);
    } else if (
      normalized === "valuation_currency" ||
      normalized === "currency" ||
      normalized === "moneda"
    ) {
      out[propName] = coerceToSchemaEnum("ARS", properties[propName]);
    }
  }
  return out;
}

function unwrapMcpToolResult(tool: string, raw: unknown): unknown {
  const res = (raw ?? {}) as ToolCallRawResult;
  const text = (res.content ?? [])
    .filter((c) => c.type === "text" && typeof c.text === "string")
    .map((c) => c.text as string)
    .join("\n")
    .trim();

  if (res.isError) {
    throw new Error(text || `MCP ${tool} devolvió un error.`);
  }
  if (res.structuredContent !== undefined) {
    return res.structuredContent;
  }
  if (text.length === 0) {
    return {};
  }
  try {
    return JSON.parse(text) as unknown;
  } catch (err) {
    const reason = err instanceof Error ? err.message : String(err);
    throw new Error(`MCP ${tool}: JSON inválido (${reason}): ${text.slice(0, 200)}`);
  }
}

export async function fetchAccountSummaryWithSession(
  session: IolSession,
): Promise<{ summary: AccountSummary; updatedSession?: IolSession }> {
  const { result, updatedSession } = await withMcpSession(
    session,
    async (callTool, listTools) => {
      let tools: McpToolDefinition[] = [];
      try {
        tools = await listTools();
      } catch (err) {
        if (err instanceof McpAuthRequiredError) {
          throw err;
        }
        console.warn("[mcp/account] no se pudo listar tools/list:", err);
      }

      const balanceToolDef = tools.find((t) => t.name === "get_balance");
      const portfolioToolDef = tools.find((t) => t.name === "get_portfolio");

      const balanceArgs = buildBalanceArgs(balanceToolDef);
      const portfolioArgs = buildPortfolioArgs(portfolioToolDef);

      const [balanceOutcome, portfolioOutcome] = await Promise.allSettled([
        callTool("get_balance", balanceArgs).then((raw) =>
          unwrapMcpToolResult("get_balance", raw),
        ),
        callTool("get_portfolio", portfolioArgs).then((raw) =>
          unwrapMcpToolResult("get_portfolio", raw),
        ),
      ]);

      if (
        balanceOutcome.status === "rejected" &&
        balanceOutcome.reason instanceof McpAuthRequiredError
      ) {
        throw balanceOutcome.reason;
      }
      if (
        portfolioOutcome.status === "rejected" &&
        portfolioOutcome.reason instanceof McpAuthRequiredError
      ) {
        throw portfolioOutcome.reason;
      }

      if (
        balanceOutcome.status === "rejected" &&
        portfolioOutcome.status === "rejected"
      ) {
        throw balanceOutcome.reason;
      }

      const warnings: string[] = [];

      let balances = normalizeBalances(null);
      if (balanceOutcome.status === "fulfilled") {
        balances = normalizeBalances(balanceOutcome.value);
      } else {
        console.warn("[mcp/account] error en get_balance:", balanceOutcome.reason);
        warnings.push(
          "No pudimos obtener tus saldos disponibles en este momento.",
        );
      }

      let portfolio = normalizePortfolio(null);
      if (portfolioOutcome.status === "fulfilled") {
        portfolio = normalizePortfolio(portfolioOutcome.value);
      } else {
        console.warn(
          "[mcp/account] error en get_portfolio:",
          portfolioOutcome.reason,
        );
        warnings.push(
          "No pudimos obtener el detalle de tus tenencias en este momento.",
        );
      }

      const summary: AccountSummary = {
        fetchedAt: new Date().toISOString(),
        balances,
        ...(portfolio.portfolioTotal !== undefined
          ? { portfolioTotal: portfolio.portfolioTotal }
          : {}),
        portfolioCurrency: portfolio.portfolioCurrency,
        holdingsCount: portfolio.holdingsCount,
        holdings: portfolio.holdings,
        warnings,
      };

      return summary;
    },
  );

  return { summary: result, updatedSession };
}
