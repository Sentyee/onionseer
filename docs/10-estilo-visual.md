# Identidad y estilo visual

> Define la identidad visual definitiva de Onionseer a partir del mockup de tres pantallas (claro y oscuro) y del logo aportados por el proyecto. Las diferencias funcionales con el mockup se resuelven siempre a favor de la app cuando suponen un cambio grande; el mockup manda en identidad visual y en mejoras de presentación acordadas.
>
> Estado: identidad visual definida e implementada en las pantallas actuales (auth, hogares, inventario, lotes, escáner, productos, compra, dieta, notificaciones, tickets, precios, Ajustes y Licencias), con barra inferior de 4 pestañas activa (Inventario · Compra · Dieta · Ajustes). **No se ha generado ningún development build nuevo**: los cambios de icono, splash y carga de fuente se incluirán en el siguiente build que ya haga falta por una funcionalidad nativa.

## 1. Principios

- **Despensa cercana y cálida:** verde de huerto, naranja de cebolla y fondos crema, sin estridencias ni apariencia corporativa fría.
- **Claridad antes que adorno:** jerarquía por tamaño, peso y color; tarjetas limpias y badges cortos.
- **La app funciona sin red:** el estado de conexión, sincronización pendiente y rechazos deben ser visibles sin dominar la pantalla.
- **La información nunca depende solo del color:** cada estado lleva texto, icono o posición además del color.
- **Material 3 con piel propia:** se parte de React Native Paper y sus roles MD3, redefiniendo color y tipografía con los tokens de este documento.
- **Español e inglés desde el inicio:** todo texto pasa por i18n; no se escribe texto fijo en pantalla.

## 2. Marca

### 2.1 Isotipo

Cebolla en capas naranjas sobre fondo verde, con estantes, tarro, queso, huevo y pera dentro, hojas verdes y raíces marrones.

- Fuente vectorial: `design/brand/onionseer-mark.svg` (`viewBox="30 0 340 400"`).
- Monocromo: `design/brand/onionseer-mark-monochrome.svg` (silueta blanca sobre transparente para iconos temáticos de Android).
- Colores del isotipo: verde hoja `#6FA83C`, verde estantería `#1F5C3A`, naranjas `#D9690B` / `#F28A1E`, crema `#FFF1DC`, marrón `#B9854F`, tarro `#B93815`, tapa `#17261D`, amarillo `#FFC93C`.
- Fondo de icono: verde primario `#1F5C3A`.

### 2.2 Wordmark y lockup

- Texto: `onionseer`, todo en minúsculas, **Figtree ExtraBold (800)**.
- `onion` en `#1F5C3A`; `seer` en **`#F28A1E`** (mismo naranja que el CTA y los acentos).
- Sobre fondos oscuros (`#0F1712` / `#1A261E`): `onion` en `#FFF1DC` y `seer` en `#F28A1E`.
- Lockup vertical u horizontal: isotipo a la izquierda y wordmark a la derecha con separación libre equivalente a la altura de las hojas; no se usa el wordmark solo cuando el espacio sea menor de 24 dp de alto.
- No se estira, rota, recolorea fuera de esta paleta ni se le añaden sombras.

### 2.3 Assets de app

Generados en `mobile/assets/images/` desde los SVG de `design/brand/`:

| Archivo | Tamaño | Uso |
|---|---|---|
| `icon.png` | 1024×1024 | Icono de app (fondo verde + isotipo) |
| `android-icon-foreground.png` | 1024×1024 | Primer plano adaptativo, transparente y dentro de la zona segura |
| `android-icon-background.png` | 1024×1024 | Fondo adaptativo verde `#1F5C3A` |
| `android-icon-monochrome.png` | 1024×1024 | Silueta blanca sobre transparente para iconos temáticos |
| `splash-icon.png` | 1024×1024 | Isotipo transparente para splash |
| `favicon.png` | 48×48 | Web/favicon |

`app.json` queda con fondo adaptativo `#1F5C3A`, splash claro `#F4F7EF`, splash oscuro `#0F1712` con la misma imagen y `imageWidth: 180`.

## 3. Color

### 3.1 Tokens principales

