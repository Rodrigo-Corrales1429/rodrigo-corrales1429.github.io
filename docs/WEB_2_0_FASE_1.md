# Valquiria Web 2.0 — Fase 1: Canonical Commerce Architecture

Rama `web-2.0/fase-1` · worktree `/Users/rod1429/Downloads/valquiria-web-2` · base `aa60a01` · 27-nov-2026.
Sin commit, sin push, sin despliegue. Pendiente de revisión independiente (GPT-6.2 / Claude Code según `CLAUDE.md`).

## 1. Arquitectura anterior y nueva

| | Antes (`aa60a01`) | Ahora |
| --- | --- | --- |
| Dónde se compra | Solo en la SPA (`/?ir=catalogo#/catalogo`) | `/catalogo/`, página real, indexable y comercial |
| `/catalogo/` | HTML informativo; "Comprar" mandaba a la portada | Misma tienda: tarjetas en HTML + carrito + checkout + Asesor |
| Fuente de productos | 4 copias a mano (`productos.json`, array en `app.js` con stock fijo, HTML de `/catalogo/`, texto `$999` en la portada) | `productos.json` → `scripts/generar-catalogo.js` → `assets/js/catalogo-datos.js` + `catalogo/index.html` |
| Escena 3D | `import './escena.js'` estático: si three.js/Draco/WebGL fallaban, caía el comercio | `import()` dinámico solo en rutas con figura + sustituto inerte; `/catalogo/` no pide three.js ni `.glb` |
| Carrito | Topes por stock fijo 27/23/15/10 | Tope de protección del servidor (`CANTIDAD_MAXIMA_POR_LINEA` = 200); la disponibilidad la decide `/api/pago` |

Un solo `app.js`, un solo carrito (`vq_carrito_v1`, formato intacto), un solo checkout: la página declara `data-pagina="catalogo"` y `app.js` arranca sin router de hash, preloader ni escena.

## 2. Causas raíz eliminadas

1. Tres entradas a la tienda y solo una vendía → todas terminan en `/catalogo/`, que vende.
2. Comercio acoplado a WebGL (import estático) → import dinámico con `ESCENA_INERTE`; un fallo de three.js, Draco o `.glb` deja la página sin figura, no sin tienda.
3. Draco colgado sin handler de error en sus workers → `draco-recovery.js` (rescatado de `02c62a4`).
4. Catálogo copiado a mano → generado y con gate `--check` en `npm test`.
5. Stock fijo del frontend tratado como inventario → eliminado.
6. Promesa de envío gratis divergente (`$999` en la portada, el servidor cobra desde `$1,000.00`) → el texto de la tienda sale de `quote-engine.js`; la vista SPA con `$999` se eliminó.
7. `/catalogo/` fuera del sitemap → añadida.

## 3. Archivos

Nuevos: `scripts/generar-catalogo.js`, `scripts/plantillas/catalogo.html`, `assets/js/catalogo-datos.js` (generado), `assets/js/tarjeta-producto.js`, `assets/js/draco-recovery.js`, `assets/css/catalogo.css`, `test-catalogo-canonico.js`, `e2e/fase1.spec.js`, este documento.

Modificados: `assets/js/app.js` (escena diferida, modo multipágina, rutas, topes), `index.html` (redirector, sin vista `v-catalogo`, enlaces, `app.js?v=79`, hashes CSP), `catalogo/index.html` (generado), `productos.json` (campo aditivo `publicacion`), `quote-engine.js` (export aditivo `ENVIO_GRATIS_DESDE_CENTAVOS`), `assets/css/valquiria.css` (tarjetas completas sin JS, controles de 44 px), `assets/js/modelo.js` (Draco recuperable), `assets/js/escena.js` y `division-page.js` (versión de import), 5 páginas de división (versiones de `modulepreload`), `sitemap.xml`, `package.json`, `e2e/harness.js`, `e2e/carrito.spec.js`, `test-phase-1-5.js`.

## 4. Piezas reutilizadas de `02c62a4`

- `assets/js/draco-recovery.js` íntegro y el `DracoRecuperable` de `modelo.js`.
- La idea del gate de divergencia de `scripts/catalogo-publico.js`, reimplementada con una sola fuente (genera, no solo compara).
- **No** se adoptó: `noindex` + `meta refresh` de páginas indexables, sitemap con `?ir=`, `commerce-entry.js` (todo a la SPA), evidencias de `docs/recovery-evidence/`.
- Candidatos para Fase 2: `commerce-recovery.js`, `e2e/recovery.spec.js` (fallos del backend del Asesor), corrección WebKit de texturas y pausa de GPU de `escena.js`.

