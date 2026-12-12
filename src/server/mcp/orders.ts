import crypto from "node:crypto";
import { signExecutionToken, verifyExecutionToken } from "@/server/auth/session";
import {
  McpAuthRequiredError,
  withMcpSession,
  type McpToolDefinition,
  type ScopedMcpToolCaller,
} from "@/server/mcp/client";
import { McpAuthorizationError } from "@/server/mcp/policy";
import type { ExecutionToolName, IolSession } from "@/types/auth";
import type { EstimatedCosts, Instrument } from "@/types/engine";
import type {
  AcceptDdjjRequest,
  DdjjInfo,
  ExecuteOrderRequest,
  ExecuteOrderResponse,
  SimulateOrderResponse,
  SimulationSummary,
} from "@/types/orders";

const EXECUTION_TOKEN_TTL_MS = 5 * 60 * 1000;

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
  required?: string[];
}

function canonicalize(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(canonicalize);
  }
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const key of Object.keys(value as Record<string, unknown>).sort()) {
      const v = (value as Record<string, unknown>)[key];
      if (v !== undefined) {
        out[key] = canonicalize(v);
      }
    }
    return out;
  }
  return value;
}

export function computeSimulationHash(params: {
  tool: ExecutionToolName;
  ticker: string;
  amount: number;
  currency: "ARS" | "USD";
  executionArgs: Record<string, unknown>;
}): string {
  const canonical = JSON.stringify(canonicalize(params));
  return crypto.createHash("sha256").update(canonical, "utf8").digest("hex");
}

function hashesMatch(aHex: string, bHex: string): boolean {
  const a = Buffer.from(aHex, "utf8");
  const b = Buffer.from(bHex, "utf8");
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export function executionToolForCategory(
  category: Instrument["category"],
): ExecutionToolName {
  if (category === "caucion") return "place_caucion";
  if (category === "fci") return "subscribe_fci";
  return "place_order";
}

function unwrapMcpResult(tool: string, raw: unknown): unknown {
  const res = (raw ?? {}) as ToolCallRawResult;
  const text = (res.content ?? [])
    .filter((c) => c.type === "text" && typeof c.text === "string")
    .map((c) => c.text as string)
    .join("\n")
    .trim();

  if (res.isError) {
    throw new Error(text || `El servidor MCP devolvió un error en ${tool}.`);
  }
  if (res.structuredContent !== undefined) {
    return res.structuredContent;
  }
  if (text.length > 0) {
    try {
      return JSON.parse(text) as unknown;
    } catch {
      return { text };
    }
  }
  return {};
}

function todayArgentinaIso(): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Argentina/Buenos_Aires",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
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
  value: unknown,
  prop?: JsonSchemaProperty,
): unknown {
  if (typeof value !== "string") return value;
  const allowed = extractEnumValues(prop);
  if (!allowed || allowed.length === 0) return value;
  const matched = allowed.find(
    (entry) => entry.toLowerCase() === value.toLowerCase(),
  );
  return matched ?? allowed[0];
}

function buildArgsFromSchema(
  schema: unknown,
  conceptValues: Array<{ keys: string[]; value: unknown }>,
  fallback: Record<string, unknown>,
): Record<string, unknown> {
  const objSchema =
    schema && typeof schema === "object"
      ? (schema as JsonSchemaObject)
      : undefined;
  const properties = objSchema?.properties;

  if (!properties || Object.keys(properties).length === 0) {
    return fallback;
  }

  const out: Record<string, unknown> = {};
  for (const propName of Object.keys(properties)) {
    const normalized = propName.toLowerCase();
    for (const concept of conceptValues) {
      if (concept.value === undefined) continue;
      if (concept.keys.includes(normalized)) {
        out[propName] = coerceToSchemaEnum(
          concept.value,
          properties[propName],
        );
        break;
      }
    }
  }

  return Object.keys(out).length > 0 ? out : fallback;
}

function isKeyRequired(schema: unknown, candidateKeys: string[]): boolean {
  const objSchema =
    schema && typeof schema === "object"
      ? (schema as JsonSchemaObject)
      : undefined;
  const required = objSchema?.required ?? [];
  return required.some((key) => candidateKeys.includes(key.toLowerCase()));
}

function hasAnyProperty(schema: unknown, candidateKeys: string[]): boolean {
  const objSchema =
    schema && typeof schema === "object"
      ? (schema as JsonSchemaObject)
      : undefined;
  const properties = objSchema?.properties;
  if (!properties) return false;
  return Object.keys(properties).some((key) =>
    candidateKeys.includes(key.toLowerCase()),
  );
}

function normalizeKey(key: string): string {
  return key.toLowerCase().replace(/[_-]/g, "");
}

function walkObjects(
  root: unknown,
  visitor: (key: string, value: unknown) => void,
  seen = new Set<unknown>(),
): void {
  if (!root || typeof root !== "object" || seen.has(root)) return;
  seen.add(root);

  if (Array.isArray(root)) {
    for (const item of root) {
      walkObjects(item, visitor, seen);
    }
    return;
  }

  for (const [key, value] of Object.entries(root as Record<string, unknown>)) {
    visitor(key, value);
    if (value && typeof value === "object") {
      walkObjects(value, visitor, seen);
    }
  }
}

function parseNumericValue(value: unknown): number | undefined {
  if (typeof value === "number" && Number.isFinite(value)) {
    return value;
  }
  if (typeof value === "string" && value.trim() !== "") {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) return parsed;
  }
  return undefined;
}

function unwrapMoneyValue(value: unknown): number | undefined {
  const direct = parseNumericValue(value);
  if (direct !== undefined) return direct;
  if (value && typeof value === "object" && !Array.isArray(value)) {
    const record = value as Record<string, unknown>;
    return (
      parseNumericValue(record.value) ??
      parseNumericValue(record.amount) ??
      parseNumericValue(record.total)
    );
  }
  return undefined;
}