| Token | Rol | Claro | Oscuro |
|---|---|---|---|
| `background` | Fondo de pantalla | `#F4F7EF` | `#0F1712` |
| `surface` | Tarjetas, filas, nav inferior | `#FFFFFF` | `#1A261E` |
| `text` | Texto principal | `#17261D` | `#E6F0E6` |
| `textMuted` | Texto secundario y labels | `#52645A` | `#A9BBAE` |
| `primary` | Cabecera, botón principal, selección | `#1F5C3A` | `#1E5034` |
| `primaryText` | Texto, iconos, controles y barras sobre fondos/superficies | `#1F5C3A` | `#B5E3B9` |
| `onPrimary` | Texto/icono sobre primario | `#FFFFFF` | `#FFFFFF` |
| `primarySoft` | Botón/pestaña secundaria, chip inactivo | `#E2EBDD` | `#26372C` |
| `onPrimarySoft` | Texto sobre primario suave | `#17261D` | `#E6F0E6` |
| `headerSubtitle` | Subtítulo de la cabecera | `#D5E8CF` | `#D5E8CF` |
| `accent` | CTA de marca (Escanear, compra), `seer` | `#F28A1E` | `#F28A1E` |
| `onAccent` | Texto sobre acento | `#17261D` | `#17261D` |
| `accentSoft` | Nav activa, fondos cálidos de marca | `#FFE3C2` | `#4A2C0E` |
| `onAccentSoft` | Texto sobre acento suave / nav activa | `#17261D` | `#E6F0E6` |
| `warningSoft` | Badge de aviso (Mañana, 2 días, Auto) | `#FFE3C2` | `#4A2C0E` |
| `onWarningSoft` | Texto de aviso | `#7A3500` | `#FFC98A` |
| `successSoft` | Badge correcto (12 días, Manual, Listo) | `#DDEFD6` | `#1F3D2A` |
| `onSuccessSoft` | Texto de badge correcto | `#1F5C3A` | `#B5E3B9` |
| `dangerContainer` | Badge urgente/caducado (Hoy) | `#B93815` | `#B93815` |
| `onDangerContainer` | Texto sobre urgente | `#FFFFFF` | `#FFFFFF` |
| `outline` | Borde de campos y controles | `#748C79` | `#5C7563` |
| `checkOutline` | Borde de check de compra | `#1F5C3A` | `#7FCB9B` |

### 3.2 Tokens de extensión

El mockup no cubre todos los estados; se derivan de la misma paleta y se validarán con contraste al implementar:

| Token | Claro | Oscuro |
|---|---|---|
| `divider` | `#DCE5D8` | `#2A3A30` |
| `dangerText` | `#B93815` | `#FFB4A2` |
| `scrim` | `rgba(23,38,29,0.50)` | `rgba(0,0,0,0.60)` |
| `ripple` | `rgba(23,38,29,0.12)` | `rgba(230,240,230,0.16)` |
| deshabilitado | opacidad 0.38 en contenido, 0.12 en contenedor | igual |

### 3.3 Reglas de uso

- **Verde** = acción principal, selección y confirmación. Botón principal y cabecera usan `primary` con texto blanco. Para texto, iconos, controles (Paper), barras y botones de texto/outline sobre fondos o superficies se usa `primaryText` (`#1F5C3A` en claro, `#B5E3B9` en oscuro), que mantiene contraste AA frente a `background`, `surface` y `primarySoft`; el Paper `primary` mapea a `primaryText` para no perder visibilidad en oscuro.
- **Naranja `#F28A1E`** = acento de marca y CTA de captura/escaneo/compra. **Siempre** lleva texto oscuro `#17261D`; nunca blanco encima.
- **Naranja suave** = nav activa y fondos cálidos; en badges funciona como aviso. No usar naranja para errores.
- **Rojo `#B93815`** = urgente, caducado y acciones destructivas.
- **Verde suave** = estados correctos y badges Manual/Listo.
- **Prohibido** usar el color como única señal: los badges llevan texto; los estados también icono o etiqueta.

### 3.4 Caducidad

| Estado | Badge | Fondo / texto |
|---|---|---|
| Caducado | `Caducado` / días pasados | `dangerContainer` / blanco |
| Hoy | `Hoy` | `dangerContainer` / blanco |
| Próximo (1–3 días) | `Mañana`, `En 2 días`, … | `warningSoft` / `onWarningSoft` |
| Holgado (> 3 días) | `En 12 días`, … | `successSoft` / `onSuccessSoft` |
| Sin fecha | Sin badge; texto atenuado `Sin fecha` | `textMuted` |

El umbral de «próximo» (3 días) es de presentación y podrá afinarse; el cálculo de días es siempre del dominio de caducidad.

