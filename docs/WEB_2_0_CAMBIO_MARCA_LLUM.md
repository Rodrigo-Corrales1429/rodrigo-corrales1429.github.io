# Cambio oficial de identidad: Valquiria Lux → Valquiria Llum

Rama `web-2.0/fase-1`, HEAD `aa60a01`, sin commit. 28-nov-2026. Pendiente de revisión de GPT-6.2 y autorización del propietario.

## Decisión oficial

Por decisión del propietario, la división antes denominada **Valquiria Lux** se llama oficialmente **Valquiria Llum**. *Llum* significa «luz» en catalán y rinde homenaje a Barcelona, a Cataluña y a los recuerdos familiares del fundador. Solo el nombre está en catalán; el resto del contenido sigue en español. No se añadieron eslóganes, traducciones ni afirmaciones comerciales nuevas. Las decisiones congeladas D-01 a D-23 no cambian; esta decisión de marca debe registrarse después en el documento de cierre técnico de Fase 1.

## Respaldo previo

`/Users/rod1429/Downloads/Valquiria-respaldo-pre-llum/`: HEAD, `git status` (51 entradas), `diff-vs-HEAD.patch`, `worktree.tgz` y los SHA-256 de los 148 archivos, con manifiesto `SHA256.txt` (5/5 verificados).

## Migración de rutas

| URL | Comportamiento |
| --- | --- |
| `/llum/` | Página canónica e indexable de la división (`canonical`, `og:url`, hreflang, JSON-LD y breadcrumbs en `/llum/`) |
| `/lux/` | Enlace histórico: `noindex,follow` y canonical a `/llum/`. Redirige con JavaScript (`location.replace`) conservando solo `asesor=1` y `utm_*`; sin JavaScript, `meta refresh` dentro de `<noscript>`. **No es un 301**: GitHub Pages no permite redirecciones HTTP |
| `/#/lux`, `/#/llum`, `/#/lux?utm_*` | El redirector de la portada lleva a `/llum/` y conserva los parámetros permitidos |
| `/?ir=llum#/llum`, `#/lux` dentro de la SPA | La vista de la división sigue funcionando; `/lux` y `/llum` son alias de la misma vista |
| Acciones del Asesor con ruta `/lux` | Fuera de la SPA van a `/llum/` (`URL_LIMPIA`) |

Sin redirección abierta: los destinos son fijos. Sin bucle: `/llum/` nunca redirige.

## SEO

- Sitemap: `/lux/` sustituida por `/llum/`.
- Títulos, Open Graph, Twitter, JSON-LD (portada y división) y breadcrumbs con «Valquiria Llum».
- Una sola página indexable por división.

## Asesor

- `conocimiento.js`: `titulo: "Valquiria Llum"`, `nombre_anterior: "Valquiria Lux"`. Alias que resuelven a la división: `llum`, `valquiria llum`, `lux`, `valquiria lux`.
- La **clave técnica `lux` se conserva** en los contratos de herramientas y de leads.
- `gemini-tools.js` y el prompt de `server.js` describen la división como Valquiria Llum. Una sola mención explica que antes se llamaba Lux.
- Verificado: «Valquiria Llum», «llum», «Valquiria Lux» y «lux» devuelven la ficha de Valquiria Llum con la clave `lux`.

## Archivos modificados (21, más `llum/index.html` nuevo)

- **Páginas:** `index.html` (navegación, menú móvil, pie, tarjeta del hub, vista de la división, JSON-LD, redirector), `llum/index.html` (nuevo, derivado de la página anterior), `lux/index.html` (enlace histórico), `dental/`, `ia/`, `3d/`, `pack/`, `gracias/index.html` (navegación y pie), `catalogo/index.html` (regenerado desde los fragmentos compartidos), `sitemap.xml`.
- **Código:** `assets/js/app.js` (rutas y alias), `assets/js/division-config.js` (ruta y título), `assets/js/figuras.js` (un comentario), `conocimiento.js`, `gemini-tools.js`, `server.js` (prompt, log y rutas conocidas de `/api/evento`), `scripts/csp-hashes.js` (nueva página).
- **Pruebas:** `test-catalogo-canonico.js` (+4 pruebas de Llum), `test-phase-1-5.js`, `test-asesor-mostrador.js`, `test-seguridad.js`, `e2e/harness.js` (sirve `/llum/` y `/lux/`).

**Sin cambios**, verificados por hash: `carrito-nucleo.js`, `checkout-intento.js`, `revision-local.js`, `productos.json`, migraciones 001/002. Tampoco se tocaron el resto de divisiones, precios ni informes anteriores.

## Resultados

| Comprobación | Resultado |
| --- | --- |
| `npm test` (copia limpia, sin `.env`) | **520 ✓ / 0 ✗** (516 previas + 4 de Llum) |
| `npm run catalogo:check` | al día |
| `npm run catalogo:paridad` | exit 0 |
| `node scripts/csp-hashes.js` | todas las páginas firmadas, incluidas `llum/` y `lux/` |
| `git diff --check HEAD` | limpio |
| Chromium / WebKit, build Jekyll, `verificar-publicacion` sobre el artefacto | **No ejecutados**: este entorno no tiene navegadores ni Jekyll. Hay que correrlos en la Mac antes del commit |

## Referencias a «Lux» conservadas, con justificación

- **Clave técnica `lux`** en `conocimiento.js`, `gemini-tools.js`, `division-config.js` (`lux:`), `data-division="lux"` en `llum/index.html`, la vista `v-lux` y `DIVISIONES.lux` en las pruebas: contratos de herramientas, leads y del motor de divisiones. Cambiarlos rompería compatibilidad.
- **`LUX_MODEL`, `LUX_*` y `assets/valquiria-lux-web.glb`** en `figuras.js` y `division-config.js`: nombres técnicos de constantes y del archivo del modelo 3D. Renombrar el recurso invalidaría cachés sin beneficio.
- **Alias históricos:** `'/lux'` en `RUTAS`/`URL_LIMPIA`, `'#/lux'` en el redirector, `"/lux/"` en `RUTAS_CONOCIDAS` de `server.js` y `lux/index.html`: compatibilidad con enlaces existentes.
- **Menciones de nombre anterior:** `nombre_anterior`, alias `lux`/`valquiria lux` del Asesor, «(antes Valquiria Lux)» en el prompt y en dos comentarios: necesarias para que el Asesor reconozca la denominación histórica.
- **Documentos y fixtures históricos** sin modificar: `MODELO.md`, `MODELOS_3D_REPORTE.md`, `PHASE_1_5_ARCHITECTURE.md`, `SEO_PLAN.md`, `SEO_AUDIT_PHASE1.md`, `docs/WEB_2_0_FASE_*.md`, `e2e/fixtures/catalogo-h1-defectuoso.html`.

No queda ningún «Lux» visible como nombre vigente en navegación, páginas, catálogo ni JSON-LD (lo comprueba una prueba).

## Recursos gráficos

No hay logotipos ni SVG con el texto «Lux». Las imágenes Open Graph (`og-valquiria.jpg/.png`) son corporativas, no de la división. **Pendiente:** revisar visualmente si el modelo `valquiria-lux-web.glb` o alguna imagen rasterizada contiene la palabra «Lux». No se creó ni modificó ningún recurso de marca.

## Estado Git

58 entradas en `git status`; `git diff --stat HEAD`: 38 archivos rastreados, +1638 / −1081, más los archivos sin seguimiento acumulados (incluido `llum/`). Sin commit, push ni despliegue.