## 5. Mapa final de rutas

| Entrada | Destino |
| --- | --- |
| `/catalogo/`, `/catalogo` | `/catalogo/` (tienda) |
| `/#/catalogo`, `/#/catalogo?…`, `/?ir=dental#/catalogo` | `/catalogo/` |
| `/?ir=catalogo` | `/catalogo/` (`&asesor=1` se conserva) |
| `/?ir=catalogo#/pack` | SPA en Pack (un hash más reciente manda, como antes) |
| `#/catalogo` desde dentro de la SPA | `location.replace('/catalogo/')` |
| `/#/dental`, `/#/ia`, … | páginas limpias (sin cambio) |
| `/#/gracias`, `/gracias/` (retorno de Mercado Pago) | sin cambio |
| Acción del Asesor `ir` fuera de la SPA | URL limpia (`URL_LIMPIA`); rutas desconocidas no generan botón |

`/catalogo/` no contiene redirecciones (probado), así que no hay bucle.

## 6. Contrato del catálogo

`catalogo-datos.js` exporta `PRODUCTOS` (congelado) con exactamente `sku, nombre, corto, precio, regular, img, claves`; precios en centavos idénticos a `catalog.js`; `TOPE_POR_LINEA` y `ENVIO_GRATIS_DESDE` desde `quote-engine.js`. Nunca stock, `activo`, descripción interna ni costos. Nombres de vitrina en `productos.json → publicacion` (mismos textos que ya mostraba la tienda); el backend sigue usando `nombre`. Edición: `npm run catalogo:generar`; verificación: `npm run catalogo:check` (corre primero en `npm test`).

## 7. Contrato del carrito

Clave `vq_carrito_v1`, `[{sku, cantidad}]`, sin cambios. SKU desconocidos se descartan. Tope por agregado 99 y por línea 200 (el del servidor). La disponibilidad no se muestra: la página dice que se confirma al pagar; `/api/pago` sigue siendo la autoridad (reserva, `stock-protegido`, idempotencia intactos).

## 8. Checkout

Sin cambios de backend de pagos. Desde `/catalogo/` corre el mismo `irAPagar`, cotización de envío, captura de datos, guardias de doble checkout y retorno por `/gracias/`. La suite existente `e2e/carrito.spec.js` ahora entra por `/catalogo/` para ejercerlo ahí.

## 9. SEO

`/catalogo/` canónica, `index,follow`, un H1, título y descripción propios, 4 productos con precio en HTML sin JavaScript, JSON-LD original (sin `Product`/`Offer` inventados). Sitemap con 7 URLs limpias. Se eliminó el contenido duplicado de la tienda dentro de la portada.

## 10. Rendimiento (tamaño de archivos servidos, gzip -9; sin fuentes ni fotos)

| Camino para comprar | Antes | Ahora |
| --- | --- | --- |
| Recursos hasta poder agregar al carrito | ~2.4 MB (`/?ir=catalogo`: three.js + `valquiria.glb` + app) | ~139 KB (`/catalogo/`) |
| Modelos 3D descargados después | 5 figuras más (~7.7 MB) | 0 en la tienda |

Medición de archivos, no de navegador. LCP/INP reales quedan pendientes de Lighthouse en Chromium.

## 11. Capturas

No generadas: el entorno de esta implementación no puede descargar Chromium (CDN bloqueado). Obtenerlas con `npx playwright test e2e/fase1.spec.js` en la Mac (trazas y capturas en `playwright-report/`).

## 12. Resultados exactos de pruebas

| Suite | Resultado |
| --- | --- |
| Línea base `npm test` en `aa60a01` | 453 ✓ / 0 ✗ |
| `npm test` tras Fase 1 | 473 ✓ / 0 ✗ (453 existentes + 18 nuevas + 2 del gate) |
| `node scripts/csp-hashes.js` | todas las páginas al día |
| `git diff --check` | limpio |

Nota de entorno: `test-envios-avisos.js` exige `docs/HARDENING_PLAN.md` ignorado vía `.git/info/exclude`, que solo existe en la Mac. Las corridas se hicieron en una copia en `/tmp` que lo reproduce; en un clon limpio esa prueba falla (LOW, previo a esta fase).

## 13. No ejecutado y motivo

