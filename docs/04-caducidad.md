# Cálculo de caducidad (regla central)

Se calcula en el CLIENTE (TypeScript puro, con las reglas `shelf_life_rules` sincronizadas a SQLite para funcionar offline). El servidor guarda el valor y solo valida que sea razonable. Esta lógica debe tener tests exhaustivos (Jest).

| Situación | Cómo se calcula `expires_on` |
|---|---|
| Cerrado, con fecha impresa | La fecha impresa (`expiry_source = PRINTED`) |
| Cerrado, sin fecha impresa | `purchased_on` + días de la regla (`RULE`) |
| Abierto | El menor entre la fecha impresa y `opened_on` + días de la regla "abierto" |
| Congelador | `location_since` (día que se congeló) + días de la regla de congelador. IGNORA la fecha impresa |
| Descongelado | Fecha de descongelación + días de la regla "descongelado" (1-2 días) |
| Editado a mano | Lo que puso el usuario (`USER`), hasta que cambie de ubicación o estado |

## Búsqueda de la regla
Primero por alimento concreto; si no existe, por grupo de alimentos. Si no hay regla ni de alimento ni de grupo, se deja la fecha vacía y se pide al usuario: NUNCA se inventa un valor.

## Ejemplo (calabaza)
| Alimento | Ubicación | Estado | Días |
|---|---|---|---|
| Calabaza (entera) | Despensa | Cerrado | 90 |
| Calabaza (troceada) | Nevera | Abierto | 5 |
| Calabaza | Congelador | Cerrado | 300 |

## Platos preparados
Su duración sale de las reglas del grupo PLATO_PREPARADO según ubicación (p. ej. 3-4 días en nevera, 2-3 meses en congelador), contada desde que se cocinan o congelan.

## Descongelado
Al descongelar, el lote pasa a estado THAWED con aviso "consumir en 1-2 días, no recongelar sin cocinar".

## Aviso de seguridad alimentaria
Las duraciones son estimaciones. La app debe indicar que se compruebe aspecto y olor, sobre todo en comida cocinada o descongelada.

## Efectos de cada acción sobre un lote
`move`, `open`, `thaw`, `consume` y `discard` generan un movimiento de historial y disparan: recalcular caducidad (si procede), reevaluar la lista de la compra automática y actualizar estadísticas.