### 3.5 Otros estados

- **Urgente/error:** texto `dangerText`; aviso bloqueante con `dangerContainer`.
- **Offline:** banda con `primarySoft` y texto `onPrimarySoft` (más un icono/etiqueta), sin tono de alarma.
- **Sync rechazado:** banda con `dangerContainer`/blanco o `dangerText` sobre superficie.
- **Carga:** spinner con `primary`; esqueletos o `ActivityIndicator` según pantalla.
- **Tarjeta de caducidad estimada:** `successSoft` cuando quedan más de 3 días, `warningSoft` cuando quedan 1–3, `dangerContainer` con texto blanco cuando es hoy o ya caducó. No usar naranja suave para una caducidad holgada.
- **Auto / Manual / Listo:** Auto = `warningSoft`; Manual = `successSoft`; Listo = `successSoft` con check.

## 4. Tipografía

- Familia: **Figtree** (SIL OFL 1.1), pesos 400, 700 y 800. Sin fuente propia adicional.
- Los archivos TTF estáticos oficiales están en `mobile/assets/fonts/` (`Figtree-Regular.ttf`, `Figtree-Bold.ttf`, `Figtree-ExtraBold.ttf`) junto a `Figtree-OFL.txt`. No se usan los WOFF2 subseteados del mockup. Se cargan al arrancar con `useAppFonts` (`core/ui/fonts.ts`); si fallara la carga, la app continúa con la fuente del sistema.
- Se respeta el escalado de fuente del sistema; los títulos pueden partir en varias líneas y las filas crecen en alto.

| Estilo | Tamaño / peso | Uso |
|---|---|---|
| Wordmark | 54 / 800 | Marca en login/splash/marca |
| Título de pantalla | 30 / 800 | `h1` de la cabecera hero |
| Subtítulo de cabecera | 14 / 400 | Contexto (hogar, caducidades, estado) |
| Título de sección | 18 / 800 | «Gasta esto primero», «Todo en orden» |
| Título de fila | 16 / 700 | Producto, ítem |
| Cuerpo | 16 / 400 | Inputs, textos de formulario |
| Cuerpo secundario | 13 / 400 | Cantidad, unidad, detalles |
| Label de campo | 13 / 700 | Labels sobre inputs |
| Badge | 13 / 700 | Pastillas de estado |
| Botón | 15 / 800 | Botones y píldoras |
| Nav | 14 / 700 | Pestañas inferiores |
| Dato grande | 30 / 800 | Fecha de caducidad estimada |

## 5. Espaciado, formas y elevación

- Rejilla base de 4/8; padding de contenido **16**; separación entre bloques **10**; separación entre secciones **8–16**.
- Cabecera hero: padding `36 20 22` (respetando `SafeArea`), esquinas inferiores **28**.
- Tarjeta/fila: radio **16**, padding `9 14`, fondo `surface`, sin borde ni sombra fuerte.
- Campos: alto **48**, radio **14**, borde 1 px `outline`, fondo `surface`; label encima (13/700 `textMuted`).
- Botones y pestañas: píldora radio **24**, alto mínimo **48**, padding horizontal 20 (16 en pestañas estrechas).
- Badges: radio **10**, padding `6 10`.
- Tarjeta destacada: radio **20**, padding **18**.
- Icono de app: cuadrado verde con radio 36 (proporción 144/1024); tamaño pequeño 72/48.
- Elevación: plana por defecto. Solo diálogos/hojas y la sombra ligera del mockup; sin sombras decorativas.
- Área táctil mínima **48×48 dp** aunque el dibujo mida 44 (usar `hitSlop` si hace falta).

## 6. Componentes

### 6.1 Cabecera hero
Fondo `primary` (en oscuro `#1E5034`), texto `h1` blanco, subtítulo `headerSubtitle`, esquinas inferiores redondeadas. Admite a la derecha acciones en `onPrimary` (icono o botón de texto) y debajo una línea de estado compacta (sync, offline, rechazo).

### 6.2 Pestañas de ubicación
Tres píldoras iguales (Despensa, Nevera, Congelador), `minHeight: 48`, separación 8. Activa: `primary` + blanco. Inactiva: `primarySoft` + `onPrimarySoft`. Si el texto no cabe a escalado grande, se permite salto de línea o scroll horizontal; nunca truncar «Congelador».

