import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const {
  normalizeBalances,
  normalizePortfolio,
} = require("../src/server/iol-api/account-normalizer.ts") as typeof import("../src/server/iol-api/account-normalizer");

test("normalizeBalances handles IOL REST /broker/accounts/AR/balances shape (with and without data wrapper)", () => {
  const payload = {
    data: {
      ars: {
        currency: "ARS",
        totals: { t0: 150000, t1: 150000, t2: 150000, t3: 150000 },
        available: { t0: 120000, t1: 120000, t2: 120000, t3: 120000 },
        committed: { t0: 30000, t1: 30000, t2: 30000, t3: 30000 },
        available_for_withdrawal: 100000,
      },
      usd: {
        currency: "USD",
        totals: { t0: 500, t1: 500 },
        available: { t0: 450, t1: 450 },
        committed: { t0: 50, t1: 50 },
        available_for_withdrawal: 450,
      },
    },
  };

  const wrapped = normalizeBalances(payload);
  assert.deepEqual(wrapped, [
    {
      currency: "ARS",
      total: 150000,
      available: 120000,
      committed: 30000,
      availableForWithdrawal: 100000,
    },
    {
      currency: "USD",
      total: 500,
      available: 450,
      committed: 50,
      availableForWithdrawal: 450,
    },
  ]);

  const direct = normalizeBalances(payload.data);
  assert.deepEqual(direct, wrapped);
});

test("normalizeBalances handles classic IOL cuentas array with saldos", () => {
  const payload = {
    cuentas: [
      {
        moneda: "dolar_Estadounidense",
        disponible: 200,
        comprometido: 0,
        total: 200,
      },
      {
        moneda: "peso_Argentino",
        saldos: [
          { plazo: "t1", disponibleOperar: 90000, comprometido: 0, liquidacion: 90000 },
          { plazo: "t0", disponibleOperar: 50000, comprometido: 10000, liquidacion: 60000 },
        ],
      },
    ],
  };

  const result = normalizeBalances(payload);
  assert.deepEqual(result, [
    {
      currency: "ARS",
      total: 60000,
      available: 50000,
      committed: 10000,
    },
    {
      currency: "USD",
      total: 200,
      available: 200,
      committed: 0,
    },
  ]);
});

test("normalizePortfolio respects bond marketValue precedence over quantity * current_price", () => {
  const payload = {
    data: {
      account: "AR",
      currency: "ARS",
      total_market_value: 250000,
      positions_count: 3,
      positions: [
        {
          instrument: {
            symbol: "S29E7",
            name: "LECAP Vto 29/01/2027",
            asset_class: "Letras",
            currency: "ARS",
          },
          quantity: 100000,
          cost_basis: { total_cost: 95000 },
          market_value: { current_price: 108.5 },
          profit_loss: { unrealized_pl: 13500, unrealized_pl_percent: 14.21 },
          portfolio_weight_percent: 43.4,
        },
        {
          instrument: {
            symbol: "AL30",
            name: "Bono Rep. Arg. 2030",
            type: "Bonos",
            currency: "ARS",
          },
          quantity: 100,
          market_value: { current_price: 750 },
          portfolio_weight_percent: 40,
        },
        {
          instrument: {
            symbol: "GGAL",
            name: "Grupo Financiero Galicia",
            asset_class: "Acciones",
            currency: "ARS",
          },
          quantity: 10,
          valuation: 41500,
          market_value: { current_price: 4150 },
          profit_loss: { unrealized_pl: 1500, unrealized_pl_percent: 3.75 },
        },
      ],
    },
  };

  const result = normalizePortfolio(payload);
  assert.equal(result.portfolioCurrency, "ARS");
  assert.equal(result.portfolioTotal, 250000);
  assert.equal(result.holdingsCount, 3);
  assert.equal(result.holdings.length, 3);

  // Sorted descending by marketValue: S29E7 (108500) > AL30 (100000) > GGAL (41500)
  assert.equal(result.holdings[0].ticker, "S29E7");
  assert.equal(result.holdings[0].marketValue, 108500);
  assert.equal(result.holdings[0].weightPct, 43.4);
  assert.equal(result.holdings[0].unrealizedPlPct, 14.21);

  assert.equal(result.holdings[1].ticker, "AL30");
  assert.equal(result.holdings[1].marketValue, 100000);
  assert.equal(result.holdings[1].weightPct, 40);

  assert.equal(result.holdings[2].ticker, "GGAL");
  assert.equal(result.holdings[2].marketValue, 41500);
  assert.ok(Math.abs((result.holdings[2].weightPct ?? 0) - 16.6) < 0.01);
});

test("normalizePortfolio handles classic IOL activos shape and sorts descending", () => {
  const payload = {
    activos: [
      {
        titulo: {
          simbolo: "YPFD",
          descripcion: "YPF S.A.",
          tipo: "Acciones",
          moneda: "peso_Argentino",
        },
        cantidad: 5,
        valorizado: 120000,
        gananciaDinero: -3000,
        gananciaPorcentaje: -2.44,
      },
      {
        titulo: {
          simbolo: "TX26",
          descripcion: "Bono CER 2026",
          tipo: "TitulosPublicos",
          moneda: "peso_Argentino",
        },
        cantidad: 200,
        valorizado: 380000,
        gananciaDinero: 25000,
        gananciaPorcentaje: 7.04,
      },
    ],
  };

  const result = normalizePortfolio(payload);
  assert.equal(result.portfolioCurrency, "ARS");
  assert.equal(result.portfolioTotal, 500000);
  assert.equal(result.holdingsCount, 2);
  assert.equal(result.holdings[0].ticker, "TX26");
  assert.equal(result.holdings[0].marketValue, 380000);
  assert.equal(result.holdings[0].weightPct, 76);
  assert.equal(result.holdings[1].ticker, "YPFD");
  assert.equal(result.holdings[1].marketValue, 120000);
  assert.equal(result.holdings[1].weightPct, 24);
});

test("normalizers handle empty or malformed payloads safely", () => {
  assert.deepEqual(normalizeBalances(null), []);
  assert.deepEqual(normalizeBalances(undefined), []);
  assert.deepEqual(normalizeBalances("invalid"), []);
  assert.deepEqual(normalizeBalances({}), []);

  assert.deepEqual(normalizePortfolio(null), {
    portfolioCurrency: "ARS",
    holdingsCount: 0,
    holdings: [],
  });
  assert.deepEqual(normalizePortfolio("invalid"), {
    portfolioCurrency: "ARS",
    holdingsCount: 0,
    holdings: [],
  });
  assert.deepEqual(normalizePortfolio({ data: { positions: [] } }), {
    portfolioCurrency: "ARS",
    holdingsCount: 0,
    holdings: [],
  });
});