function findFirstNumber(roots: unknown[], keys: string[]): number | undefined {
  const wanted = new Set(keys.map(normalizeKey));
  let found: number | undefined;
  for (const root of roots) {
    walkObjects(root, (key, value) => {
      if (found !== undefined) return;
      if (!wanted.has(normalizeKey(key))) return;
      const numeric = unwrapMoneyValue(value);
      if (numeric !== undefined) {
        found = numeric;
      }
    });
    if (found !== undefined) return found;
  }
  return undefined;
}

function findFirstString(roots: unknown[], keys: string[]): string | undefined {
  const wanted = new Set(keys.map(normalizeKey));
  let found: string | undefined;
  for (const root of roots) {
    walkObjects(root, (key, value) => {
      if (found !== undefined) return;
      if (!wanted.has(normalizeKey(key))) return;
      if (typeof value === "string" && value.trim().length > 0) {
        found = value.trim();
      } else if (typeof value === "number" && Number.isFinite(value)) {
        found = String(value);
      }
    });
    if (found !== undefined) return found;
  }
  return undefined;
}

function findFirstBoolean(
  roots: unknown[],
  keys: string[],
): boolean | undefined {
  const wanted = new Set(keys.map(normalizeKey));
  let found: boolean | undefined;
  for (const root of roots) {
    walkObjects(root, (key, value) => {
      if (found !== undefined) return;
      if (!wanted.has(normalizeKey(key))) return;
      if (typeof value === "boolean") {
        found = value;
      }
    });
    if (found !== undefined) return found;
  }
  return undefined;
}

