# Valquiria Web 2.0 — Cierre técnico de Fase 1

Rama `web-2.0/fase-1`, HEAD `aa60a01`, sin commit. 28-nov-2026.

## Dictamen

- **GPT-6.2 y Claude (Fase 1.6):** aprobada para cierre técnico con condiciones de lanzamiento.
- **Gate de aceptación local.** LLUM-01 y LLUM-02 corregidos y verificados en Chromium y WebKit. El árbol queda listo para el commit local de cierre de Fase 1, sujeto a autorización explícita del propietario. Siguen vigentes los pendientes obligatorios de lanzamiento.

## Arquitectura comercial consolidada

- `/catalogo/` es la tienda canónica e indexable. Se genera de forma determinista desde `productos.json` (`scripts/generar-catalogo.js`, gate `catalogo:check`, paridad `catalogo:paridad`).
- Un solo `app.js` para todas las páginas: un carrito, un checkout y un Asesor.
- La escena 3D se carga de forma dinámica y nunca bloquea la compra (plazo de 8 s, contención de fallos de WebGL, three.js, Draco y `.glb`).
- Carrito compartido entre pestañas: `carrito-nucleo.js` con Web Locks y testigo de revisión en IndexedDB (`revision-local.js`).
- Intentos de checkout (`checkout-intento.js`): `preparado` → `posible` → `listo`/`incierto` → `terminal`. Solo se cierra con confirmación ligada a la identidad del intento.
- Rutas históricas (`#/…`, `?ir=…`) con conservación de `asesor=1` y `utm_*`, sin redirecciones abiertas.

## Resumen de fases

| Fase | Resultado |
| --- | --- |
| 1 | Tienda canónica, catálogo de fuente única, comercio sin dependencia de WebGL |
| 1.1 | H1 (HTML incompleto), H2 (sincronización del carrito), M1–M4 |
| 1.3 / 1.4 | Idempotencia de checkout y conciliación de pagos; la auditoría 1.4 encontró F1–F6 |
| 1.5 | Corrección de F1–F6 por Codex |
| 1.6 | Auditoría focalizada: F1–F6 corregidos; G1 y G2 registrados; aprobada para cierre con condiciones |
| Marca | Valquiria Lux → **Valquiria Llum** |

**F1–F6 corregidos:**
- F1: un intento preparado y nunca enviado ya no bloquea otra compra.
- F2: `sin_operacion` ya no cierra un intento ambiguo.
- F3: el ABA v1/v2 ya no concilia.
- F4: la corrupción o pérdida de v2 ya no resucita productos.
- F5: un registro de intentos corrupto se diagnostica y tiene salida segura.
- F6: 7/7 mutaciones Node detectadas por las pruebas (reproducido por Claude).

## Identidad Valquiria Llum

- Decisión oficial del propietario: *Llum* («luz» en catalán) en homenaje a Barcelona, a Cataluña y a la familia del fundador. Solo el nombre va en catalán.
- Ruta canónica `/llum/`. `/lux/` queda como enlace histórico `noindex` con canonical a `/llum/` y redirección del lado del cliente (no es un 301).
- **La clave técnica `lux` se conserva** en herramientas del Asesor, leads, `division-config`, `data-division` y el modelo `valquiria-lux-web.glb`.
- Inspección visual del modelo: la textura base (2048×2048) es un atlas sin la palabra «Lux». Solo los **nombres internos** de las texturas (`valquiria+lux+3d_*.jpg`) la contienen, y no son visibles para el usuario. No requiere cambiar recursos gráficos.
- Detalle completo: `docs/WEB_2_0_CAMBIO_MARCA_LLUM.md`.

## Resultados del gate anterior a la remediación

| Comprobación | Quién | Resultado |
| --- | --- | --- |
| `npm test` en copia aislada y sin `.env` | Claude y Codex | **520 aprobadas**, exit 0 |
| `catalogo:check`, `catalogo:paridad` local | Claude y Codex | exit 0 / exit 0 |
| CSP (`scripts/csp-hashes.js`) | Claude y Codex | Hashes válidos en las páginas con CSP, incluidas `/llum/` y `/lux/` |
| `git diff --check HEAD` y lista de candidatos | Codex | Exit 0. Coinciden los 61 archivos previstos, sin cambios en el índice |
| Gitleaks 8.30.1 sobre los 61 candidatos, con redacción completa | Codex | 0 hallazgos, exit 0 |
| 2 × 150 escenarios Chromium/WebKit (antes de Llum) | Evidencia verificada (Codex, Fase 1.5) | 150/150 en ambas corridas |
| SQL commerce 40/40, persistencia, dominio | Evidencia verificada (Codex) | exit 0 |
| Suite Chromium y WebKit en el árbol Llum, dos workers | Codex | **172/172**, 86 por motor. Incluye los 150 escenarios previos y 11 nuevos de Llum por motor. Exit 0 en 192,52 s |
| Build Jekyll 3.10.0 y `scripts/verificar-publicacion.js` | Codex | Ambos exit 0. **62 archivos públicos**. Cero archivos prohibidos y cero requeridos ausentes |
| Rutas, indexabilidad y navegación sin JavaScript sobre el artefacto | Codex | `/llum/` HTTP 200, canonical e `index,follow`. `/lux/` HTTP 200, canonical a `/llum/`, `noindex,follow` y redirección en navegador con y sin JavaScript. El sitemap sólo incluye `/llum/` |
| UTM Unicode en `/lux/` | Codex | Bloqueo reproducido en ambos motores. `México Centro` se transforma en `Mxico Centro` |
| Asesor desde `/catalogo/` con backend real y Gemini sintético | Codex | Conocimiento devuelve Valquiria Llum, clave `lux`. La respuesta HTTP 200 trae `acciones: []` y no aparece un enlace. La prueba aislada que suministra la acción `ir` con ruta `/lux` sí permite hacer clic y llega a `/llum/` en ambos motores |
| Capturas de Llum desde el artefacto Jekyll | Codex | Chromium y WebKit, escritorio 1440 × 1000 y móvil 375 × 920. GLB HTTP 200, escena renderizada y sin violaciones CSP ni errores de página observados. En móvil se inspeccionó también la lámpara completa tras desplazar la página |

