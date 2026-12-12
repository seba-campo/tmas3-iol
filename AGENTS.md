# AGENTS.md — Reglas para IAs en este repo

## Estructura del repo

```
/
├── AGENTS.md          ← este archivo (lo lee cualquier IA)
├── .env.example       ← variables necesarias (sin valores reales)
├── .gitignore         ← incluye .env, node_modules, etc.
├── src/
│   ├── app/           ← front: páginas y componentes (Next.js App Router)
│   ├── server/        ← backend: endpoints (Route Handlers), motor, MCP, IA
│   │   ├── engine/    ← motor de reglas (puro cálculo, sin IA)
│   │   ├── mcp/       ← conexión al MCP de IOL
│   │   └── ai/        ← prompt y llamada a la IA (Gemini u otra)
│   └── types/         ← tipos compartidos (el contrato de datos)
└── tests/             ← tests del motor
```

## Reglas que toda IA debe seguir

1. **Respetar la estructura general.** Cada track tiene su carpeta como referencia, pero todos pueden tocar lo que haga falta. La estructura es una guía, no un muro.

2. **Tipos compartidos van en `src/types/`.** No duplicar interfaces en cada carpeta.

3. **El motor (`engine/`) NO usa IA.** Es código determinístico: recibe `EngineInput`, devuelve `EngineResult`. Los números los calcula el código, no un LLM.

4. **La IA solo explica.** Recibe el `EngineResult` ya calculado y genera texto en lenguaje natural. Nunca inventa rendimientos ni tasas.

5. **No hardcodear datos de mercado.** Los datos vienen del MCP, nunca escritos a mano en el código.

6. **Uso mínimo de datos personales.** El MCP nunca llama a herramientas de datos personales (`get_balance`, `get_portfolio`, `get_activities`). El resumen inicial de saldo y tenencias del usuario autenticado se consulta en modo lectura únicamente a través de la API REST de IOL (`https://api.iolinversiones.com/broker/accounts/AR/balances` y `/positions`), sin pasarse a un LLM ni persistirse.

7. **Ejecutar solo después de simular.** El flujo es: recomendar → simular → si el usuario confirma, ejecutar. Nunca ejecutar sin que el usuario haya visto la simulación y confirmado.

8. **Secretos en `.env`.** Ninguna API key, token o contraseña en el código. Usar variables de entorno.

9. **Commits chicos y frecuentes.** Merge a `main` cada 1-2 horas. Main siempre tiene que andar.

10. **Revisar antes de commitear.** Las IAs tienden a modificar archivos que no les pediste. Revisá el diff.

## Contrato de datos

```typescript
// src/types/engine.ts

type RiskProfile = "conservative" | "moderate" | "aggressive";

interface EngineInput {
  amountArs: number;              // monto en pesos
  horizonDays: number;            // plazo en días
  profile: RiskProfile;           // perfil de riesgo
  instruments: Instrument[];      // datos crudos del MCP
}

interface Instrument {
  ticker: string;                 // ej: "S29E7", "X29E7"
  category: "lecap" | "cer" | "caucion" | "fci";  // lecap = curva ars-fija-soberana, cer = ars-cer-soberana
  daysToMaturity: number;         // campo `days` del MCP
  maturityDate: string;           // "2027-01-29"
  tir: number;                    // DECIMAL: 0.28 = 28% efectiva anual. En CER es TIR REAL (sobre inflación)
  tem: number;                    // decimal, efectiva mensual
  dirtyPrice: number;             // precio por 100 nominales
  finalAmount: number;            // lo que paga al vencimiento por ese precio
  modifiedDuration: number;
  liquidityArs: number;           // campo `cash` del MCP: monto operado en pesos
  trades: number;                 // cantidad de operaciones del día
  currency: "ARS" | "USD";
  minAmount?: number;             // solo caución
}

interface EngineResult {
  recommended: ScoredInstrument;
  alternatives: ScoredInstrument[];
  discarded: DiscardedInstrument[];
  inflationBreakeven?: number;    // inflación mensual a la que conviene CER
  warnings: string[];
}

interface ScoredInstrument {
  instrument: Instrument;
  estimatedReturnArs: number;     // ganancia en pesos al plazo
  estimatedReturnPct: number;     // rendimiento % al plazo
  score: number;                  // puntaje interno
}

interface DiscardedInstrument {
  instrument: Instrument;
  reasons: RejectionReason[];
}

type RejectionReason =
  | "DURATION_EXCEEDS_HORIZON"    // vence después del plazo
  | "BELOW_MIN_AMOUNT"            // monto mínimo no alcanza
  | "WRONG_CURRENCY"              // moneda no compatible
  | "RISK_TOO_HIGH"               // no va con el perfil
  | "LOW_LIQUIDITY"               // poca liquidez
  | "NEGATIVE_REAL_RETURN"        // pierde contra inflación
  | "INVALID_QUOTE";              // el MCP no pudo valuarlo (state "invalid")
```