function findFirstUrl(roots: unknown[]): string | undefined {
  const urlRegex = /https:\/\/[^\s"'<>)]+/i;
  let found: string | undefined;
  for (const root of roots) {
    walkObjects(root, (_key, value) => {
      if (found !== undefined) return;
      if (typeof value === "string") {
        const match = value.match(urlRegex);
        if (match) found = match[0];
      }
    });
    if (found !== undefined) return found;
  }
  return undefined;
}

function extractWarnings(roots: unknown[]): string[] {
  const out = new Set<string>();
  const warningKeys = new Set([
    "warnings",
    "warning",
    "alerts",
    "alert",
    "messages",
    "errors",
  ]);
  for (const root of roots) {
    walkObjects(root, (key, value) => {
      if (!warningKeys.has(normalizeKey(key))) return;
      if (typeof value === "string" && value.trim()) {
        out.add(value.trim());
      } else if (Array.isArray(value)) {
        for (const item of value) {
          if (typeof item === "string" && item.trim()) {
            out.add(item.trim());
          } else if (item && typeof item === "object") {
            const rec = item as Record<string, unknown>;
            const msg = rec.message ?? rec.text ?? rec.detail;
            if (typeof msg === "string" && msg.trim()) {
              out.add(msg.trim());
            }
          }
        }
      }
    });
  }
  return [...out];
}

interface FeeItemLike {
  fee_type?: unknown;
  feeType?: unknown;
  amount?: unknown;
  vat_amount?: unknown;
  vatAmount?: unknown;
}

function findFeeArray(roots: unknown[]): FeeItemLike[] | undefined {
  for (const root of roots) {
    if (Array.isArray(root)) {
      if (
        root.some(
          (item) =>
            item &&
            typeof item === "object" &&
            ("fee_type" in item || "feeType" in item || "vat_amount" in item),
        )
      ) {
        return root as FeeItemLike[];
      }
    } else if (root && typeof root === "object") {
      const rec = root as Record<string, unknown>;
      for (const candidateKey of ["data", "fees", "result", "commissions"]) {
        const val = rec[candidateKey];
        if (
          Array.isArray(val) &&
          val.some(
            (item) =>
              item &&
              typeof item === "object" &&
              ("fee_type" in item || "feeType" in item || "vat_amount" in item),
          )
        ) {
          return val as FeeItemLike[];
        }
      }
    }
  }
  return undefined;
}

export function extractEstimatedCosts(
  roots: unknown[],
  amount: number,
  category?: Instrument["category"],
): EstimatedCosts | undefined {
  const validRoots = roots.filter(Boolean);
  if (validRoots.length === 0) return undefined;

  const settlement = findFirstString(validRoots, [
    "settlement",
    "settlement_term",
    "plazo",
  ]);

  const feeArray = findFeeArray(validRoots);
  if (feeArray && feeArray.length > 0) {
    let commission = 0;
    let marketFee = 0;
    let vat = 0;
    for (const item of feeArray) {
      const feeType = String(item.fee_type ?? item.feeType ?? "");
      const itemAmount = unwrapMoneyValue(item.amount) ?? 0;
      const itemVat = unwrapMoneyValue(item.vat_amount ?? item.vatAmount) ?? 0;
      if (/commis|comisi|arancel/i.test(feeType)) {
        commission += itemAmount;
      } else {
        marketFee += itemAmount;
      }
      vat += itemVat;
    }
    const totalExpenses = commission + marketFee + vat;
    return {
      commission,
      marketFee,
      vat,
      totalExpenses,
      totalDebit: amount + totalExpenses,
      expenseRatePct:
        amount > 0
          ? Number(((totalExpenses / amount) * 100).toFixed(3))
          : undefined,
      settlement,
    };
  }

  const commission = findFirstNumber(validRoots, [
    "commission",
    "commissions",
    "broker_fee",
    "arancel",
    "fee",
    "fees",
    "estimated_commission",
  ]);
  const marketFee = findFirstNumber(validRoots, [
    "market_fee",
    "market_rights",
    "derechos_de_mercado",
    "regulatory_fee",
  ]);
  const vat = findFirstNumber(validRoots, [
    "vat",
    "iva",
    "taxes",
    "tax",
    "impuestos",
    "vat_amount",
  ]);
  const explicitTotalExpenses = findFirstNumber(validRoots, [
    "total_expenses",
    "total_fees",
    "total_commission",
    "gastos_totales",
    "gastos",
  ]);
  const explicitTotalDebit = findFirstNumber(validRoots, [
    "total_cost",
    "total_amount",
    "estimated_total",
    "total",
  ]);

  if (
    commission !== undefined ||
    marketFee !== undefined ||
    vat !== undefined ||
    explicitTotalExpenses !== undefined
  ) {
    const c = commission ?? 0;
    const m = marketFee ?? 0;
    const v = vat ?? 0;
    const totalExpenses = explicitTotalExpenses ?? c + m + v;
    const totalDebit =
      explicitTotalDebit !== undefined && explicitTotalDebit >= amount
        ? explicitTotalDebit
        : amount + totalExpenses;
    return {
      commission: c,
      marketFee: m,
      vat: v,
      totalExpenses,
      totalDebit,
      expenseRatePct:
        amount > 0
          ? Number(((totalExpenses / amount) * 100).toFixed(3))
          : undefined,
      settlement,
    };
  }

  if (category === "fci") {
    return {
      commission: 0,
      marketFee: 0,
      vat: 0,
      totalExpenses: 0,
      totalDebit: amount,
      expenseRatePct: 0,
      settlement,
    };
  }

  return undefined;
}

function extractSummary(
  rawValidation: unknown,
  rawSimulation: unknown,
  extraWarnings: string[],
  amount: number,
  category: Instrument["category"],
): SimulationSummary {
  const roots = [rawValidation, rawSimulation].filter(Boolean);
  const costs = extractEstimatedCosts(roots, amount, category);

  const quantity = findFirstNumber(roots, [
    "quantity",
    "nominals",
    "nominales",
    "estimated_nominals",
    "shares",
  ]);
  const estimatedPrice = findFirstNumber(roots, [
    "estimated_price",
    "limit_price",
    "price",
    "unit_price",
    "dirty_price",
  ]);
  const subtotal = findFirstNumber(roots, [
    "subtotal",
    "net_amount",
    "invested_amount",
    "notional",
    "amount",
  ]);
  const commissions = costs?.commission;
  const taxes =
    costs !== undefined ? costs.marketFee + costs.vat : undefined;
  const totalCost =
    costs?.totalDebit ??
    findFirstNumber(roots, [
      "total_cost",
      "total_amount",
      "total",
      "estimated_total",
    ]);
  const settlement =
    costs?.settlement ??
    findFirstString(roots, ["settlement", "settlement_term", "plazo"]);
  const confirmationUrl = findFirstUrl(roots);
  const validationValid = findFirstBoolean(roots, ["valid", "is_valid", "ok"]);
  const validationMessage = findFirstString(roots, [
    "message",
    "detail",
    "reason",
    "error",
  ]);
  const ddjjVal = findFirstBoolean(roots, [
    "ddjj_required",
    "requires_ddjj",
    "ddjj",
  ]);
  const ddjjText = findFirstString(roots, [
    "ddjj_text",
    "ddjj_message",
    "required_ddjj",
  ]);
  const ddjjRequired = ddjjVal ?? Boolean(ddjjText);

  const warnings = [...new Set([...extraWarnings, ...extractWarnings(roots)])];

  return {
    quantity,
    estimatedPrice,
    subtotal,
    commissions,
    taxes,
    totalCost,
    settlement,
    confirmationUrl,
    ddjjRequired: ddjjRequired || undefined,
    validationValid,
    validationMessage,
    warnings,
  };
}

const VALIDATION_ID_KEYS = [
  "validation_id",
  "validationid",
  "validation_token",
  "validationtoken",
  "id_validacion",
  "validation_uuid",
];

function extractValidationId(rawValidation: unknown): string | undefined {
  if (!rawValidation) return undefined;

  const explicit = findFirstString(
    [rawValidation],
    [
      "validation_id",
      "validationId",
      "validation_token",
      "validationToken",
      "id_validacion",
      "validation_uuid",
    ],
  );
  if (explicit) return explicit;

  const generic = findFirstString([rawValidation], ["id", "token", "uuid"]);
  if (generic) return generic;

  const explicitRegex = /validation_id["'\s:=`]+([A-Za-z0-9._-]{6,})/i;
  const uuidRegex =
    /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;

  let matched: string | undefined;
  walkObjects(rawValidation, (_key, value) => {
    if (matched !== undefined || typeof value !== "string") return;
    const m1 = value.match(explicitRegex);
    if (m1?.[1]) {
      matched = m1[1];
      return;
    }
    const m2 = value.match(uuidRegex);
    if (m2?.[0]) {
      matched = m2[0];
    }
  });
  return matched;
}

const DDJJ_TOKEN_KEYS = [
  "ddjj_accept_token",
  "ddjjaccepttoken",
  "ddjj_token",
  "ddjjtoken",
  "ddjj",
  "token",
  "affidavit_token",
  "ddjj_acceptance_token",
  "acceptance_token",
  "accept_token",
  "accepted_token",
];

function extractDdjjToken(rawAccept: unknown): string | undefined {
  if (!rawAccept) return undefined;
  const explicit = findFirstString([rawAccept], [
    "ddjj_token",
    "ddjjToken",
    "acceptance_token",
    "accept_token",
    "accepted_token",
    "validation_token",
    "token",
    "ddjj",
    "id",
  ]);
  if (explicit) return explicit;

  let matched: string | undefined;
  walkObjects(rawAccept, (key, value) => {
    if (matched !== undefined || typeof value !== "string") return;
    const norm = key.toLowerCase();
    if ((norm.includes("token") || norm.includes("ddjj")) && value.trim()) {
      matched = value.trim();
    }
  });
  return matched;
}

function matchOperationEnum(
  schema: unknown,
  category: Instrument["category"],
): string {
  const objSchema =
    schema && typeof schema === "object"
      ? (schema as JsonSchemaObject)
      : undefined;
  const props = objSchema?.properties ?? {};
  const opProp =
    props.operation ?? props.operation_type ?? props.action ?? props.type;
  const allowed = extractEnumValues(opProp);
  const preferredKeywords =
    category === "fci"
      ? ["subscri", "fci"]
      : category === "caucion"
        ? ["caucion", "repo"]
        : ["order", "buy", "compra"];

  if (allowed && allowed.length > 0) {
    for (const kw of preferredKeywords) {
      const match = allowed.find((v) => v.toLowerCase().includes(kw));
      if (match) return match;
    }
    return allowed[0];
  }

  return category === "fci"
    ? "fci_subscription"
    : category === "caucion"
      ? "caucion"
      : "order";
}

const REQUEST_TOKEN_KEYS = [
  "request_token",
  "requesttoken",
  "ddjj_request_token",
];

function extractRequestToken(roots: unknown[]): string | undefined {
  const validRoots = roots.filter(Boolean);
  if (validRoots.length === 0) return undefined;

  const explicit = findFirstString(validRoots, [
    "request_token",
    "requestToken",
    "ddjj_request_token",
    "token",
  ]);
  if (explicit) return explicit;

  const tokenRegex = /(?:request_token|token)["'\s:=`?&]+([A-Za-z0-9._-]{6,})/i;
  let matched: string | undefined;
  for (const root of validRoots) {
    walkObjects(root, (_key, value) => {
      if (matched !== undefined || typeof value !== "string") return;
      const m = value.match(tokenRegex);
      if (m?.[1]) matched = m[1];
    });
    if (matched) return matched;
  }
  return undefined;
}

function matchSideEnum(
  schema: unknown,
  category: Instrument["category"],
): string {
  const objSchema =
    schema && typeof schema === "object"
      ? (schema as JsonSchemaObject)
      : undefined;
  const sideProp = objSchema?.properties?.side;
  const allowed = extractEnumValues(sideProp);
  const preferredKeywords =
    category === "fci" ? ["buy", "subscri", "compra"] : ["buy", "compra"];

  if (allowed && allowed.length > 0) {
    for (const kw of preferredKeywords) {
      const match = allowed.find((v) => v.toLowerCase().includes(kw));
      if (match) return match;
    }
    return allowed[0];
  }
  return "buy";
}

function buildDdjjArgs(
  schema: unknown,
  instrument: Instrument,
  amount: number,
  rawDdjj?: unknown,
  rawValidation?: unknown,
  isAccept = false,
): Record<string, unknown> {
  const roots = [rawDdjj, rawValidation].filter(Boolean);
  const requestToken = extractRequestToken(roots);
  const ddjjId = findFirstString(roots, [
    "ddjj_id",
    "ddjjId",
    "id",
    "affidavit_id",
  ]);
  const ddjjType = findFirstString(roots, [
    "ddjj_type",
    "ddjjType",
    "affidavit_type",
  ]);
  const ddjjVersion = findFirstString(roots, ["version", "ddjj_version"]);
  const operationValue = matchOperationEnum(schema, instrument.category);
  const sideValue = matchSideEnum(schema, instrument.category);

  const fallback: Record<string, unknown> = isAccept
    ? requestToken
      ? { request_token: requestToken }
      : {}
    : {
        asset: instrument.ticker,
        market: "BCBA",
        side: sideValue,
      };

  return buildArgsFromSchema(
    schema,
    [
      { keys: REQUEST_TOKEN_KEYS, value: requestToken },
      {
        keys: ["symbol", "asset", "ticker", "fund"],
        value: isAccept ? undefined : instrument.ticker,
      },
      {
        keys: ["market", "market_id", "mercado"],
        value: isAccept ? undefined : "BCBA",
      },
      {
        keys: ["side"],
        value: isAccept ? undefined : sideValue,
      },
      {
        keys: ["currency", "moneda"],
        value: isAccept ? undefined : instrument.currency,
      },
      {
        keys: ["amount", "monto"],
        value: isAccept ? undefined : amount,
      },
      {
        keys: ["operation", "operation_type", "action"],
        value: isAccept ? undefined : operationValue,
      },
      { keys: ["ddjj_id", "ddjjid", "id", "affidavit_id"], value: ddjjId },
      {
        keys: ["ddjj_type", "ddjjtype", "type", "affidavit_type"],
        value: isAccept ? undefined : (ddjjType ?? operationValue),
      },
      { keys: ["version", "ddjj_version"], value: ddjjVersion },
      {
        keys: ["accepted", "accept", "confirm", "confirmed"],
        value: isAccept ? true : undefined,
      },
    ],
    fallback,
  );
}

function buildCaucionArgsFromSchema(
  schema: unknown,
  instrument: Instrument,
  amount: number,
  validationId?: string,
  ddjjToken?: string,
): Record<string, unknown> {
  const ratePct = Number.isFinite(instrument.tir)
    ? Number((instrument.tir * 100).toFixed(2))
    : undefined;
  return buildArgsFromSchema(
    schema,
    [
      { keys: ["currency", "moneda"], value: instrument.currency },
      { keys: ["amount", "monto"], value: amount },
      {
        keys: ["days", "term_days", "plazo", "term"],
        value: instrument.daysToMaturity,
      },
      { keys: ["rate", "tna"], value: ratePct },
      { keys: ["price_type", "order_type", "type"], value: "market" },
      { keys: VALIDATION_ID_KEYS, value: validationId },
      { keys: DDJJ_TOKEN_KEYS, value: ddjjToken },
    ],
    {
      currency: instrument.currency,
      amount,
      days: instrument.daysToMaturity,
      ...(validationId ? { validation_id: validationId } : {}),
      ...(ddjjToken ? { ddjj_token: ddjjToken } : {}),
    },
  );
}

function buildFciArgsFromSchema(
  schema: unknown,
  instrument: Instrument,
  amount: number,
  validationId?: string,
  ddjjToken?: string,
): Record<string, unknown> {
  return buildArgsFromSchema(
    schema,
    [
      {
        keys: ["symbol", "asset", "ticker", "fund"],
        value: instrument.ticker,
      },
      { keys: ["amount", "monto"], value: amount },
      { keys: ["currency", "moneda"], value: instrument.currency },
      { keys: VALIDATION_ID_KEYS, value: validationId },
      { keys: DDJJ_TOKEN_KEYS, value: ddjjToken },
    ],
    {
      asset: instrument.ticker,
      amount,
      ...(validationId ? { validation_id: validationId } : {}),
      ...(ddjjToken ? { ddjj_token: ddjjToken } : {}),
    },
  );
}

function buildBondOrderArgs(
  schema: unknown,
  params: {
    ticker: string;
    amount: number;
    currency: "ARS" | "USD";
    quantity?: number;
    limitPrice?: number;
    dueDate: string;
    validationId?: string;
    ddjjToken?: string;
  },
): Record<string, unknown> {
  const quantityKeys = ["quantity", "nominals", "nominales"];
  const amountKeys = ["notional", "amount", "total_amount", "monto"];
  const hasQuantity = hasAnyProperty(schema, quantityKeys);
  const hasAmount = hasAnyProperty(schema, amountKeys);
  const amountRequired = isKeyRequired(schema, amountKeys);

  // En IOL no se puede enviar quantity y notional al mismo tiempo.
  const useQuantity =
    params.quantity !== undefined &&
    params.quantity > 0 &&
    hasQuantity &&
    (!amountRequired || !hasAmount);

  const orderTypeProp =
    schema && typeof schema === "object"
      ? ((schema as JsonSchemaObject).properties?.order_type ??
          (schema as JsonSchemaObject).properties?.type ??
          (schema as JsonSchemaObject).properties?.price_type)
      : undefined;
  const orderTypeAllowed = extractEnumValues(orderTypeProp);
  const supportsMarket =
    !orderTypeAllowed ||
    orderTypeAllowed.some((v) => v.toLowerCase() === "market");
  const chosenOrderType = supportsMarket ? "market" : "limit";
  const priceRequired =
    chosenOrderType === "limit" || isKeyRequired(schema, ["limit_price", "price"]);

  return buildArgsFromSchema(
    schema,
    [
      { keys: ["symbol", "ticker", "asset"], value: params.ticker },
      { keys: ["market", "market_id", "mercado"], value: "BCBA" },
      { keys: ["side", "operation", "action"], value: "buy" },
      {
        keys: ["order_type", "type", "price_type"],
        value: chosenOrderType,
      },
      {
        keys: quantityKeys,
        value: useQuantity ? params.quantity : undefined,
      },
      {
        keys: amountKeys,
        value: useQuantity ? undefined : params.amount,
      },
      {
        keys: ["limit_price", "price"],
        value: priceRequired ? params.limitPrice : undefined,
      },
      { keys: ["settlement", "settlement_term", "term"], value: "T1" },
      {
        keys: ["due_date", "expiration_date", "valid_until"],
        value: params.dueDate,
      },
      { keys: ["currency", "moneda"], value: params.currency },
      { keys: VALIDATION_ID_KEYS, value: params.validationId },
      { keys: DDJJ_TOKEN_KEYS, value: params.ddjjToken },
    ],
    {
      symbol: params.ticker,
      market_id: "BCBA",
      side: "buy",
      order_type: "market",
      notional: params.amount,
      settlement_term: "T1",
      due_date: params.dueDate,
      ...(params.validationId ? { validation_id: params.validationId } : {}),
      ...(params.ddjjToken ? { ddjj_token: params.ddjjToken } : {}),
    },
  );
}

async function simulateOrderInSession(
  callTool: ScopedMcpToolCaller,
  listTools: () => Promise<McpToolDefinition[]>,
  instrument: Instrument,
  amount: number,
  options?: { ddjjToken?: string; preloadedTools?: McpToolDefinition[] },
): Promise<SimulateOrderResponse> {
  const executionTool = executionToolForCategory(instrument.category);
  const dueDate = todayArgentinaIso();
  const ddjjToken = options?.ddjjToken;

  const tools = options?.preloadedTools ?? (await listTools());
  const toolMap = new Map<string, McpToolDefinition>(
    tools.map((t) => [t.name, t]),
  );
  const executionToolAvailable = toolMap.has(executionTool);

  if (process.env.NODE_ENV !== "production") {
    const valToolName =
      instrument.category === "caucion"
        ? "validate_caucion"
        : instrument.category === "fci"
          ? "validate_fci_subscription"
          : "validate_order";
    console.info(
      "[mcp/orders] order schemas:",
      JSON.stringify({
        validate: toolMap.get(valToolName)?.inputSchema,
        execute: toolMap.get(executionTool)?.inputSchema,
      }),
    );
  }

  let rawSimulation: unknown;
  let rawValidation: unknown;
  let executionArgs: Record<string, unknown>;
  const extraWarnings: string[] = [];

      if (instrument.category === "caucion") {
        const validateDef = toolMap.get("validate_caucion");
        const executeDef = toolMap.get("place_caucion");

        if (validateDef) {
          const valArgs = buildCaucionArgsFromSchema(
            validateDef.inputSchema,
            instrument,
            amount,
            undefined,
            ddjjToken,
          );
          rawValidation = unwrapMcpResult(
            "validate_caucion",
            await callTool("validate_caucion", valArgs),
          );
        } else {
          extraWarnings.push(
            "El servidor MCP no expuso validate_caucion; revisá las condiciones antes de confirmar.",
          );
        }

        const validationId = extractValidationId(rawValidation);
        executionArgs = buildCaucionArgsFromSchema(
          executeDef?.inputSchema ?? validateDef?.inputSchema,
          instrument,
          amount,
          validationId,
          ddjjToken,
        );
      } else if (instrument.category === "fci") {
        const validateDef = toolMap.get("validate_fci_subscription");
        const executeDef = toolMap.get("subscribe_fci");

        if (validateDef) {
          const valArgs = buildFciArgsFromSchema(
            validateDef.inputSchema,
            instrument,
            amount,
            undefined,
            ddjjToken,
          );
          rawValidation = unwrapMcpResult(
            "validate_fci_subscription",
            await callTool("validate_fci_subscription", valArgs),
          );
        } else {
          extraWarnings.push(
            "El servidor MCP no expuso validate_fci_subscription; revisá las condiciones antes de confirmar.",
          );
        }

        const validationId = extractValidationId(rawValidation);
        executionArgs = buildFciArgsFromSchema(
          executeDef?.inputSchema ?? validateDef?.inputSchema,
          instrument,
          amount,
          validationId,
          ddjjToken,
        );
      } else {
        const simDef = toolMap.get("simulate_fixed_income_by_amount");
        if (simDef) {
          const simArgs = buildArgsFromSchema(
            simDef.inputSchema,
            [
              {
                keys: ["ticker", "symbol", "asset"],
                value: instrument.ticker,
              },
              { keys: ["amount", "monto", "investment_amount"], value: amount },
              { keys: ["currency", "moneda"], value: instrument.currency },
              {
                keys: ["settlement", "settlement_term", "plazo"],
                value: "T1",
              },
            ],
            {
              ticker: instrument.ticker,
              amount,
              currency: instrument.currency,
            },
          );
          try {
            rawSimulation = unwrapMcpResult(
              "simulate_fixed_income_by_amount",
              await callTool("simulate_fixed_income_by_amount", simArgs),
            );
          } catch (err) {
            extraWarnings.push(
              err instanceof Error
                ? `Simulación de renta fija: ${err.message}`
                : "No se pudo obtener el cálculo de nominales de renta fija.",
            );
          }
        }

        let estimatedQuantity = findFirstNumber(
          [rawSimulation],
          ["quantity", "nominals", "nominales", "estimated_nominals"],
        );
        if (estimatedQuantity !== undefined) {
          estimatedQuantity = Math.floor(estimatedQuantity);
        } else if (
          Number.isFinite(instrument.dirtyPrice) &&
          instrument.dirtyPrice > 0
        ) {
          estimatedQuantity = Math.max(
            1,
            Math.floor((amount / instrument.dirtyPrice) * 100),
          );
        }

        let limitPrice =
          findFirstNumber(
            [rawSimulation],
            ["price", "dirty_price", "estimated_price", "unit_price"],
          ) ??
          (Number.isFinite(instrument.dirtyPrice) && instrument.dirtyPrice > 0
            ? instrument.dirtyPrice
            : undefined);

        if (limitPrice === undefined && toolMap.has("get_asset_quote")) {
          try {
            const quoteArgs = buildArgsFromSchema(
              toolMap.get("get_asset_quote")?.inputSchema,
              [
                {
                  keys: ["symbol", "ticker", "asset"],
                  value: instrument.ticker,
                },
                { keys: ["market", "market_id"], value: "BCBA" },
              ],
              { symbol: instrument.ticker, market: "BCBA" },
            );
            const quote = unwrapMcpResult(
              "get_asset_quote",
              await callTool("get_asset_quote", quoteArgs),
            );
            limitPrice = findFirstNumber(
              [quote],
              ["last_price", "price", "ultimo_precio", "ask"],
            );
          } catch {
            // Opcional: solo como fallback si faltaba el precio
          }
        }

        const validateDef = toolMap.get("validate_order");
        const executeDef = toolMap.get("place_order");

        if (validateDef) {
          const valArgs = buildBondOrderArgs(validateDef.inputSchema, {
            ticker: instrument.ticker,
            amount,
            currency: instrument.currency,
            quantity: estimatedQuantity,
            limitPrice,
            dueDate,
            ddjjToken,
          });
          rawValidation = unwrapMcpResult(
            "validate_order",
            await callTool("validate_order", valArgs),
          );
        } else {
          extraWarnings.push(
            "El servidor MCP no expuso validate_order; revisá los datos antes de confirmar.",
          );
        }

        const validationId = extractValidationId(rawValidation);
        executionArgs = buildBondOrderArgs(
          executeDef?.inputSchema ?? validateDef?.inputSchema,
          {
            ticker: instrument.ticker,
            amount,
            currency: instrument.currency,
            quantity: estimatedQuantity,
            limitPrice,
            dueDate,
            validationId,
            ddjjToken,
          },
        );
      }

      if (process.env.NODE_ENV !== "production" && rawValidation !== undefined) {
        console.info(
          "[mcp/orders] rawValidation:",
          JSON.stringify(rawValidation)?.slice(0, 1000),
        );
      }

      const executeSchema = toolMap.get(executionTool)?.inputSchema;
      if (
        executionToolAvailable &&
        isKeyRequired(executeSchema, VALIDATION_ID_KEYS) &&
        !extractValidationId(rawValidation)
      ) {
        extraWarnings.push(
          "La validación de IOL no devolvió un validation_id (puede estar rechazada por horario de mercado, saldo o DDJJ pendiente). Revisá el detalle de validación antes de ejecutar.",
        );
      }

      if (!executionToolAvailable) {
        extraWarnings.push(
          `La herramienta '${executionTool}' no está habilitada en tu conexión actual con IOL (verificá el modo de acceso al vincular la cuenta).`,
        );
      }

      const summary = extractSummary(
        rawValidation,
        rawSimulation,
        extraWarnings,
        amount,
        instrument.category,
      );

      const issuedAt = Date.now();
      const expiresAt = issuedAt + EXECUTION_TOKEN_TTL_MS;

      let ddjj: DdjjInfo | undefined;
      if (summary.ddjjRequired) {
        const getDdjjDef = toolMap.get("get_ddjj");
        const acceptDdjjDef = toolMap.get("accept_ddjj");
        let rawDdjj: unknown;

        if (getDdjjDef) {
          try {
            const getDdjjArgs = buildDdjjArgs(
              getDdjjDef.inputSchema,
              instrument,
              amount,
            );
            rawDdjj = unwrapMcpResult(
              "get_ddjj",
              await callTool("get_ddjj", getDdjjArgs),
            );
            if (process.env.NODE_ENV !== "production") {
              console.info(
                "[mcp/orders] rawDdjj:",
                JSON.stringify(rawDdjj)?.slice(0, 1000),
              );
            }
          } catch (err) {
            if (process.env.NODE_ENV !== "production") {
              console.warn("[mcp/orders] get_ddjj error:", err);
            }
            summary.warnings.push(
              err instanceof Error
                ? `No se pudo obtener la DDJJ de IOL: ${err.message}`
                : "No se pudo obtener la DDJJ de IOL.",
            );
          }
        }

        if (process.env.NODE_ENV !== "production") {
          console.info(
            "[mcp/orders] ddjj schemas:",
            JSON.stringify({
              get_ddjj: getDdjjDef?.inputSchema,
              accept_ddjj: acceptDdjjDef?.inputSchema,
            }),
          );
        }

        const acceptArgs = buildDdjjArgs(
          acceptDdjjDef?.inputSchema,
          instrument,
          amount,
          rawDdjj,
          rawValidation,
          true,
        );
        if (
          isKeyRequired(acceptDdjjDef?.inputSchema, REQUEST_TOKEN_KEYS) &&
          !("request_token" in acceptArgs) &&
          !("requestToken" in acceptArgs)
        ) {
          summary.warnings.push(
            "get_ddjj no devolvió request_token para aceptar la DDJJ. Revisá el detalle de la DDJJ.",
          );
        }
        const acceptToken = signExecutionToken({
          tool: "accept_ddjj",
          ticker: instrument.ticker,
          amount,
          currency: instrument.currency,
          simulationHash: computeSimulationHash({
            tool: "accept_ddjj",
            ticker: instrument.ticker,
            amount,
            currency: instrument.currency,
            executionArgs: acceptArgs,
          }),
          issuedAt,
          expiresAt,
        });

        ddjj = {
          required: true,
          message: summary.validationMessage,
          linkUrl: findFirstUrl([rawDdjj, rawValidation]),
          text: findFirstString([rawDdjj], [
            "text",
            "content",
            "description",
            "message",
            "title",
          ]),
          acceptToken,
          acceptArgs,
          acceptToolAvailable: Boolean(acceptDdjjDef),
          rawDdjj,
        };
      }

      const needsValidationId = isKeyRequired(executeSchema, VALIDATION_ID_KEYS);
      const hasValidationId = Boolean(extractValidationId(rawValidation));
      const canExecute =
        executionToolAvailable &&
        summary.validationValid !== false &&
        (!needsValidationId || hasValidationId);

      const simulationHash = computeSimulationHash({
        tool: executionTool,
        ticker: instrument.ticker,
        amount,
        currency: instrument.currency,
        executionArgs,
      });

      const executionToken = signExecutionToken({
        tool: executionTool,
        ticker: instrument.ticker,
        amount,
        currency: instrument.currency,
        simulationHash,
        issuedAt,
        expiresAt,
      });

      const response: SimulateOrderResponse = {
        ok: true,
        tool: executionTool,
        ticker: instrument.ticker,
        category: instrument.category,
        amount,
        currency: instrument.currency,
        executionToken,
        expiresAt,
        executionArgs,
        executionToolAvailable,
        canExecute,
        availableTools: tools.map((t) => t.name),
        summary,
        ddjj,
        rawSimulation,
        rawValidation,
      };

      return response;
}

export async function simulateOrderWithMcp(
  session: IolSession,
  instrument: Instrument,
  amount: number,
  options?: { ddjjToken?: string },
): Promise<{ response: SimulateOrderResponse; updatedSession?: IolSession }> {
  const { result, updatedSession } = await withMcpSession(
    session,
    async (callTool, listTools) =>
      simulateOrderInSession(callTool, listTools, instrument, amount, options),
  );

  return { response: result, updatedSession };
}

export async function acceptDdjjAndResimulateWithMcp(
  session: IolSession,
  req: AcceptDdjjRequest,
): Promise<{ response: SimulateOrderResponse; updatedSession?: IolSession }> {
  const payload = verifyExecutionToken(req.acceptToken);
  if (
    !payload ||
    payload.tool !== "accept_ddjj" ||
    payload.ticker !== req.instrument.ticker ||
    payload.amount !== req.amount ||
    payload.currency !== req.instrument.currency
  ) {
    throw new McpAuthorizationError(
      "INVALID_EXECUTION_CONFIRMATION",
      "El token de confirmación de DDJJ es inválido, expiró o no coincide.",
    );
  }

  const expectedHash = computeSimulationHash({
    tool: "accept_ddjj",
    ticker: req.instrument.ticker,
    amount: req.amount,
    currency: req.instrument.currency,
    executionArgs: req.acceptArgs,
  });

  if (!hashesMatch(payload.simulationHash, expectedHash)) {
    throw new McpAuthorizationError(
      "INVALID_EXECUTION_CONFIRMATION",
      "Los parámetros de la DDJJ no coinciden con los generados por el servidor.",
    );
  }

  const { result, updatedSession } = await withMcpSession(
    session,
    async (callTool, listTools) => {
      const tools = await listTools();
      if (!tools.some((t) => t.name === "accept_ddjj")) {
        throw new Error(
          "Tu sesión actual de IOL no tiene habilitada la herramienta 'accept_ddjj'.",
        );
      }

      const raw = await callTool("accept_ddjj", req.acceptArgs, {
        executionToken: req.acceptToken,
        ticker: req.instrument.ticker,
        amount: req.amount,
        currency: req.instrument.currency,
      });
      const rawAccept = unwrapMcpResult("accept_ddjj", raw);
      const ddjjToken = extractDdjjToken(rawAccept);
      if (process.env.NODE_ENV !== "production") {
        console.info(
          "[mcp/orders] rawAcceptDdjj:",
          JSON.stringify(rawAccept)?.slice(0, 1000),
        );
        console.info("[mcp/orders] extracted ddjjToken present:", {
          present: Boolean(ddjjToken),
          length: ddjjToken?.length ?? 0,
        });
      }

      return simulateOrderInSession(
        callTool,
        listTools,
        req.instrument,
        req.amount,
        { ddjjToken, preloadedTools: tools },
      );
    },
  );

  return {
    response: result,
    updatedSession,
  };
}

export async function executeOrderWithMcp(
  session: IolSession,
  req: ExecuteOrderRequest,
): Promise<{ response: ExecuteOrderResponse; updatedSession?: IolSession }> {
  const payload = verifyExecutionToken(req.executionToken);
  if (
    !payload ||
    payload.tool !== req.tool ||
    payload.ticker !== req.ticker ||
    payload.amount !== req.amount ||
    payload.currency !== req.currency
  ) {
    throw new McpAuthorizationError(
      "INVALID_EXECUTION_CONFIRMATION",
      "El token de confirmación es inválido, expiró o no coincide con la simulación.",
    );
  }

  const expectedHash = computeSimulationHash({
    tool: req.tool,
    ticker: req.ticker,
    amount: req.amount,
    currency: req.currency,
    executionArgs: req.executionArgs,
  });

  if (!hashesMatch(payload.simulationHash, expectedHash)) {
    throw new McpAuthorizationError(
      "INVALID_EXECUTION_CONFIRMATION",
      "Los parámetros de la orden no coinciden con la simulación original.",
    );
  }

  const { result, updatedSession } = await withMcpSession(
    session,
    async (callTool, listTools) => {
      const tools = await listTools();
      if (!tools.some((t) => t.name === req.tool)) {
        throw new Error(
          `Tu conexión actual con IOL no tiene habilitada la herramienta '${req.tool}'. Si vinculaste la cuenta en modo "Solo lectura", reconectá con permisos operativos.`,
        );
      }

      const raw = await callTool(req.tool, req.executionArgs, {
        executionToken: req.executionToken,
        ticker: req.ticker,
        amount: req.amount,
        currency: req.currency,
      });
      const rawResult = unwrapMcpResult(req.tool, raw);

      const response: ExecuteOrderResponse = {
        ok: true,
        tool: req.tool,
        ticker: req.ticker,
        orderId: findFirstString(
          [rawResult],
          ["order_id", "id", "operation_id", "transaction_id", "number"],
        ),
        status: findFirstString([rawResult], ["status", "state", "estado"]),
        message: findFirstString(
          [rawResult],
          ["message", "detail", "description", "text"],
        ),
        confirmationUrl: findFirstUrl([rawResult]),
        rawResult,
      };

      return response;
    },
  );

  return { response: result, updatedSession };
}

const MAX_COST_ESTIMATES = 8;

async function validateInstrumentCost(
  callTool: ScopedMcpToolCaller,
  toolMap: Map<string, McpToolDefinition>,
  instrument: Instrument,
  amount: number,
  dueDate: string,
): Promise<EstimatedCosts | undefined> {
  if (instrument.category === "caucion") {
    const def = toolMap.get("validate_caucion");
    if (!def) return undefined;
    const args = buildCaucionArgsFromSchema(def.inputSchema, instrument, amount);
    const raw = unwrapMcpResult(
      "validate_caucion",
      await callTool("validate_caucion", args),
    );
    return extractEstimatedCosts([raw], amount, instrument.category);
  }

  if (instrument.category === "fci") {
    const def = toolMap.get("validate_fci_subscription");
    if (!def) return undefined;
    const args = buildFciArgsFromSchema(def.inputSchema, instrument, amount);
    const raw = unwrapMcpResult(
      "validate_fci_subscription",
      await callTool("validate_fci_subscription", args),
    );
    return extractEstimatedCosts([raw], amount, instrument.category);
  }

  const def = toolMap.get("validate_order");
  if (!def) return undefined;
  const estimatedQuantity =
    Number.isFinite(instrument.dirtyPrice) && instrument.dirtyPrice > 0
      ? Math.max(1, Math.floor((amount / instrument.dirtyPrice) * 100))
      : undefined;
  const limitPrice =
    Number.isFinite(instrument.dirtyPrice) && instrument.dirtyPrice > 0
      ? instrument.dirtyPrice
      : undefined;

  const args = buildBondOrderArgs(def.inputSchema, {
    ticker: instrument.ticker,
    amount,
    currency: instrument.currency,
    quantity: estimatedQuantity,
    limitPrice,
    dueDate,
  });
  const raw = unwrapMcpResult(
    "validate_order",
    await callTool("validate_order", args),
  );
  return extractEstimatedCosts([raw], amount, instrument.category);
}

/**
 * Estima comisiones, derechos de mercado e IVA reales desde las herramientas de validación
 * del MCP de IOL (solo lectura, sin ejecutar órdenes) para los candidatos evaluados.
 */
export async function estimateCostsForInstruments(
  session: IolSession,
  instruments: Instrument[],
  amount: number,
): Promise<{
  costsByTicker: Map<string, EstimatedCosts>;
  updatedSession?: IolSession;
}> {
  const unique: Instrument[] = [];
  const seen = new Set<string>();
  for (const inst of instruments) {
    if (seen.has(inst.ticker)) continue;
    seen.add(inst.ticker);
    unique.push(inst);
    if (unique.length >= MAX_COST_ESTIMATES) break;
  }

  if (unique.length === 0) {
    return { costsByTicker: new Map() };
  }

  const dueDate = todayArgentinaIso();

  const { result: costsByTicker, updatedSession } = await withMcpSession(
    session,
    async (callTool, listTools) => {
      const tools = await listTools();
      const toolMap = new Map<string, McpToolDefinition>(
        tools.map((t) => [t.name, t]),
      );

      const settled = await Promise.allSettled(
        unique.map(async (instrument) => ({
          ticker: instrument.ticker,
          costs: await validateInstrumentCost(
            callTool,
            toolMap,
            instrument,
            amount,
            dueDate,
          ),
        })),
      );

      const map = new Map<string, EstimatedCosts>();
      for (let i = 0; i < settled.length; i += 1) {
        const outcome = settled[i];
        if (outcome.status === "fulfilled") {
          if (outcome.value.costs) {
            map.set(outcome.value.ticker, outcome.value.costs);
          }
          continue;
        }
        if (outcome.reason instanceof McpAuthRequiredError) {
          throw outcome.reason;
        }
        console.warn(
          "[mcp/orders] no se pudo estimar gastos para",
          unique[i]?.ticker,
          outcome.reason,
        );
      }
      return map;
    },
  );

  return { costsByTicker, updatedSession };
}