## Reproducción anterior a la remediación

1. En `/lux/?utm_source=M%C3%A9xico%20Centro&asesor=1`, el filtro ASCII de `lux/index.html` elimina la `é`. El destino observado es `/llum/?asesor=1&utm_source=Mxico%20Centro`. El alias `/#/lux` conserva `México Centro` y ambos descartan parámetros ajenos. Esto distingue la pérdida de Unicode de la política de parámetros permitidos.
2. Al pedir «Llévame a la página de Valquiria Llum, antes Valquiria Lux», el backend despacha `consultar_division`, obtiene la ficha con `clave: lux` y devuelve texto sin acción de navegación. El renderizador del chat muestra el Markdown de enlace como texto y el cliente permanece en `/catalogo/`. Se verificó por separado que la acción estructurada existente funciona al suministrarla como respuesta sintética al navegador.

El gate anterior se ejecutó sobre el árbol de marca y quedó archivado. Con autorización del propietario se verificó un respaldo privado de 150 archivos Git antes de editar, con una huella SHA-256 por archivo y del ZIP. Se repitió el mismo sondeo en Chromium y WebKit sobre artefactos Jekyll de antes y después, con conexiones limitadas a loopback, proveedores sintéticos y sin archivos `.env`.

## Correcciones de la remediación

| Defecto | Causa raíz y corrección | Resultado en Chromium y WebKit |
| --- | --- | --- |
| LLUM-01 | El alias usaba un filtro ASCII. `lux/index.html` usa la misma política Unicode de la portada: NFC, 100 puntos de código tras filtrar y lista fija de parámetros. El script sigue embebido y se actualizó su hash CSP. | `/lux/?utm_source=M%C3%A9xico%20Centro&asesor=1` llega a `/llum/?asesor=1&utm_source=M%C3%A9xico%20Centro`. Se verificaron Cataluña, Barcelona, Unicode compuesto y descompuesto, marcas y números, duplicados y parámetros ajenos. El punto medio de «Il·luminació» se filtra según la política de portada y se conserva la tilde de «Illuminació». Sin JavaScript se abre `/llum/` mediante el destino fijo del HTML y la query se omite. |
| LLUM-02 | El backend empaquetaba la ficha como conocimiento sin vincular una solicitud explícita con una acción. `conocimiento.js` resuelve el nombre o alias completo en una lista interna. `server.js` reutiliza una ficha verificada de `consultar_division` o consulta esa herramienta si Gemini omite la llamada. De ahí toma el nombre y devuelve la acción `ir` con ruta autorizada. | La frase original pasó de `acciones: []` a una acción `ir` con ruta `/llum`. El enlace existente dirige a `/llum/` al pulsarlo en `/catalogo/`. La ficha y la página conservan la clave `lux`. El hilo vuelve al abrir el Asesor en la misma pestaña. |

Las pruebas permanentes verifican que una consulta informativa, una división inexistente, una URL externa o una ruta manipulada se queden sin acción de navegación. También comprueban los destinos de Dental, 3D, Pack e IA. La prueba real usa Gemini sintético, la herramienta y el backend del repositorio. La acción llega al navegador desde el backend. La lista de rutas y el clic explícito respetan las fronteras de herramientas y las decisiones D-01 a D-23. Los cambios de esta remediación se concentran en navegación, sus pruebas y la documentación.

## Resultados de la remediación