## Herramientas del MCP de IOL que usamos

### Datos de mercado (siempre permitidas)
- `get_yield_curves` / `get_yield_curve` — curvas de rendimiento
- `get_yield_curve_instruments` — instrumentos de cada curva
- `get_fixed_income_analytics` — análisis de renta fija
- `get_caucion_rates` / `get_caucion_rate` — tasas de caución
- `get_fci_funds` — fondos comunes
- `get_asset_quote` — cotización de un activo
- `simulate_fixed_income_by_amount` — simular compra con costos

### Ejecución (solo después de simular + confirmación del usuario)
- `place_order`, `place_caucion`, `subscribe_fci` — ejecutan operaciones reales
- Flujo obligatorio: simulación → el usuario ve costos → confirma → se ejecuta

### Prohibidas (nunca llamar)
- `get_balance`, `get_portfolio`, `get_activities` — datos personales (saldos y tenencias se leen vía REST API en `src/server/iol-api/`, nunca por MCP)

## Lo que devuelve el MCP de verdad (verificado el 10/12/2026)

- **Tasas en decimal** en las curvas (0.28 = 28%), pero la **caución viene en porcentaje** (27.2). Normalizar todo a decimal en `server/engine`.
- **Cada curva** (`get_yield_curve`) trae sus bonos con `tir`, `tem`, `days`, `modified_duration`, `dirty_price`, `final_amount`, `trades` y `cash`. Curvas: `ars-fija-soberana` (LECAPs/BONCAPs), `ars-cer-soberana` y dos en dólares.
- **En CER, `tna` viene en 0 y la `tir` es real** (sobre inflación). Ej: X29E7 = 1,5% real anual. Para compararlo con una LECAP hay que sumarle la inflación esperada (el slider).
- **Rendimiento a vencimiento:** `finalAmount / dirtyPrice - 1`, sin inventar fórmulas. Ej: S29E7 = 111,68 / 108,04 - 1 = 3,4% en 49 días.
- **Descartar `state: "invalid"`** (hoy: M30A7 y M10Y7). `"shown"` = valuado pero fuera del ajuste de la curva (ej. vence en menos de 30 días).
- **Caución:** solo plazos de 1 a 3 días y la tasa puede venir `null`. Sirve de referencia de liquidez, no para plazos de 30/60/90 días.
- **FCI:** `get_fci_funds` lista nombre y tipo, **sin rendimiento**. Hay que sacarlo de otra herramienta (probar `get_asset_quote` / `get_price_history`) o dejar los FCI fuera del primer corte.
- **Liquidez:** usar `cash` y `trades`. Ej: T15E7 opera ~$22.000 millones por día, TX28 ~$300 millones.
- **Break-even de inflación (ejemplo real):** LECAP S29E7 (TEM 2,08%) vs CER X29E7 (TEM real 0,12%). El CER gana si la inflación mensual esperada supera ~1,96%. Ese es el número que mueve el slider.

## Autorización

### 1. Autenticación (BFF OAuth 2.1 + PKCE `S256`)