- **Todas las pruebas Playwright** (`e2e/carrito.spec.js` adaptada y `e2e/fase1.spec.js` nueva, 9 casos + 6 rutas históricas): Chromium no se puede instalar aquí. Están escritas pero **sin ejecutar**; pueden necesitar ajustes. Comando: `npm run test:e2e`.
- Suites SQL (`test:persistence`, `test:domain`, `test:commerce`, `test:admin`): requieren PostgreSQL local marcado como desechable.
- Escenarios sin cobertura E2E nueva: retorno de pago aprobado/rechazado (flujo `/gracias/` sin cambios), timeout de 42 s del Asesor.

## 14. Riesgos residuales

- E2E sin ejecutar: el riesgo principal de esta entrega.
- Nombres divergentes backend/vitrina (`Kit De Dientes Realistas` vs `Kit de 32 dientes realistas`): ahora explícitos en un solo archivo; unificar es decisión comercial.
- Las páginas de división aún no tienen carrito ni Asesor (Fase 2).
- `isotipo_gold.svg` pesa 152 KB y se carga en todas las páginas.
- La animación por capas en `/catalogo/` solo corre en tarjetas fuera de pantalla al cargar (las visibles ya aparecen completas).

## 15–17. Estado de Git y trabajos preservados

`git status --short` y `git diff --stat` se adjuntan en la entrega del chat. Ramas verificadas sin cambios: `main` = `aa60a01`, `feature/admin-control-center-v1` = `30c3466`, `fix/critical-commerce-advisor-recovery` = `02c62a4`, `web-2.0/fase-1` = `aa60a01` (sin commit). El repositorio principal no tiene cambios locales.

---

# Fase 1.1 — Remediación de la auditoría independiente (GPT-6.2)

Mismo worktree y rama, sin commit. Esta sección reemplaza los resultados de pruebas de la Fase 1 original. **Las pruebas Playwright siguen sin ejecutarse** (Chromium no se puede descargar en este entorno); están preparadas para la Mac.

## H1 — HTML incompleto del catálogo

1. **Causa raíz:** `fragmentos()` cortaba el asesor en el primer `</div>` después de `id="toast"`, que era el cierre de `div.who`. La tienda quedaba sin `p#toast-msg` ni el cierre de `div#toast`; `toast()` lanzaba al agregar.
2. **Reproducción anterior:** el HTML defectuoso real se conserva en `e2e/fixtures/catalogo-h1-defectuoso.html`.
3. **Archivos:** `index.html` (delimitadores `<!-- vq:compartido NOMBRE -->…<!-- /vq:compartido NOMBRE -->` en NAV, MENU, FOOTER, CARRITO, ASESOR); `scripts/generar-catalogo.js` (`fragmento()`, `verificarBalance()`).
4. **Corrección:** extracción por delimitadores explícitos únicos; el generador rechaza delimitadores ausentes/repetidos y fragmentos con etiquetas desbalanceadas. Catálogo regenerado. No se usó optional chaining para ocultar el error.
5. **Regresión:** `test-catalogo-canonico.js` — contrato DOM completo (todo ID que `app.js` consulta, salvo los propios de la SPA, existe exactamente una vez; IDs únicos; `<body>` balanceado; toast completo). La misma comprobación **falla** con el fixture defectuoso. E2E `fase1.spec.js` «H1 · agregar no lanza pageerror…».
6. **Resultado:** Node: pasa con el HTML nuevo y falla con el defectuoso, como se esperaba. E2E: sin ejecutar.
7. **Riesgo residual:** el verificador de balance es léxico (no un parser HTML completo); suficiente para el marcado propio del sitio.

## H2 — Sincronización del carrito multipágina