| Comprobación ejecutada | Resultado |
| --- | --- |
| `npm test` | **522 aprobadas**, las 520 de base y dos regresiones nuevas. La prueba de carrito vacío sigue comprobando el empaquetado y la aplicación de `carrito_set`. Su localizador de código admite ahora la función asíncrona. |
| `npm run test:e2e -- --project=chromium --project=webkit --workers=2 --reporter=line,html` | **212/212**, 106 por motor. Incluye los 172 casos previos y 40 nuevos. Cero fallos u omisiones. |
| E2E focal `--grep 'LLUM-0'` y reproducción original | **40/40**. La reproducción original contra Pages y el backend real confirma los dos cambios de comportamiento en ambos motores. |
| `npm run catalogo:check`, `npm run catalogo:paridad`, `npm run csp` | Exit 0 en cada comando. La paridad usa la configuración local predeterminada. Los hashes en línea de `/lux/` y `/llum/` son válidos. |
| `jekyll build`, `node scripts/verificar-publicacion.js <artefacto>` | Exit 0 en ambos comandos. **62 archivos públicos**, cero prohibidos y cero faltantes. El único archivo público que cambia respecto al respaldo es `lux/index.html`. |
| Indexabilidad del artefacto | `/llum/` devuelve HTTP 200 e `index,follow`, y es la única URL de la división en el sitemap. `/lux/` devuelve HTTP 200, declara `noindex,follow`, apunta al canonical `/llum/` y redirige con y sin JavaScript. |
| Capturas de Llum | Chromium y WebKit, escritorio 1440 × 1000 y móvil 375 × 920. GLB HTTP 200 y escena 3D renderizada. Las capturas de móvil con desplazamiento muestran la lámpara completa. |
| `git diff --check HEAD` y Gitleaks 8.30.1 con `--redact=100` | Exit 0 en ambos. 61 candidatos y 0 hallazgos. Índice vacío y referencias protegidas verificadas contra el respaldo. |

## Pendientes obligatorios de lanzamiento

- **G1:** permisos incompatibles de checkout (dos intentos `posible` para el mismo carrito). Debe corregirse antes de ampliar las funciones transaccionales del Asesor.
- **G2:** pérdida selectiva del testigo IndexedDB.
- **F7:** transición de clientes v1/v2 y rollback con intentos activos.
- **F8:** PostgreSQL operativo para el checkout productivo (idempotencia durable).
- Paridad efectiva de configuración con Render.
- Procedimiento de conciliación operativa de pagos ambiguos.
- BFCache real en WebKit.

Estos pendientes no impiden preservar localmente la Fase 1. Sí impiden habilitar el nuevo checkout productivo.

## Referencias protegidas

| Referencia | SHA-1 verificado antes y después |
| --- | --- |
| `refs/heads/web-2.0/fase-1` (HEAD) | `aa60a01321345a53864c604850c71aabc19fb652` |
| `refs/heads/main` | `aa60a01321345a53864c604850c71aabc19fb652` |
| `refs/heads/feature/admin-control-center-v1` | `30c3466ad86ac7380e5414c9df0053c64d9db5ba` |
| `refs/heads/fix/critical-commerce-advisor-recovery` | `02c62a4c095738c2f62311952a952a67d51b93a6` |

## Evidencias privadas (fuera del repositorio)
- `/Users/rod1429/Downloads/Valquiria-Fase-1.4-auditoria/`
- `/Users/rod1429/Downloads/Valquiria-Fase-1.5-evidencia.oN5FCqr3/` (Codex)
- `/Users/rod1429/Downloads/Valquiria-Fase-1.6-auditoria/`
- `/Users/rod1429/Downloads/Valquiria-respaldo-pre-llum/`
- `/Users/rod1429/Downloads/Valquiria-Fase-1-cierre-evidencia/` (preparación y validación de Claude, con manifiesto SHA-256)
- `/Users/rod1429/Downloads/Valquiria-Fase-1-gate-final.ZnOgI0NI/` (gate final de la Mac, con reporte Playwright, capturas, sondeos, artefacto Pages, 61 candidatos y sus SHA-256)
- `/Users/rod1429/Downloads/Valquiria-Fase-1-remediacion.OpImlLMq/` (respaldo previo verificado y remediación). Los JSON de `reproducciones/` registran los sondeos antes y después. `playwright/index.html` conserva el reporte, `publicacion.zip` el artefacto y `capturas/` las imágenes de escritorio y móvil con la lámpara 3D. `SHA256-evidencia.txt` contiene la huella de cada archivo de evidencia.

## Propuesta de commit

La lista definitiva conserva los mismos 61 candidatos del gate anterior: 38 modificados y 23 nuevos. En la carpeta privada de remediación, `candidatos-definitivos.txt` recoge la lista, `SHA256-candidatos.txt` las huellas del árbol final y `archivos-editados-remediacion.txt` el alcance de esta intervención. Los respaldos y evidencias quedan fuera del repositorio. GitHub Pages excluye `docs`, `scripts`, `e2e`, las pruebas, el backend y `productos.json` según `_config.yml`. El commit local requiere autorización explícita del propietario.

Mensaje propuesto:

```
feat(web-2.0): close phase 1 canonical commerce and rename Lux to Llum

- /catalogo/ canonical store generated from productos.json (check/parity gates)
- shared cart (Web Locks + IndexedDB revision witness) and checkout intent
  state machine; F1–F6 remediated with regression and mutation coverage
- commerce independent of WebGL/three.js/Draco/GLB
- historical routes with allowlisted params, no open redirects
- Valquiria Llum: canonical /llum/, /lux/ kept as noindex client redirect,
  technical key `lux` preserved
- launch gates pending: G1, G2, F7, F8, Render parity, ambiguous payments,
  WebKit BFCache
```