- **Por qué BFF server-side:** El endpoint `https://mcp.invertironline.com/mcp` exige un token `Bearer` incluso para herramientas de datos de mercado (`401` sin sesión). Todo el manejo de credenciales OAuth vive exclusivamente en el servidor Next.js (`src/server/auth/` y `src/server/api/auth-iol.ts`); el navegador nunca accede a `access_token` ni `refresh_token` (prohibido guardarlos en `localStorage` o `sessionStorage`).
- **Redirect de pantalla completa:** El servidor de IOL envía `X-Frame-Options: DENY` y `Content-Security-Policy: frame-ancestors 'none'`, por lo que el login + 2FA de IOL no puede embeberse en un `iframe` y se resuelve mediante redirect completo.
- **Discovery y Dynamic Client Registration:** Se consultan `/.well-known/oauth-protected-resource` y `/.well-known/oauth-authorization-server` en `IOL_MCP_URL`. El cliente es público (`token_endpoint_auth_method: "none"`) con PKCE `S256` y obtiene su `client_id` vía Dynamic Client Registration (`POST /register`), con override opcional mediante `IOL_OAUTH_CLIENT_ID`.
- **Sesión en cookies cifradas + refresh:** La sesión se almacena en cookies `HttpOnly` y `SameSite=Lax` (`Secure` cuando la URL base es HTTPS) cifradas con AES-256-GCM usando `SESSION_SECRET` (con chunking automático si supera el límite por cookie) y se renueva automáticamente con `refresh_token`.

### 2. Autorización y guardrails en `src/server/mcp/policy.ts`

- **Lectura y simulación permitida (con sesión válida de IOL):** `get_yield_curves`, `get_yield_curve`, `get_yield_curve_instruments`, `get_fixed_income_analytics`, `get_caucion_rates`, `get_caucion_rate`, `get_fci_funds`, `get_asset_info`, `get_asset_quote`, `get_ddjj`, `get_price_history`, `simulate_fixed_income_by_amount`, `validate_order`, `validate_caucion`, `validate_fci_subscription`.
- **Bloqueo duro de datos personales (Regla 6) + default-deny:** `get_balance`, `get_portfolio`, `get_activities` y cualquier herramienta no listada en la allowlist son rechazadas en `assertToolAuthorized` antes de invocar al MCP.
- **Ejecución con doble candado (Regla 7):** `place_order`, `place_caucion` y `subscribe_fci` requieren un token de confirmación firmado de corta duración emitido por el servidor tras la simulación (`tool`, `ticker`, `amount`, `currency`, `simulationHash`) más la confirmación explícita del usuario.

### 3. Flujo funcional

1. **Conectar:** `GET /api/auth/iol/login` genera `state` + PKCE (`code_verifier` / `code_challenge`), guarda la transacción temporal en `iol_oauth_tx` y redirige a IOL.
2. **Login + 2FA en IOL:** El usuario se autentica y autoriza la aplicación en IOL.
3. **Callback:** `GET /api/auth/iol/callback` valida `state` y la transacción, intercambia el `code` en `/token` y guarda la sesión cifrada en `iol_session`.
4. **Estado y uso del MCP:** `GET /api/auth/iol/status` informa `{ authenticated, configured, expiresAt }` (sin tokens ni datos personales) y renueva el token de forma transparente cuando está próximo a vencer.
5. **Desconectar:** `POST /api/auth/iol/logout` limpia `iol_session` y `iol_oauth_tx`.

### 4. Variables de entorno (`.env.example`)

- `SESSION_SECRET`: clave secreta para cifrar cookies de sesión y tokens de confirmación (mínimo 16 caracteres, recomendado 32+ bytes hex).
- `APP_URL`: URL base pública de la aplicación (ej. `http://localhost:3000`).
- `IOL_MCP_URL`: URL base del servidor MCP de IOL (default `https://mcp.invertironline.com`).
- `IOL_OAUTH_CLIENT_ID`: opcional; si está vacío, se registra dinámicamente con `POST /register`.
- `IOL_API_URL`: URL base de la API REST de IOL (default `https://api.iolinversiones.com`).
- `IOL_API_USERNAME` / `IOL_API_PASSWORD`: opcionales; credenciales de respaldo para `POST /auth/token` cuando la API REST rechaza (`401`) el token OAuth de la sesión.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