### 6.3 Botones
- **Primario:** `primary` / `onPrimary` (Guardar, Confirmar).
- **Acento:** `accent` / `onAccent` (Escanear, CTA de marca).
- **Secundario/tonal:** `primarySoft` / `onPrimarySoft` (Añadir a mano, acciones secundarias).
- **Texto:** sin fondo, color `primary` (o `onPrimary` en cabecera).
- **Peligro:** texto `dangerText`; confirmación destructiva `dangerContainer` / blanco.
- Estados: pulsado con `ripple`, deshabilitado con opacidad; `loading` integrado en el botón.

### 6.4 Fila de ítem
Tarjeta `surface`, radio 16: contenido principal a la izquierda (título 16/700 + detalle 13/400 `textMuted`) y badge a la derecha. En compra, check de 44 visuales con área de 48 a la izquierda; activo `primary` con check blanco; inactivo borde `checkOutline` y fondo `surface`. En inventario, toda la fila navega al detalle.

### 6.5 Badges
Antecedentes suaves con radio 10; texto 13/700. Variantes: urgente, aviso, correcto y neutro. No se usan como botones.

### 6.6 Formularios
Label arriba, input de 48, helper/error debajo. Secciones con título 18/800 o 16/700. Chips de selección (tipo, estado, unidad, grupo, producto) con la misma píldora que las pestañas, 48 de alto. Formularios largos con scroll y CTA fija al final del contenido (no tapada por el teclado).

### 6.7 Tarjeta de caducidad estimada
Bloque destacado con label 14/700, fecha grande 30/800 y ayuda 14/400. Color según estado (ver 3.5). En edición muestra además origen de la caducidad y permite corregir fecha.

### 6.8 Navegación inferior
Fondo `surface`, pestañas flexibles de `minHeight: 48`. Activa: `accentSoft` / texto oscuro; inactiva: sin fondo / `text`. Solo etiquetas (sin iconos) para respetar el mockup; cada pestaña con `accessibilityRole="tab"`.

### 6.9 Diálogos, hojas y avisos
- Diálogo/hoja: superficie `surface`, radio 20–28, scrim, título 18/800, acciones en píldora; destructiva en `dangerContainer`.
- Confirmaciones en línea (borrar, tirar, consumir): bloque dentro de la tarjeta con título 16/700, cuerpo 13/400 y botones.
- Snackbar/aviso breve: fondo `text` o `primary`, texto claro, radio 12; nunca para errores que deban persistir.

### 6.10 Estados vacíos, carga y error
- **Vacío:** tarjeta o bloque centrado con título 18/800, cuerpo 14/400 `textMuted` y acción clara si aplica.
- **Carga:** spinner `primary` + texto; en listas, no bloquear el resto.
- **Error:** mensaje concreto con `dangerText`, acción de reintento y sin perder datos locales.
- **Offline:** banda informativa y contenido local siempre visible.

## 7. Navegación y pantallas

### 7.1 Barra inferior

- **Hoy (4 pestañas visibles):** Inventario · Compra · Dieta · Ajustes.
- **Dieta (Fase 6, tramo 6c):** cuarta pestaña activa con textos es/en y escalado normal. A 360-390 dp caben 4 etiquetas de 14 px; en la nav las etiquetas limitan su multiplicador máximo de fuente para no truncar y pueden saltar de línea si el escalado es grande.
- **Inventario** incluye búsqueda, indicador de sync, avisos, pestañas de ubicación, secciones «Gasta esto primero» / «Todo en orden» y acciones Escanear / Añadir a mano. Productos y Notificaciones se abren desde la cabecera (iconos sobre `onPrimary`), sin ocupar una pestaña.
- **Compra** mantiene el flujo actual de comprar ítem a ítem: el check abre el formulario de compra (ubicación, cantidad y caducidad). No hay carrito ni compra en lote. Se agrupa visualmente por origen (automáticos / manuales) y se conserva el histórico comprado.
- **Ajustes** (pantalla futura, obligatoria antes de activar la nav): hogar actual y cambio de hogar, miembros e invitaciones, notificaciones, dieta/alergias, idioma y tema, cuenta, cerrar sesión y Acerca de/Licencias. Hasta que exista, se mantiene la navegación actual.
- En Fase 6, **Dieta** será la cuarta pestaña; el análisis por grupos y las sugerencias de compra viven en esa pantalla (y la compra reutiliza la pantalla Compra). El desperdicio queda para la Fase 9.
- En Fase 7–8 (opcionales), tickets y precios viven dentro de Compra/Análisis, no como pestañas nuevas: los tickets se abren desde Inventario y Ajustes; los precios (`/prices` y `/prices/[productId]`) desde el icono de la cabecera de Compra y la fila de Ajustes.

