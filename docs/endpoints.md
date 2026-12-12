# Estructura de Endpoints (Backend)

## Arquitectura en Next.js App Router + Vercel

En Next.js App Router (y al desplegar en Vercel), las rutas HTTP públicas deben vivir bajo `src/app/api/<ruta>/route.ts` para ser expuestas como Serverless Functions.

Para respetar la separación definida en `AGENTS.md`:

- **`src/app/api/<ruta>/route.ts`**: entrypoint fino de Next.js. Exporta los métodos HTTP (`GET`, `POST`, etc.) y delega inmediatamente al handler en `src/server/api/`.
- **`src/server/api/<nombre>.ts`**: implementación del handler del endpoint (validación, llamadas a `mcp/`, `engine/`, `ai/`).

```text
src/
├── app/
│   └── api/
│       ├── auth/
│       │   └── iol/
│       │       ├── login/route.ts    → exporta GET → llama a handleIolLogin()
│       │       ├── callback/route.ts → exporta GET → llama a handleIolCallback()
│       │       ├── status/route.ts   → exporta GET → llama a handleIolStatus()
│       │       └── logout/route.ts   → exporta POST → llama a handleIolLogout()
│       ├── health/
│       │   └── route.ts              → exporta GET → llama a handleHealth()
│       └── instruments/
│           └── route.ts              → exporta GET → llama a handleInstruments()
└── server/
    └── api/
        ├── auth-iol.ts               → handleIolLogin(), handleIolCallback(), handleIolStatus(), handleIolLogout()
        ├── health.ts                 → handleHealth()
        └── instruments.ts            → handleInstruments()
```

---

## Endpoints disponibles (stubs 200)

### 1. `GET /api/health`

- **Route Handler:** `src/app/api/health/route.ts`
- **Implementación:** `src/server/api/health.ts` (`handleHealth`)
- **Propósito:** verificar que el servidor Next.js / Vercel está levantado y respondiendo.
- **Respuesta `200 OK`:**

```json
{
  "ok": true,
  "service": "iol-hackaton-tmas3",
  "timestamp": "2026-12-11T13:15:00.000Z"
}
```

### 2. `GET /api/instruments`

- **Route Handler:** `src/app/api/instruments/route.ts`
- **Implementación:** `src/server/api/instruments.ts` (`handleInstruments`)
- **Propósito:** endpoint base (stub sin lógica) para el futuro listado de instrumentos desde el MCP de IOL.
- **Respuesta `200 OK`:**

```json
{
  "ok": true,
  "instruments": [],
  "message": "Stub endpoint - sin lógica implementada"
}
```

---

## Autorización

La aplicación usa un patrón **BFF (Backend-for-Frontend)** con **OAuth 2.1 + PKCE (`S256`)** contra `https://mcp.invertironline.com` y guardrails por herramienta en `src/server/mcp/policy.ts`.

- **Cookies utilizadas (cifradas con AES-256-GCM usando `SESSION_SECRET`):**
  - `iol_oauth_tx` (`HttpOnly`, `SameSite=Lax`, `Path=/api/auth/iol`, TTL 10 min): guarda `state`, `codeVerifier`, `clientId` y `redirectUri` durante el handshake OAuth.
  - `iol_session` (`HttpOnly`, `SameSite=Lax`, `Path=/`, TTL 7 días; con chunking automático `iol_session.0..7` si supera 3400 bytes): guarda `{ tokens, clientId, createdAt }`.
- **Autorización de herramientas MCP (`src/server/mcp/policy.ts`):**
  - **Lectura / simulación permitida:** `get_yield_curves`, `get_yield_curve`, `get_yield_curve_instruments`, `get_fixed_income_analytics`, `get_caucion_rates`, `get_caucion_rate`, `get_fci_funds`, `get_asset_info`, `get_asset_quote`, `get_ddjj`, `get_price_history`, `simulate_fixed_income_by_amount`, `validate_order`, `validate_caucion`, `validate_fci_subscription`.
  - **Prohibidas (Regla 6) + default-deny:** `get_balance`, `get_portfolio`, `get_activities` y cualquier herramienta no listada devuelven `403`.
  - **Ejecución (Regla 7):** `place_order`, `place_caucion`, `subscribe_fci` y `accept_ddjj` requieren un token firmado emitido tras la simulación/lectura previa y confirmación explícita del usuario.

### 3. `GET /api/auth/iol/login`

- **Route Handler:** `src/app/api/auth/iol/login/route.ts` (`dynamic = "force-dynamic"`)
- **Implementación:** `src/server/api/auth-iol.ts` (`handleIolLogin`)
- **Propósito:** inicia el flujo OAuth 2.1 + PKCE (`S256`) contra IOL (discovery `.well-known` + Dynamic Client Registration si no se definió `IOL_OAUTH_CLIENT_ID`).
- **Respuestas:**
  - `302 Found` → redirige a `https://mcp.invertironline.com/authorize?...` y setea la cookie `iol_oauth_tx`.
  - `302 Found` → redirige a `/?auth=config_error` si falta `SESSION_SECRET`, o a `/?auth=error` si falla el discovery/registro.

### 4. `GET /api/auth/iol/callback`

