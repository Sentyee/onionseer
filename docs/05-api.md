# API REST

## Convenciones
- Base `/api/v1`. Todo lo que pertenece a un hogar cuelga de `/households/{hid}/...`; un filtro de seguridad comprueba la pertenencia en cada petición.
- Autenticación: `Authorization: Bearer <JWT>` (~15 min) + refresh token rotatorio. Solo `/auth/*` es público.
- Idioma: cabecera `Accept-Language` (es/en).
- Errores: ProblemDetail (RFC 7807), con lista de campos inválidos en errores de validación.
- Paginación: `?page=0&size=20` en listados. La sincronización usa cursores, no páginas.
- Escrituras idempotentes: `PUT /recurso/{uuid}` hace upsert (el UUID lo genera el cliente). Un reintento tras un corte de red no duplica.
- `updated_at` lo pone siempre el servidor.
- Un recurso de otro hogar devuelve 404, no 403.
- Documentación con OpenAPI/Swagger. Rate limiting en `/auth/*` y llamadas a APIs externas.

## Endpoints

### Auth y usuario
| Método | Ruta | Descripción |
|---|---|---|
| POST | `/auth/register` | Crear cuenta |
| POST | `/auth/login` | Access y refresh token |
| POST | `/auth/refresh` | Rota el refresh token |
| POST | `/auth/logout` | Revoca el refresh token |
| POST | `/auth/password/forgot` y `/reset` | Recuperar contraseña |
| GET/PATCH | `/users/me` | Perfil |
| PUT | `/users/me/dietary-profile` | Dieta y alergias |
| POST/DELETE | `/users/me/devices` | Token FCM del móvil |
| DELETE | `/users/me` | Borrar cuenta y datos |

### Hogares
| Método | Ruta | Descripción |
|---|---|---|
| POST / GET | `/households` | Crear / mis hogares |
| GET/PATCH/DELETE | `/households/{hid}` | Ver, editar, borrar (ADMIN) |
| GET | `/households/{hid}/members` | Miembros y roles |
| PATCH/DELETE | `/households/{hid}/members/{uid}` | Cambiar rol (ADMIN), expulsar (ADMIN) o salir |
| POST | `/households/{hid}/invitations` | Generar código (ADMIN) |
| POST | `/households/join` | Unirse con código |

### Catálogo (solo lectura)
| Método | Ruta | Descripción |
|---|---|---|
| GET | `/catalog/foods?q=` | Autocompletado |
| GET | `/catalog/shelf-life-rules?since=` | Reglas de vida útil (se sincronizan a la app) |
| GET | `/barcodes/{code}` | Open Food Facts vía backend, con caché |

### Inventario (rutas bajo `/households/{hid}`)
| Método | Ruta | Descripción |
|---|---|---|
| GET | `/products` | Listar productos |
| PUT/DELETE | `/products/{id}` | Crear/editar y borrar (incluye `isPriority` y `minQuantity`) |
| GET | `/items` | Listar lotes. Filtros: `location`, `state`, `kind`, `expiringBefore`, `q` |
| PUT/DELETE | `/items/{id}` | Crear/editar lote (incluye platos preparados con `kind=PREPARED_DISH`) |
| POST | `/items/{id}/move` | Cambiar de ubicación (`toLocation`) |
| POST | `/items/{id}/open` | Marcar como abierto |
| POST | `/items/{id}/thaw` | Descongelar |
| POST | `/items/{id}/consume` | Consumir una cantidad |
| POST | `/items/{id}/discard` | Tirar una cantidad, con motivo |
| GET | `/items/{id}/movements` | Historial del lote |

### Lista de la compra (bajo `/households/{hid}`)
| Método | Ruta | Descripción |
|---|---|---|
| GET | `/shopping-items` | Ver la lista (`?status=PENDING`) |
| PUT/DELETE | `/shopping-items/{id}` | Añadir/editar a mano y borrar |
| POST | `/shopping-items/{id}/buy` | Marcar comprado e ingresar al inventario |
| POST | `/shopping/refresh` | Recalcular ítems automáticos |
| GET | `/shopping/diet-suggestions` | Sugerencias para equilibrar la dieta |

La lista automática se reevalúa sola tras cada consumo o descarte; `refresh` fuerza el recálculo.

### Recetas y nutrición
| Método | Ruta | Descripción |
|---|---|---|
| GET | `/households/{hid}/recipes/suggestions` | Con lo disponible. Filtros: `maxMissing`, `mealType`, `useExpiringFirst` |
| GET | `/recipes/{externalId}` | Detalle (traducido y cacheado) |
| POST | `/households/{hid}/recipes/{externalId}/cook` | Descuenta ingredientes y registra el plato preparado |
| GET | `/households/{hid}/nutrition/balance?period=week` | Raciones reales frente al objetivo por grupo |

Las recetas aplican automáticamente la unión de alergias del hogar.

### Tickets y precios (opcional)
| Método | Ruta | Descripción |
|---|---|---|
| POST | `/households/{hid}/receipts` | Envía el texto OCR; devuelve borrador `PENDING_REVIEW` |
| GET | `/households/{hid}/receipts` | Listar |
| GET/DELETE | `/households/{hid}/receipts/{id}` | Ver o borrar |
| PUT | `/receipts/{id}` | Corregir líneas, tienda, fecha, emparejamientos |
| POST | `/receipts/{id}/confirm` | Crea lotes y observaciones de precio |
| GET | `/households/{hid}/prices/products/{pid}` | Historial de precios |
| GET | `/households/{hid}/prices/compare?productId=` | Comparativa por tienda (precio normalizado) |
| GET | `/households/{hid}/spending?month=YYYY-MM` | Gasto mensual por tienda y grupo |

La imagen del ticket nunca sale del móvil.

### Notificaciones y estadísticas
| Método | Ruta | Descripción |
|---|---|---|
| GET/PUT | `/households/{hid}/notification-preferences` | Umbral de días y resumen diario |
| GET | `/households/{hid}/stats/waste?from=&to=` | Consumido frente a tirado y valor estimado |

## Sincronización
| Método | Ruta | Descripción |
|---|---|---|
| GET | `/households/{hid}/sync/pull?since=<cursor>` | Todo lo cambiado desde el cursor (incluidos borrados lógicos) y un `nextCursor` |
| POST | `/households/{hid}/sync/push` | Lote de cambios hechos offline; responde el resultado de cada uno |

- Cada cambio del push lleva `entity`, `id`, `operation` (UPSERT|DELETE) y `payload`. La respuesta indica por cada uno si se aplicó o se rechazó y por qué; la app no reintenta los rechazados.
- Los movimientos de inventario se envían como eventos nuevos, nunca se editan.
- El cursor es un valor opaco construido por el servidor (marca de tiempo + desempate), nunca una hora calculada por el cliente.

## Permisos
| Acción | MEMBER | ADMIN |
|---|---|---|
| Ver y editar inventario, lista, tickets; marcar prioritarios | Sí | Sí |
| Invitar, expulsar, cambiar roles | No | Sí |
| Editar ajustes o borrar el hogar | No | Sí |
| Salir del hogar | Sí | Sí (si es el único admin, debe nombrar otro) |