1. **Causa raíz:** cada documento escribía `localStorage` desde su mapa en memoria; `cargar()` mezclaba en vez de sustituir.
2. **Reproducción anterior:** secuencia A agrega ValEnd → B agrega ValPulpo → A agrega Endotnissin: ValPulpo desaparecía.
3. **Archivos:** nuevo `assets/js/carrito-nucleo.js` (núcleo sin DOM, almacenamiento inyectado); `assets/js/app.js` (`Carrito` ahora delega al núcleo; listeners `storage` y `pageshow`; `carritoCoincideConSnapshot()` e `irAPagar()` sincronizan antes de decidir).
4. **Corrección:** leer → modificar → escribir en cada mutación; el mapa se sustituye completo; sincronizar repinta badge y drawer sin escribir (sin eco entre pestañas); almacenamiento bloqueado o corrupto no se adopta y el carrito sigue en memoria. Las respuestas del Asesor y los enlaces de pago se comparan contra el carrito compartido, así que un cambio externo los invalida por el mecanismo de snapshot existente. **No hay atomicidad entre pestañas**: `localStorage` no tiene transacciones; la ventana de carrera queda reducida a una sola tarea de JavaScript y el servidor sigue siendo la autoridad al pagar.
5. **Regresión:** `test-carrito-sync.js` (Node, núcleo real, 2–3 documentos con almacenamiento compartido): agregar desde dos documentos, vaciar y reemplazar desde otro, carrito vacío sustituye, bloqueado, corrupto. E2E en `carrito.spec.js`: respuesta del Asesor durante un cambio en otra pestaña, checkout tras vaciado externo, atrás/adelante (BFCache) tras modificar en otra página.
6. **Resultado:** Node 11/11. E2E: sin ejecutar.
7. **Riesgo residual:** carrera de milisegundos entre pestañas en procesos distintos.

## M1 — Conservación de parámetros históricos

1. **Causa raíz:** el redirector leía el hash completo (con su query) como clave y no reenviaba parámetros.
2. **Reproducción anterior:** `/#/catalogo?asesor=1`, `/?ir=catalogo&utm_source=amazon`, `/?ir=catalogo#invalido` fallaban.
3. **Archivos:** `index.html` (redirector en línea, hash CSP regenerado).
4. **Corrección:** query y parámetros del hash se interpretan igual; solo un hash que sea una vista reconocida le gana al `ir`; viajan únicamente `asesor=1` y `utm_source/medium/campaign/term/content` (valores ≤ 100 caracteres, solo caracteres seguros); **la query gana al hash** en conflictos; destinos fijos (sin redirección abierta); `#/gracias` y sus parámetros de pago no se tocan; `replace` sin bucles. El sitemap sigue sin URLs con parámetros.
5. **Regresión:** `test-catalogo-canonico.js` ejecuta el redirector real en `vm` (los tres casos, precedencia, anclas, datos ajenos, inyección, retorno de pago). E2E con atrás/adelante en `fase1.spec.js`.
6. **Resultado:** Node pasa. E2E: sin ejecutar.
7. **Riesgo residual:** parámetros de campaña fuera de la lista (`gclid`, `fbclid`) no viajan; se añaden a `PERMITIDOS` si se deciden.

## M2 — Divergencia de cantidades

1. **Causa raíz:** el carrito topaba en 200 por línea, pero `itemsValidos()` recortaba a 99 en silencio y `agregar()` también recortaba a 99 por llamada.
2. **Reproducción anterior:** una acción del Asesor con 150 unidades quedaba en 99 sin aviso.
3. **Archivos:** `carrito-nucleo.js`; `app.js` (`itemsValidos`, `actualizar_carrito`, clic de la rejilla y del drawer, nuevo `avisoTope()`).
4. **Corrección:** el límite de línea es el del servidor (`CANTIDAD_MAXIMA_POR_LINEA` = 200). El 1–99 del selector es un límite por operación, aplicado solo en la interfaz. Cantidades del Asesor fuera de rango se descartan (no se recortan) y el reemplazo que excede el tope se rechaza entero. Toda mutación devuelve lo aplicado; si el tope recortó, el toast lo dice en lugar de «Agregué». El tope de protección no se presenta como disponibilidad.
5. **Regresión:** `test-carrito-sync.js`: frontera 98, 99, 100, 199, 200, 201 (agregar y fijar), recorte informado (150 + 60 → 200, aplicada 50), reemplazo de 201 rechazado, cantidades no enteras, alineación con `quote-engine.js` (201 rechazado por tope; 200 no viola el tope).
6. **Resultado:** pasa.
7. **Riesgo residual:** con stock real menor, el rechazo llega al cotizar/pagar, como antes.

## M3 — Umbral comercial duplicado