- **Route Handler:** `src/app/api/auth/iol/callback/route.ts` (`dynamic = "force-dynamic"`)
- **Implementación:** `src/server/api/auth-iol.ts` (`handleIolCallback`)
- **Query params:** `code`, `state` (o `error`, `error_description`).
- **Propósito:** valida `state` y vigencia de `iol_oauth_tx`, intercambia `code` en `/token` usando `code_verifier`, guarda la sesión cifrada en `iol_session` y limpia `iol_oauth_tx`.
- **Respuestas:**
  - `302 Found` → `/` (URL limpia) si la autenticación fue exitosa.
  - `302 Found` → `/?auth=denied` si el usuario canceló (`error=access_denied`).
  - `302 Found` → `/?auth=error` si el `state`, `code` o intercambio de token es inválido.

### 5. `GET /api/auth/iol/status`

- **Route Handler:** `src/app/api/auth/iol/status/route.ts` (`dynamic = "force-dynamic"`)
- **Implementación:** `src/server/api/auth-iol.ts` (`handleIolStatus`)
- **Propósito:** devuelve el estado actual de conexión sin exponer tokens ni datos personales (`Cache-Control: no-store`). Si el `access_token` vence en menos de 60s y hay `refresh_token`, intenta renovarlo silenciosamente y actualiza la cookie.
- **Respuesta `200 OK`:**

```json
{
  "authenticated": true,
  "configured": true,
  "expiresAt": 1797092053000
}
```

### 6. `POST /api/auth/iol/logout`

- **Route Handler:** `src/app/api/auth/iol/logout/route.ts` (`dynamic = "force-dynamic"`)
- **Implementación:** `src/server/api/auth-iol.ts` (`handleIolLogout`)
- **Propósito:** cierra la sesión local eliminando `iol_session` (y sus chunks) e `iol_oauth_tx`.
- **Respuesta `200 OK`:**

```json
{
  "ok": true,
  "authenticated": false
}
```

### 7. `POST /api/simulate`

- **Route Handler:** `src/app/api/simulate/route.ts` (`dynamic = "force-dynamic"`)
- **Implementación:** `src/server/api/simulate.ts` (`handleSimulate`) → `src/server/mcp/orders.ts` (`simulateOrderWithMcp`)
- **Body:** `{ instrument: Instrument, amount: number }`
- **Propósito:** simula y valida la operación en el MCP de IOL (`simulate_fixed_income_by_amount` + `validate_order` / `validate_caucion` / `validate_fci_subscription`) sin enviar órdenes al mercado, y emite un `executionToken` firmado (TTL 5 min) ligado al hash de la simulación.

### 8. `POST /api/execute`

- **Route Handler:** `src/app/api/execute/route.ts` (`dynamic = "force-dynamic"`)
- **Implementación:** `src/server/api/execute.ts` (`handleExecute`) → `src/server/mcp/orders.ts` (`executeOrderWithMcp`)
- **Body:** `{ tool, ticker, amount, currency, executionToken, confirmed: true, executionArgs }`
- **Propósito:** verifica confirmación explícita, firma/expiración del `executionToken`, hash de los parámetros simulados y guardrail en `src/server/mcp/policy.ts` antes de invocar `place_order`, `place_caucion` o `subscribe_fci` en el MCP de IOL.

### 9. `POST /api/ddjj/accept`

- **Route Handler:** `src/app/api/ddjj/accept/route.ts` (`dynamic = "force-dynamic"`)
- **Implementación:** `src/server/api/ddjj-accept.ts` (`handleAcceptDdjj`) → `src/server/mcp/orders.ts` (`acceptDdjjAndResimulateWithMcp`)
- **Body:** `{ instrument, amount, acceptToken, confirmed: true, acceptArgs }`
- **Propósito:** verifica el `acceptToken` firmado y confirmación explícita del usuario, invoca `accept_ddjj` en el MCP de IOL y re-valida la orden con el `ddjj_token` resultante para emitir el nuevo `SimulateOrderResponse` habilitado para ejecutar.

### 10. `GET /api/account/summary`

- **Route Handler:** `src/app/api/account/summary/route.ts` (`dynamic = "force-dynamic"`)
- **Implementación:** `src/server/api/account-summary.ts` (`handleAccountSummary`) → `src/server/iol-api/account.ts` (`fetchAccountSummaryFromApi`)
- **Propósito:** consulta `GET /broker/accounts/AR/balances` y `GET /broker/accounts/AR/positions?valuation_currency=ARS` en la API REST de IOL (`https://api.iolinversiones.com`) en modo solo lectura para el usuario autenticado y devuelve un `AccountSummary` normalizado (`Cache-Control: no-store`, sin persistir ni enviar a un LLM). Prueba primero con el token Bearer OAuth de la sesión y, si la API responde `401`, realiza fallback a `POST /auth/token` usando `IOL_API_USERNAME` e `IOL_API_PASSWORD` si están configuradas.
- **Respuestas:**
  - `200 OK` → `AccountSummary` (`{ fetchedAt, balances, portfolioTotal?, portfolioCurrency, holdingsCount, holdings, warnings }`).
  - `401 Unauthorized` → si no hay sesión OAuth válida en la app o expiró.
  - `502 Bad Gateway` → si fallan ambas consultas contra la API REST de IOL.
  - `503 Service Unavailable` → si la API REST rechazó el token OAuth (`401`) y no están configuradas `IOL_API_USERNAME` / `IOL_API_PASSWORD`.

---

## Convención para nuevos endpoints

1. Crear el handler en `src/server/api/<nombre>.ts`.
2. Crear el Route Handler en `src/app/api/<ruta>/route.ts` importando desde `@/server/api/<nombre>`.
3. Si el endpoint depende de datos en tiempo real o no debe cachearse estáticamente en build, exportar `export const dynamic = "force-dynamic";` en `route.ts`.
4. Documentar método, ruta, request/response y ubicación en este archivo.
