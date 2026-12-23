# Cálculo de caducidad (regla central)

Se calcula en el CLIENTE (TypeScript puro, con las reglas `shelf_life_rules` sincronizadas a SQLite para funcionar offline). El servidor guarda el valor y solo valida que sea razonable. Esta lógica debe tener tests exhaustivos (Jest). Decisiones y verificación en `docs/08-tramos-fases-2-4.md`.

Las fechas son días naturales (`YYYY-MM-DD`); `location_since`, `opened_at` y `thawed_at` se convierten a fecha local usando la **zona horaria del hogar** (no UTC ni la del dispositivo). `opened_at` y `thawed_at` están en `inventory_items` desde `V6` (Fase 3b; migración local `0003`) como columnas opcionales. Las filas antiguas que ya estén en `OPENED`/`THAWED` sin timestamp se tratan como "sin fecha calculable" (no se inventa ni se rellena en la migración): se pide fecha manual y se conserva la existente hasta editarla o cambiar ubicación/estado.

| Situación | Cómo se calcula `expires_on` |
|---|---|
| Cerrado (`SEALED`) en Despensa/Nevera, con fecha impresa | `printed_expiry` (`expiry_source = PRINTED`) |
| Cerrado (`SEALED`) en Despensa/Nevera, sin fecha impresa | `purchased_on` (o día de alta si falta) + días de la regla `(alimento/grupo, ubicación, SEALED)` (`RULE`) |
| Abierto (`OPENED`) en Despensa/Nevera | El menor entre `printed_expiry` (si existe) y `fecha(opened_at)` + días de la regla `(alimento/grupo, ubicación, OPENED)`; `PRINTED` si gana la impresa (empate incluido), `RULE` si gana la regla; sin regla → pedir fecha |
| Congelador (`SEALED`/`OPENED`) | `fecha(location_since)` (día que se congeló) + días de la regla `(alimento/grupo, FREEZER, estado)`. **IGNORA** la fecha impresa (`RULE`) |
| Descongelado (`THAWED`) | `fecha(thawed_at)` + días de la regla `(alimento/grupo, THAWED)` (1-2 días, `RULE`); manda sobre la ubicación mientras esté `THAWED` y no se recalcula al moverlo a Nevera/Despensa |
| Plato preparado (`PREPARED_DISH`) | Reglas del grupo `PLATO_PREPARADO`: la fecha base es la creación/ubicación actual (`location_since`) o la congelación/descongelación según el estado |
| Editado a mano | Lo que puso el usuario (`USER`), hasta que cambie de ubicación o estado (`move`, `open`, `thaw`), que recalculan y lo sustituyen |

## Búsqueda de la regla
Primero por alimento concreto (`food_catalog.id` del producto); si no existe, por grupo de alimentos. Dentro de cada nivel se exige la combinación exacta de ubicación y estado (para `THAWED` la ubicación es irrelevante). Si no hay regla ni de alimento ni de grupo, se deja la fecha vacía y se pide al usuario: NUNCA se inventa un valor. Un producto sin `catalog_food_id` puede tener `products.food_group` como respaldo opcional (V9/Drizzle `0005`); si no tiene ni alimento ni grupo, se trata como sin regla. Con alimento concreto manda el grupo del alimento del catálogo. El seed incluye reglas de grupo de respaldo para los grupos existentes y las combinaciones de uso habitual.

## Ejemplo (calabaza)
| Alimento | Ubicación | Estado | Días |
|---|---|---|---|
| Calabaza (entera/cerrada) | Despensa | `SEALED` | 90 |
| Calabaza (abierta/troceada) | Nevera | `OPENED` | 5 |
| Calabaza | Congelador | `SEALED` | 300 |

Mover la calabaza al congelador recalcula la fecha como día de congelación + 300 días, ignorando la fecha impresa.

## Platos preparados
Su duración sale de las reglas del grupo `PLATO_PREPARADO` según ubicación y estado (p. ej. 3-4 días en nevera, 2-3 meses en congelador), contada desde que se cocinan o congelan (fecha de creación o de congelación).

## Descongelado
Al descongelar, el lote pasa a estado `THAWED`, fija `thawed_at` y su caducidad pasa a fecha de descongelación + regla de descongelado (1-2 días), con aviso "consumir en 1-2 días, no recongelar sin cocinar". La ubicación no cambia con la acción; después se mueve a Nevera si procede y conserva la fecha de descongelado.

## Abrir
Solo desde `SEALED` (en Despensa/Nevera en la UI), fija `opened_at` y aplica la regla de abierto. Editar la fecha a mano guarda `USER`; `move`/`open`/`thaw` recalculan y lo sustituyen.

## Aviso de seguridad alimentaria
Las duraciones son estimaciones. La app debe indicar que se compruebe aspecto y olor, sobre todo en comida cocinada, abierta o descongelada.

## Efectos de cada acción sobre un lote
`move`, `open` y `thaw` generan un movimiento de historial y recalculan la caducidad. `consume` y `discard` generan movimiento, reducen la cantidad y disparan el recálculo de la lista de la compra, pero no recalculan la caducidad; su UI y la lista automática están implementadas en la Fase 4. Las estadísticas de desperdicio son de la Fase 9.