### 7.2 Mapa de pantallas actuales

| Ruta | Pantalla | Tratamiento visual |
|---|---|---|
| `/login`, `/register` | Acceso y registro | Cabecera de marca con logo/wordmark, tarjeta de formulario, CTA primario |
| `/households` | Hogares | Lista de tarjetas, hogar activo en `primarySoft`, formularios en tarjetas |
| `/` | Inventario | Hero + pestañas ubicación + búsqueda + secciones + acciones |
| `/item/new`, `/item/[id]` | Lote | Formulario completo real con todos sus campos; cabecera indica ubicación; acciones de edición como filas/botones |
| `/scan` | Escáner | Fondo oscuro para el visor, permisos/estados en tarjetas, CTA primario/acento |
| `/receipts`, `/receipts/scan`, `/receipts/[id]` | Tickets | Lista offline con estados y borrado; captura con cámara/galería y OCR local; revisión obligatoria editable y estados de confirmación pendiente/confirmado/error con reintento visible |
| `/prices` | Precios | Gasto mensual en tarjeta destacada con selector de mes, barras simples accesibles por tienda y grupo, nota de líneas confirmadas, buscador y lista de productos con último precio; estados vacío/carga/error/offline y refresco manual |
| `/prices/[productId]` | Detalle de precio | Comparador por unidad base en tarjetas por tienda con precio último/medio, observaciones, fecha y badge textual `Más barata`/`Más cara`/`Solo una tienda`, e historial descendente con precio normalizado/unitario |
| `/products` | Productos | Lista de tarjetas y formulario integrado con la misma tipografía y chips |
| `/shopping` | Compra | Filas con check, badges Auto/Manual/Listo, formularios integrados; sin carrito |
| `/nutrition` | Dieta | Panel semanal por grupos con barras accesibles, calendario de 5 semanas, avisos de despensa, sugerencias de compra (añadir sin duplicados con `DIET_SUGGESTION`) y detalle buscable de alimentos; offline-first |
| `/notifications` | Notificaciones | Formulario en tarjetas, switches en `primary`, estados de carga/error/offline |

### 7.3 Pantallas previstas (para mantener coherencia)

- Fase 6 (tramo 6d completado): Dieta equilibrada (`/nutrition`) con panel semanal por grupos, avisos de despensa, detalle local buscable de alimentos y sugerencias de compra que se añaden a la lista con `DIET_SUGGESTION` (reutilizando pendientes por producto/nombre normalizado y pasando a `MANUAL` al editarse).
- Fase 7 completada (tramos 7a–7d): captura y revisión de ticket (`/receipts`, `/receipts/scan`, `/receipts/[id]`), OCR local, confirmación offline-first con lotes y observaciones.
- Fase 8 completada (tramos 8a–8c, cierre `v0.9`): precios (`/prices`, `/prices/[productId]`) con gasto mensual, comparador por tienda en la misma unidad base, historial y modo offline-first desde SQLite; accesos desde Compra y Ajustes sin añadir pestañas.
- Fase 9: desperdicio, ajustes/cuenta, recuperación de contraseña si se decide, licencias.
- Huecos a decidir en su fase: miembros e invitaciones del hogar (backend ya listo) y perfil de usuario.
- Los cálculos son barras simples con resumen textual accesible y estado textual junto al color (`Más barata`/`Más cara`/`Solo una tienda`), sin librería de gráficos; las pantallas de precios usan los mismos tokens y primitivas y objetivos táctiles de 48 dp.

## 8. Accesibilidad e internacionalización

