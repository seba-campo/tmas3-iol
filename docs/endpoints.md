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
│       ├── health/
│       │   └── route.ts        → exporta GET → llama a handleHealth()
│       └── instruments/
│           └── route.ts        → exporta GET → llama a handleInstruments()
└── server/
    └── api/
        ├── health.ts           → handleHealth()
        └── instruments.ts      → handleInstruments()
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

## Convención para nuevos endpoints

1. Crear el handler en `src/server/api/<nombre>.ts`.
2. Crear el Route Handler en `src/app/api/<ruta>/route.ts` importando desde `@/server/api/<nombre>`.
3. Si el endpoint depende de datos en tiempo real o no debe cachearse estáticamente en build, exportar `export const dynamic = "force-dynamic";` en `route.ts`.
4. Documentar método, ruta, request/response y ubicación en este archivo.
