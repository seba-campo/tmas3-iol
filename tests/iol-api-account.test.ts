import test from "node:test";
import assert from "node:assert/strict";
import * as nodeModule from "node:module";
import type { IolSession } from "../src/types/auth";

type ResolveContext = { parentURL?: string };
type NextResolve = (specifier: string, context: ResolveContext) => { url: string };
const registerHooks = (
  nodeModule as unknown as {
    registerHooks?: (hooks: {
      resolve?: (
        specifier: string,
        context: ResolveContext,
        nextResolve: NextResolve,
      ) => { url: string };
    }) => void;
  }
).registerHooks;

registerHooks?.({
  resolve(specifier, context, nextResolve) {
    try {
      return nextResolve(specifier, context);
    } catch (err) {
      if (
        (specifier.startsWith("./") || specifier.startsWith("../")) &&
        !/\.[a-z]+$/i.test(specifier)
      ) {
        return nextResolve(`${specifier}.ts`, context);
      }
      throw err;
    }
  },
});

const {
  fetchAccountSummaryFromApi,
  IolApiCredentialsMissingError,
  resetIolApiTokenCache,
} = (await import("../src/server/iol-api/account")) as typeof import("../src/server/iol-api/account");

function makeSession(accessToken = "oauth-bearer-123"): IolSession {
  return {
    clientId: "test-client",
    createdAt: Date.now(),
    tokens: {
      accessToken,
      tokenType: "Bearer",
      expiresAt: Date.now() + 3600_000,
    },
  };
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

const SAMPLE_BALANCES = {
  data: {
    ars: {
      currency: "ARS",
      totals: { t0: 250000 },
      available: { t0: 200000 },
      committed: { t0: 50000 },
      available_for_withdrawal: 200000,
    },
    usd: {
      currency: "USD",
      totals: { t0: 300 },
      available: { t0: 300 },
      committed: { t0: 0 },
    },
  },
};

const SAMPLE_POSITIONS = {
  data: {
    account: "AR",
    currency: "ARS",
    total_market_value: 150000,
    positions_count: 1,
    positions: [
      {
        instrument: {
          symbol: "S29E7",
          name: "LECAP Vto 29/01/2027",
          asset_class: "Letras",
          currency: "ARS",
        },
        quantity: 100000,
        cost_basis: { total_cost: 140000 },
        market_value: { current_price: 108.5 },
        profit_loss: { unrealized_pl: 10000, unrealized_pl_percent: 7.14 },
        portfolio_weight_percent: 100,
      },
    ],
  },
};

test("fetchAccountSummaryFromApi uses OAuth Bearer directly when REST API accepts it", async () => {
  resetIolApiTokenCache();
  const calls: Array<{ url: string; auth?: string }> = [];

  const mockFetch: typeof fetch = async (input, init) => {
    const url = String(input);
    const headers = new Headers(init?.headers);
    calls.push({ url, auth: headers.get("Authorization") ?? undefined });

    if (url.endsWith("/broker/accounts/AR/balances")) {
      return jsonResponse(SAMPLE_BALANCES);
    }
    if (url.endsWith("/broker/accounts/AR/positions?valuation_currency=ARS")) {
      return jsonResponse(SAMPLE_POSITIONS);
    }
    throw new Error(`Unexpected URL: ${url}`);
  };

  const summary = await fetchAccountSummaryFromApi(makeSession("oauth-ok"), {
    fetchImpl: mockFetch,
    apiBaseUrl: "https://api.iolinversiones.com",
  });

  assert.equal(calls.length, 2);
  assert.ok(calls.every((c) => c.auth === "Bearer oauth-ok"));
  assert.equal(summary.balances.length, 2);
  assert.equal(summary.balances[0].available, 200000);
  assert.equal(summary.holdingsCount, 1);
  assert.equal(summary.holdings[0].ticker, "S29E7");
  assert.deepEqual(summary.warnings, []);
});

test("fetchAccountSummaryFromApi falls back to POST /auth/token when OAuth Bearer gets 401", async () => {
  resetIolApiTokenCache();
  const calls: Array<{ url: string; method: string; auth?: string; body?: unknown }> = [];

  const mockFetch: typeof fetch = async (input, init) => {
    const url = String(input);
    const method = init?.method ?? "GET";
    const headers = new Headers(init?.headers);
    const auth = headers.get("Authorization") ?? undefined;
    const body = typeof init?.body === "string" ? JSON.parse(init.body) : undefined;
    calls.push({ url, method, auth, body });

    if (url.endsWith("/auth/token")) {
      return jsonResponse({
        data: {
          access_token: "api-jwt-456",
          refresh_token: "api-refresh-789",
          expires_in: 900,
          token_type: "bearer",
        },
        error: null,
      });
    }

    if (auth !== "Bearer api-jwt-456") {
      return jsonResponse({ error: { message: "Unauthorized" } }, 401);
    }

    if (url.endsWith("/broker/accounts/AR/balances")) {
      return jsonResponse(SAMPLE_BALANCES);
    }
    if (url.endsWith("/broker/accounts/AR/positions?valuation_currency=ARS")) {
      return jsonResponse(SAMPLE_POSITIONS);
    }
    throw new Error(`Unexpected URL: ${url}`);
  };

  const summary = await fetchAccountSummaryFromApi(makeSession("oauth-rejected"), {
    fetchImpl: mockFetch,
    apiBaseUrl: "https://api.iolinversiones.com",
    credentials: { username: "seba", password: "secret" },
  });

  const authCall = calls.find((c) => c.url.endsWith("/auth/token"));
  assert.ok(authCall);
  assert.equal(authCall.method, "POST");
  assert.deepEqual(authCall.body, {
    grant_type: "password",
    username: "seba",
    password: "secret",
  });
  assert.equal(summary.balances[0].total, 250000);
  assert.equal(summary.holdings[0].marketValue, 150000);
  assert.deepEqual(summary.warnings, []);
});

test("fetchAccountSummaryFromApi throws IolApiCredentialsMissingError on 401 without credentials", async () => {
  resetIolApiTokenCache();
  const prevUser = process.env.IOL_API_USERNAME;
  const prevPass = process.env.IOL_API_PASSWORD;
  delete process.env.IOL_API_USERNAME;
  delete process.env.IOL_API_PASSWORD;

  try {
    const mockFetch: typeof fetch = async () =>
      jsonResponse({ error: { message: "Unauthorized" } }, 401);

    await assert.rejects(
      () =>
        fetchAccountSummaryFromApi(makeSession("oauth-rejected"), {
          fetchImpl: mockFetch,
          apiBaseUrl: "https://api.iolinversiones.com",
        }),
      (err: unknown) => err instanceof IolApiCredentialsMissingError,
    );
  } finally {
    if (prevUser !== undefined) process.env.IOL_API_USERNAME = prevUser;
    if (prevPass !== undefined) process.env.IOL_API_PASSWORD = prevPass;
  }
});

test("fetchAccountSummaryFromApi returns partial data with warning if positions endpoint fails with 500", async () => {
  resetIolApiTokenCache();

  const mockFetch: typeof fetch = async (input) => {
    const url = String(input);
    if (url.endsWith("/broker/accounts/AR/balances")) {
      return jsonResponse(SAMPLE_BALANCES);
    }
    if (url.endsWith("/broker/accounts/AR/positions?valuation_currency=ARS")) {
      return jsonResponse({ error: { message: "Internal error" } }, 500);
    }
    throw new Error(`Unexpected URL: ${url}`);
  };

  const summary = await fetchAccountSummaryFromApi(makeSession("oauth-ok"), {
    fetchImpl: mockFetch,
    apiBaseUrl: "https://api.iolinversiones.com",
  });

  assert.equal(summary.balances.length, 2);
  assert.equal(summary.holdingsCount, 0);
  assert.deepEqual(summary.holdings, []);
  assert.equal(summary.warnings.length, 1);
});