- Contraste mínimo AA en texto y controles; las combinaciones del mockup se comprueban en `theme.test.ts` (pares de texto/badges ≥ 4,5:1 y bordes/controles ≥ 3:1 en claro y oscuro). En la auditoría de 9f se añadió `primaryText`, se mapeó el `primary` de Paper a ese token y se oscureció el `outline` claro a `#748C79` (≥ 3:1).
- Objetivos táctiles de 48 dp; TalkBack con `accessibilityRole`, `accessibilityLabel` y estado de selección en chips y pestañas.
- Escalado de fuente del sistema hasta 200 %; evitar alturas fijas en textos, permitir wrap y scroll. Badges y nav pueden limitar su multiplicador si comprometen la usabilidad, sin truncar información crítica.
- No depender del color: caducidad, prioridad, sync y errores llevan texto.
- Respetar «reducir movimiento»; animaciones suaves de 150–200 ms como máximo.
- Textos es/en: prever expansión (botones/píldoras), fechas localizadas con `Intl`, plurales y unidades del dominio (`ud`, `g`, `kg`, `ml`, `L`); nunca «paquete» o «bolsa» como unidad.
- Fechas visibles en formato local («6 de enero»), no ISO, salvo en campos editables con placeholder claro.

## 9. Licencias y atribución

- **Figtree:** SIL Open Font License 1.1. Se distribuye sin modificar junto con su aviso de copyright (`Copyright 2022 The Figtree Project Authors`, `https://github.com/erikdkennedy/figtree`) y el texto completo de la licencia en `mobile/assets/fonts/Figtree-OFL.txt`. No obliga a licenciar la app bajo OFL; sí prohíbe vender la fuente por separado y exige conservar licencia y aviso.
- **Open Food Facts:** datos bajo ODbL; atribución visible en Ajustes → Acerca de / Licencias y en README.
- **Proveedores futuros** (tickets, etc.): comprobar sus términos y añadir atribución antes de integrarlos. La Fase 6 (dieta equilibrada) no añade proveedores externos.
- Toda pantalla de Ajustes → Acerca de / Licencias centralizará las atribuciones de terceros.

## 10. Implementación actual

Hecho (identidad visual y 9f):
- Este documento.
- SVG de marca en `design/brand/` y assets PNG de app más icono/splash en `mobile/app.json`.
- Figtree (TTF estáticos + `Figtree-OFL.txt`) cargada con `expo-font` desde el layout raíz; el splash espera a que esté lista.
- Tokens en `mobile/src/core/ui/tokens.ts` y tema MD3 claro/oscuro en `mobile/src/core/ui/theme.ts` (incluye `useAppTheme()`); `primaryText` y `outline` claro ajustados para contraste AA/3:1.
- Primitivas base en `mobile/src/core/ui/`: `AppText`, `AppIconButton` (48 dp), `AppScreen`, `HeroHeader` (acciones en línea o fila inferior con `actionsBelow` para cabeceras con muchos iconos), `PillButton`, `SelectablePill`, `Badge`, `AppCard`, `ListRow`, `FormField`, `ExpiryCallout`, `StateViews` (`NoticeBanner`, `EmptyState`, `LoadingState`, `ErrorState` con regiones vivas/rol de alerta), `BottomNav` y `AppBottomNav`.
- Pantallas actualizadas: login/registro, hogares, inventario, alta/edición de lote, escáner, productos, compra, dieta, notificaciones, tickets, precios, estadísticas (`/stats`), ajustes, licencias y error de base de datos.
- Pantallas nuevas de 9f: **Estadísticas de desperdicio** (`/stats`, con selector de mes, resumen consumido/tirado, valores estimados y tasa, cantidades por unidad, desglose por grupo en barras accesibles, top 5 descartado, nota de valor estimado y estados vacío/carga/error/offline/reintento; accesos desde Ajustes y cabecera de Inventario manteniendo 4 pestañas).
- Auditoría 9f: modo oscuro verificado en todas las pantallas (solo fondo negro `#000000` de los visores de cámara como literal), foco/etiquetas y objetivos táctiles (botones de icono 48 dp, switches etiquetados, errores con `accessibilityRole="alert"` y `accessibilityLiveRegion`), estados completados y pruebas de regresión de escalado/colores/etiquetas en `accessibility.test.ts`, `theme.test.ts` y `ui-components.test.tsx`.
- Tests actuales: app con **519 tests en 50 suites** con Node 22 (`npm run lint`, `npx tsc --noEmit`, `npm test`). Backend sin cambios (**220 tests** en `mvn verify`). Sin migración Drizzle, sin cambios nativos ni rebuild de EAS.

Siguiente:
- Puerta de revisión visual de 9f completada y aprobada por el usuario; siguiente 9g (builds EAS `preview`/`production`, README, ADRs y cierre `v1.0`). El development build actual sigue siendo `79a15bdd-5fc7-4cfd-ac71-8a851cce6eb0`.