1. **Causa raíz:** `CFG.envioGratisDesde: 100000` y `costoEnvio: 15000` eran literales en `app.js`.
2. **Reproducción anterior:** inspección de `app.js` frente a `catalogo-datos.js`.
3. **Archivos:** `app.js` (CFG toma `ENVIO_GRATIS_DESDE` y `COSTO_ENVIO` del módulo generado), `quote-engine.js` (export aditivo `COSTO_ENVIO_CENTAVOS`), generador, `test-envios-avisos.js`.
4. **Corrección:** una sola fuente: `quote-engine.js` → catálogo generado → carrito. La prueba de los «cinco lugares» pasó de leer un literal a comprobar el cableado y que el valor generado coincida con el motor.
5. **Regresión:** `test-envios-avisos.js` (umbral), `test-catalogo-canonico.js` (tope y umbral generados = motor).
6. **Resultado:** pasa.
7. **Riesgo residual y detección:** los valores generados son los **predeterminados del código**. Render puede sobrescribirlos con `ENVIO_GRATIS_DESDE_CENTAVOS`, `COSTO_ENVIO_CENTAVOS` o `CANTIDAD_MAXIMA_POR_LINEA`. El generador ahora **avisa** si esas variables están en el entorno al generar. Antes de desplegar: comparar las variables de Render con los valores del código; si difieren, cambiar el código (no la variable) y regenerar. No se consultó Render en esta fase.

## M4 — Independencia completa del comercio frente al 3D

1. **Causa raíz:** el preloader de la portada esperaba a `primeraFigura()`; una descarga 3D lenta o colgada lo retenía, y una excepción al iniciar no estaba contenida.
2. **Reproducción anterior:** razonamiento sobre `arrancar()` (sin plazo) e `iniciarEscena()` (sin `try`).
3. **Archivos:** `app.js` (`arrancar()`, `iniciarEscena()`, `PLAZO_ESCENA_MS = 8000`).
4. **Corrección:** entrar es idempotente y tiene plazo: a los 8 s la portada entra sin figura; si la figura llega después, `navegar()` la dibuja en la ruta vigente; excepciones de `init()` y `primeraFigura()` se contienen y la escena queda inerte. Se conservan los `modulepreload` de la portada (su ruta inicial siempre muestra figura) porque ya no bloquean nada: `app.js` no importa la escena de forma estática. La escena y la animación por capas siguen intactas cuando los recursos llegan.
5. **Regresión:** E2E `fase1.spec.js`: three.js tarda 15 s, three.js nunca responde, `.glb` pendiente con cambio de ruta (más los casos previos de WebGL desactivado, three.js rechazado y `.glb` 404).
6. **Resultado:** sin ejecutar (requiere Chromium).
7. **Riesgo residual:** con red muy lenta, el visitante puede ver la portada sin figura hasta 8 s antes de que aparezca.

## 8. Reproducibilidad y pagos

- `test-envios-avisos.js` ya no depende de `.git/info/exclude`: la regla que mantiene local `docs/HARDENING_PLAN.md` está en `.gitignore` versionado y la prueba exige que la regla venga de ahí y que el archivo no esté versionado. **Verificado en un clon limpio** (copia sin el archivo ni exclusiones locales).
- E2E de retorno de pago en `fase1.spec.js` con `/api/pedido` simulado: aprobado con verificación (vacía), rechazado, no verificable (404), pendiente y URL manipulada (dice aprobado, el servidor rechaza: no vacía). Doble checkout y error con reintento siguen cubiertos por `carrito.spec.js` («Dual-button checkout…», «Mutación con checkout en vuelo…»). Fallo de red del Asesor en `fase1.spec.js`. **No añadido:** fallo de red puro de `/api/pago` con reintento.
- El harness bloquea en el navegador todo host que no sea el sitio local o el backend simulado; el backend corre con proveedor de IA local, envíos por tabla y avisos silenciados; `/api/pago` y `/api/pedido` se responden en el navegador.

## Resultados (Fase 1.1)

| Comprobación | Resultado |
| --- | --- |
| `npm test` en clon limpio | 489 ✓ / 0 ✗ (453 previas + 23 catálogo + 11 carrito + 2 líneas del gate) |
| `npm run catalogo:check` | al día |
| `node scripts/csp-hashes.js` | todas las páginas al día |
| `git diff --check` | limpio |
| Playwright (`npm run test:e2e`) | **no ejecutado**: 17 casos nuevos/ajustados en `fase1.spec.js` (más 6 rutas históricas parametrizadas) y 3 en `carrito.spec.js` |

Pruebas existentes ajustadas sin perder cobertura (comprobaciones de literal → comprobación de comportamiento o del nuevo cableado): `test-phase-1-5.js` (redirector con `replace`), `test-asesor-mostrador.js` (reemplazo con lista vacía), `test-envios-avisos.js` (umbral y plan local).

Fase **no cerrada**: requiere la ejecución real de Playwright y la revisión independiente.
