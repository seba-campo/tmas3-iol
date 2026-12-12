// src/types/auth.ts

export interface AuthStatus {
  authenticated: boolean;
  configured: boolean;
  expiresAt?: number;
  error?: string;
}

export interface IolTokenSet {
  accessToken: string;
  refreshToken?: string;
  tokenType: string;
  expiresAt: number;
  scope?: string;
}

export interface IolSession {
  tokens: IolTokenSet;
  clientId: string;
  createdAt: number;
}

export interface OAuthTransaction {
  state: string;
  codeVerifier: string;
  clientId: string;
  redirectUri: string;
  createdAt: number;
}

export type ExecutionToolName =
  | "place_order"
  | "place_caucion"
  | "subscribe_fci"
  | "accept_ddjj";

export type McpToolPolicy = "read" | "execute" | "forbidden";

export interface ExecutionConfirmationPayload {
  tool: ExecutionToolName;
  ticker: string;
  amount: number;
  currency: "ARS" | "USD";
  simulationHash: string;
  issuedAt: number;
  expiresAt: number;
}
