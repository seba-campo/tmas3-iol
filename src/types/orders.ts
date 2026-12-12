import type { ExecutionToolName } from "./auth";
import type { Instrument } from "./engine";

export interface SimulateOrderRequest {
  instrument: Instrument;
  amount: number;
}

export interface DdjjInfo {
  required: boolean;
  message?: string;
  linkUrl?: string;
  text?: string;
  acceptToken?: string;
  acceptArgs?: Record<string, unknown>;
  acceptToolAvailable: boolean;
  rawDdjj?: unknown;
}

export interface SimulationSummary {
  quantity?: number;
  estimatedPrice?: number;
  subtotal?: number;
  commissions?: number;
  taxes?: number;
  totalCost?: number;
  settlement?: string;
  confirmationUrl?: string;
  ddjjRequired?: boolean;
  validationValid?: boolean;
  validationMessage?: string;
  warnings: string[];
}

export interface SimulateOrderResponse {
  ok: true;
  tool: ExecutionToolName;
  ticker: string;
  category: Instrument["category"];
  amount: number;
  currency: "ARS" | "USD";
  executionToken: string;
  expiresAt: number;
  executionArgs: Record<string, unknown>;
  executionToolAvailable: boolean;
  canExecute: boolean;
  availableTools: string[];
  summary: SimulationSummary;
  ddjj?: DdjjInfo;
  rawSimulation?: unknown;
  rawValidation?: unknown;
}

export interface AcceptDdjjRequest {
  instrument: Instrument;
  amount: number;
  acceptToken: string;
  confirmed: true;
  acceptArgs: Record<string, unknown>;
}

export interface ExecuteOrderRequest {
  tool: ExecutionToolName;
  ticker: string;
  amount: number;
  currency: "ARS" | "USD";
  executionToken: string;
  confirmed: true;
  executionArgs: Record<string, unknown>;
}

export interface ExecuteOrderResponse {
  ok: true;
  tool: ExecutionToolName;
  ticker: string;
  orderId?: string;
  status?: string;
  message?: string;
  confirmationUrl?: string;
  rawResult: unknown;
}
