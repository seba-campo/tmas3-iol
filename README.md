# Simulador de Renta Fija

> Tu plata parada, invertida según tu perfil.

Proyecto creado para la **HackaIOL** (Computer Society ITBA + IOL Inversiones, diciembre 2026).

## El problema

El inversor minorista argentino que tiene plata parada (en pesos o dólares) no sabe en qué instrumento de renta fija ponerla. Hay LECAPs, BONCAPs, bonos CER, cauciones, fondos comunes... ¿cuál conviene? Depende del monto, el plazo, la moneda y el perfil de riesgo. Hoy, responder eso requiere abrir varias páginas, comparar rendimientos a mano y tener conocimiento financiero que la mayoría de la gente con unos pesos ahorrados no tiene ni tiene por qué tener.

## Nuestra solución

Una app que en 3 pasos (monto, plazo, perfil) te recomienda el mejor instrumento de renta fija disponible HOY, con datos en tiempo real del MCP de IOL Inversiones.

No es un chatbot. No es un "preguntale a la IA". Es un **motor determinístico** que evalúa todos los instrumentos disponibles y los ordena con un scoring transparente — y después una IA (Claude Haiku) te explica el resultado en lenguaje simple.

## ¿Por qué así?

- **Motor determinístico primero, IA después:** la recomendación no depende de un LLM que puede alucinar una tasa o un rendimiento. El motor (`src/server/engine/`) calcula con los datos que trae el MCP; la IA (`src/server/ai/`) solo recibe el resultado ya calculado y lo explica en lenguaje simple, sin inventar números. Lo separamos a propósito: queremos que el usuario confíe en el resultado, no que le crea a una IA.
- **Semáforo (verde/amarillo/rojo):** no solo decimos cuál es el mejor instrumento — mostramos las alternativas viables y explicamos por qué se descartó cada una de las demás (vence después del plazo, no alcanza el monto mínimo, moneda incompatible, riesgo que no va con el perfil, poca liquidez, pierde contra la inflación, o el MCP no pudo valuarlo).
- **Scoring adaptado al perfil:** un conservador y un agresivo no reciben la misma recomendación. Los pesos del scoring cambian: el conservador prioriza liquidez (50% rendimiento, 25% liquidez, 25% horizonte), el agresivo prioriza rendimiento (70%, 15%, 15%).
- **Break-even de inflación:** si recomendamos una LECAP, mostramos a partir de qué inflación mensual esperada te convendría un bono CER en su lugar — el número exacto que mueve la decisión entre renta fija ajustada o no por inflación.
- **Ejecución real, pero con doble candado:** no es solo información — podés simular y ejecutar la operación directamente vía el MCP de IOL. Pero nunca se ejecuta nada sin que el usuario haya visto la simulación con los costos reales y haya confirmado explícitamente.

## Cómo funciona

```
Usuario ingresa → Monto, Plazo, Moneda, Perfil de riesgo
                          ↓
Motor consulta MCP → Curvas de rendimiento, tasas de caución, FCIs
                          ↓
Scoring (0-100) → Rendimiento × peso + Liquidez × peso + Horizonte × peso
                          ↓
Semáforo → 🟢 Recomendado | 🟡 Alternativas | 🔴 Descartados (con motivo)
                          ↓
Claude Haiku → Explicación en lenguaje simple (máx 4 oraciones)
                          ↓
Simulación → Datos reales de comisiones y retorno neto vía MCP
                          ↓
Ejecución → Suscripción real al instrumento (con confirmación)
```

## Datos en tiempo real (MCP de IOL)

- **Curvas de rendimiento:** `ars-fija-soberana` (LECAPs/BONCAPs), `ars-cer-soberana` (bonos CER), `usd-ley-argentina`, `usd-ley-nueva-york`
- **Cauciones:** tasas colocadoras en ARS y USD (1 a 3 días)
- **Fondos comunes (FCI):** categorías plazo fijo pesos, renta fija pesos, renta fija dólares
- **Simulación:** cálculo de comisiones, impuestos y retorno neto
- **Ejecución:** validación, manejo de DDJJ y suscripción

Nada de esto se hardcodea: todo viene vivo del MCP en cada consulta.

## Stack técnico

- **Frontend:** Next.js (App Router) + TypeScript + Tailwind CSS
- **Motor:** TypeScript puro, determinístico, sin dependencias de IA (`src/server/engine/`)
- **IA:** Claude Haiku — solo para explicar resultados ya calculados, nunca para recomendar (`src/server/ai/`)
- **Datos:** MCP de IOL Inversiones, vía BFF server-side con OAuth 2.1 + PKCE (`src/server/mcp/`, `src/server/auth/`)
- **Deploy:** Vercel

## Privacidad y seguridad

- No guardamos datos del usuario.
- `get_balance` y `get_portfolio` se usan únicamente en modo lectura para el resumen inicial de saldo y tenencias — nunca se pasan a un LLM ni se persisten.
- `get_activities` (historial de movimientos personales) está prohibida por diseño: ni se llama.
- La ejecución real (`place_order`, `place_caucion`, `subscribe_fci`) requiere simulación previa + un token de confirmación firmado de corta duración + confirmación explícita del usuario.
- Tokens y credenciales de IOL viven solo en cookies `HttpOnly` cifradas del lado del servidor; el navegador nunca los ve.
- Secrets solo en variables de entorno, nunca en el repo.

## Equipo

Proyecto desarrollado para la HackaIOL 2026 (Computer Society ITBA + IOL Inversiones).

## Demo

🔗 [tmas3-iol.vercel.app](https://tmas3-iol.vercel.app/)

---

## Correr localmente

```bash
git clone https://github.com/seba-campo/tmas3-iol.git
cd tmas3-iol
npm install
```

Configurar `.env` (copiar `.env.example`) con al menos `ANTHROPIC_API_KEY`, `SESSION_SECRET` y `APP_URL`.

```bash
npm run dev
```

Para usar las funciones de datos en tiempo real y ejecución es necesario autenticarse contra IOL (OAuth 2.1 + PKCE) desde la propia app — conectate desde la pantalla de login.
