# Reglas de negocio del motor

Especificación del motor de recomendación (`src/server/engine/`). El motor es **determinístico**: recibe un `EngineInput`, devuelve un `EngineResult`. No usa IA. Los tipos viven en `src/types/engine.ts`.

Convenciones:

- Todas las tasas internas son **decimales** (`0.28` = 28%). La caución viene del MCP en porcentaje (`27.2`) y se normaliza a decimal antes de entrar al motor.
- No hay slider de inflación en el MVP: `EngineInput` no tiene `assumptions`. El único dato de inflación es `inflationBreakeven`, en **porcentaje** mensual (`1.96` = 1,96%), solo informativo.
- Ningún dato de mercado se escribe a mano en el código: todo sale de `EngineInput.instruments`.

---

## 1. Instrumentos y fuentes de datos

| Categoría | Moneda | Fuente MCP | Datos clave |
|---|---|---|---|
| LECAPs/BONCAPs | ARS | `get_yield_curve("ars-fija-soberana")` | tir, tem, dirty_price, final_amount, days, trades, cash |
| Bonos CER | ARS | `get_yield_curve("ars-cer-soberana")` | tir (real), tem (real), dirty_price, final_amount, days, trades, cash |
| Bonos USD ley arg | USD | `get_yield_curve("usd-ley-argentina")` | tir, dirty_price, days, coupon_rate, trades, cash, instalments, cashflow |
| Bonos USD ley NY | USD | `get_yield_curve("usd-ley-nueva-york")` | tir, dirty_price, days, coupon_rate, trades, cash, instalments, cashflow |
| Caución ARS | ARS | `get_caucion_rates("ARS")` | rate (en %), days (1-3), min_amount |
| Caución USD | USD | `get_caucion_rates("USD")` | rate (en %), days (1-3), min_amount |
| FCI pesos | ARS | `get_fci_funds("plazo_fijo_pesos")` + `get_fci_funds("renta_fija_pesos")` | rendimiento calculado con `get_price_history` (cuotaparte hoy / cuotaparte hace 30d - 1) |
| FCI dólares | USD | `get_fci_funds("renta_fija_dolares")` | rendimiento calculado con `get_price_history` |

---

## 2. Filtros de descarte (`RejectionReason`)

Descartar un instrumento si:

| Condición | Motivo |
|---|---|
| `state === "invalid"`, o `state === "shown"` sin TIR | `INVALID_QUOTE` |
| Moneda no coincide con la seleccionada | `WRONG_CURRENCY` |
| Monto < `minAmount` (caución: 100.000 ARS / 100 USD) | `BELOW_MIN_AMOUNT` |
| Perfil **conservador** y días al vencimiento > `horizonDays` | `DURATION_EXCEEDS_HORIZON` |
| Perfil **moderado** y días al vencimiento > `horizonDays * 1.5` | `DURATION_EXCEEDS_HORIZON` |
| Perfil **agresivo**: no se descarta por duración (acepta venta anticipada) | — |
| Tasa `null` (la caución a veces viene `null`) | `INVALID_QUOTE` |
| `trades < 5` | `LOW_LIQUIDITY` |
| CER con rendimiento real negativo y perfil conservador | `NEGATIVE_REAL_RETURN` |

Un instrumento puede acumular más de un motivo (`reasons` es un array).

---

## 3. Cálculo de rendimiento estimado al plazo

### 3.1 Instrumentos que vencen DENTRO del horizonte (LECAPs, CER cortos, caución)

```
returnPct = finalAmount / dirtyPrice - 1
returnArs = amount * returnPct
```

Si sobran días (`horizonDays - daysToMaturity > 0`):

```
díasSobrantes        = horizonDays - daysToMaturity
returnConReinversión = returnPct + (1 + returnPct) * tasaCaucion1d * díasSobrantes / 365
```

Se muestran **ambos escenarios**: con y sin reinversión en caución.

### 3.2 Instrumentos que vencen DESPUÉS del horizonte (perfil moderado/agresivo)

Se estima el precio de salida asumiendo TIR constante:

```
P_H       = finalAmount / (1 + tir) ^ ((daysToMaturity - horizonDays) / 365)
returnPct = P_H / dirtyPrice - 1
```

Advertencia: *"Rendimiento estimado - requiere venta anticipada"*.

### 3.3 FCI

```
cuotaparte hoy y hace 30 días  →  get_price_history
tem30d    = cuotaparteHoy / cuotaparte30d - 1
returnPct = (1 + tem30d) ^ (horizonDays / 30) - 1
```

Advertencia: *"Rendimiento pasado, no garantizado"*.

### 3.4 Caución

```
returnPct = rate / 100 * days / 365
```

Si `horizonDays > 3`: advertencia *"Caución disponible solo 1-3 días, requiere renovación"*.

---

## 4. Break-even de inflación (solo ARS)

```
breakEvenMensual = (1 + tem_lecap) / (1 + tem_real_cer) - 1
```

- Es un dato **informativo**: no se compara con ninguna expectativa del usuario.
- Se muestra como warning: *"Si la inflación mensual supera X%, el bono CER rinde más que la LECAP comparable"*.

Disclaimer: *"El CER tiene rezago de 1-2 meses respecto al IPC publicado"*.

Ejemplo real (verificado con el MCP): LECAP S29E7 (TEM 2,08%) vs CER X29E7 (TEM real 0,12%) → `1,0208 / 1,0012 - 1 ≈ 1,96%`.

---

## 5. Semáforo y scoring

Score de 0 a 100:

| Componente | Regla | Puntos |
|---|---|---|
| Base | `returnPct` normalizado vs el mejor del grupo | 0-50 |
| Liquidez | ratio `ticket / cash` ≤ 5% | +25 |
| | 5% - 15% | +15 |
| | > 15% | +5 |
| Ajuste al horizonte | vence exacto o justo antes | +25 |
| | sobran muchos días | +15 |
| | vence después | +10 |

Semáforo:

- 🟢 **Verde (recomendado):** el de mayor score.
- 🟡 **Amarillo (alternativas):** score > 50% del máximo, con warnings si aplican.
- 🔴 **Rojo (descartado):** los que no pasaron los filtros, cada uno con su `RejectionReason`.

---

## 6. Warnings (amarillo)

| Warning | Cuándo |
|---|---|
| "Baja liquidez: pocas operaciones diarias" | `trades < 20` |
| "Requiere venta anticipada - riesgo de precio" | vence después del horizonte |
| "Rendimiento pasado, no garantizado" | FCI |
| "Caución requiere renovación diaria" | `horizonDays > 3` y es caución |
| "Rendimiento real: no incluye la inflación (CER)" | bono CER (su TIR es real) |
| "Requiere reinversión de días sobrantes" | vence antes del horizonte con gap > 5 días |

---

## 7. Flujo post-motor

1. El motor devuelve `EngineResult` con `recommended`, `alternatives`, `discarded`.
2. La IA explica el resultado en lenguaje natural (solo explica, no calcula).
3. El usuario elige un instrumento.
4. Llamar `simulate_fixed_income_by_amount` para simular.
5. Llamar `validate_order` para ver costos reales (comisiones, impuestos, liquidación).
6. Mostrar el ticket con todo.
7. El usuario confirma → `place_order` / `place_caucion` / `subscribe_fci` según corresponda.

Nunca se ejecuta sin simulación previa y confirmación explícita.

---

## 8. Supuestos y puntos abiertos

Cosas que la spec no cierra o que el contrato actual de `src/types/engine.ts` no puede expresar todavía. Las decisiones tomadas en el esqueleto están marcadas con **(asumido)**.

### Huecos del contrato de tipos

1. **Bonos USD.** `Instrument.category` solo admite `"lecap" | "cer" | "caucion" | "fci"`, y no hay campos para `coupon_rate`, `instalments` ni `cashflow`. Para incluir bonos USD hay que extender el contrato.
2. **Moneda seleccionada.** `EngineInput` solo tiene `amountArs`; no hay un campo de moneda. **(asumido)** el motor trabaja en ARS y descarta todo lo que no sea `currency === "ARS"` como `WRONG_CURRENCY`.
3. **`state` de la cotización.** `Instrument` no tiene `state`. **(asumido)** la capa `server/mcp` descarta o marca los `invalid`; el motor trata como `INVALID_QUOTE` cualquier instrumento con `tir`, `dirtyPrice` o `finalAmount` no finitos o `<= 0` (donde corresponda).
4. **Caución.** No hay campo `rate`. **(asumido)** el mapeo de `server/mcp` normaliza `rate / 100` y lo guarda en `tir`, con `days` en `daysToMaturity` y `min_amount` en `minAmount`. El rendimiento queda `tir * daysToMaturity / 365`.
5. **FCI.** **(asumido)** `server/mcp` calcula `tem30d` con `get_price_history` y lo guarda en `tem`. El motor no llama al MCP.
6. **Warnings por instrumento.** `ScoredInstrument` no tiene campo `warnings`; `EngineResult.warnings` es global. **(asumido)** se agregan ahí con prefijo `"<TICKER>: ..."`.
7. **Escenario con reinversión.** `ScoredInstrument` tiene un solo `estimatedReturnPct`. **(asumido)** ahí va el escenario **sin** reinversión (el conservador); el escenario con reinversión se calcula internamente y queda pendiente decidir cómo exponerlo (campo opcional nuevo).

### Decisiones de interpretación

8. **Unidad de `inflationBreakeven`.** **(asumido)** porcentaje mensual (ej. `1.96`), para mostrarlo tal cual.
9. **Rendimiento de un CER.** La `tir`/`tem` del CER es **real**. Sin slider de inflación **(asumido)** el motor reporta el rendimiento real (sin sumar inflación) y avisa con un warning. Consecuencia: en el ranking el CER queda por debajo de una LECAP salvo que su rendimiento real sea alto; el break-even informa a partir de qué inflación se invierte.
10. **Tasa de caución a 1 día** (para el escenario con reinversión). **(asumido)** se toma de los instrumentos `category === "caucion"` con `daysToMaturity === 1` presentes en el input, nunca hardcodeada. Si no hay, no se calcula el escenario con reinversión.
11. **"Vence justo antes"** en el scoring de horizonte. **(asumido)** gap `<= 5` días (mismo umbral que el warning de reinversión); gap `> 5` es "sobran muchos días".
12. **Ratio de liquidez.** **(asumido)** `ticket = amountArs`, `cash = liquidityArs`. Si `liquidityArs <= 0` se usa el tramo `> 15%` (+5).
13. **Instrumentos aprobados con score <= 50% del máximo.** La spec no dice qué pasa con ellos (ni alternativa ni descartado). **(asumido)** no se muestran.
14. **Sin candidatos viables.** `EngineResult.recommended` no es opcional. **(asumido)** si todos se descartan, `evaluate` lanza un error y la capa de API decide qué mostrar (con la lista de descartados).
15. **Normalización del "mejor del grupo".** **(asumido)** `base = 50 * max(returnPct, 0) / maxReturnPct` sobre los instrumentos que pasaron los filtros.
