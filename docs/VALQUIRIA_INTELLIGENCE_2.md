# Valquiria Intelligence 2.0 · candidata local

Base publicada `42d4897`. Rama `codex/valquiria-intelligence-2`. El alcance de esta candidata es corregir el diálogo comercial del Asesor y ampliar las consultas respaldadas por servicios actuales. No se requiere una migración de datos.

## Diagnóstico

Se reprodujeron los dos turnos exactos del encargo. Ambos devolvían el mismo bloque de presentación seguido por la oferta de una propuesta visual. El navegador enviaba el texto anterior a `/api/chat`. El servidor conservaba la segunda pregunta como Valquiria Web y `resto` quedaba vacío en ambos turnos. Esa condición daba lugar a un retorno inmediato anterior a Gemini y al verificador generativo. En la rama de Valquiria Web faltaba extraer el presupuesto, el patrón de listado omitía «tienes» y el texto de propuesta se añadía en todos los caminos. La fuente comercial ya contenía los importes y su calendario.

La ruta corregida conserva el contrato de la API. Al identificar una consulta Web, separa las demás solicitudes y extrae de los turnos del cliente presupuesto y moneda, giro, alcance, paquete y la referencia reciente a IA. Trabaja sobre los últimos 16 turnos del cliente y reconstruye esos campos tras recargar la pestaña mediante el historial de sesión existente. Los precios, fechas y saldos de la respuesta se calculan de nuevo contra `services/valquiria-web.js`. Sólo se aceptan hechos monetarios del servicio. Una solicitud sobre otro dominio o sobre otro proyecto deja de arrastrar el presupuesto Web según el tipo de transición.

## Arquitectura y fuentes

| Ruta | Fuente y ejecución |
| --- | --- |
| Valquiria Web | `services/valquiria-web.js` decide precios, promoción, capacidad y condiciones. El Asesor consulta, filtra y compara, y calcula saldo en centavos. Expresa la tarifa base de Enterprise como «desde». |
| Pack e IA | `conocimiento.js` aporta capacidades. Las orientaciones directas reutilizan esas fichas. Pack distingue piezas por empaque del número de empaques del tiraje, y consulta el estimador existente para un rango. |
| Dental | `catalog.js` y `productos.json` aportan fichas y compatibilidad documentada. Para un tipodonto sin modelo se pide marca y modelo. El motor de cotización calcula el carrito. Cuando la consulta de catálogo carece de coincidencia, no envía tarjetas de relleno. |
| Valquiria Inc., 3D, Llum y consultas técnicas | Conservan el conocimiento institucional, las herramientas existentes y la composición de Gemini. Las estimaciones 3D siguen saliendo del motor existente y su importe se valida antes de responder. |
| Intenciones combinadas | La rama Web responde con su fuente. Gemini conserva las otras solicitudes, ejecuta las herramientas permitidas y pasa por el verificador. Si Gemini falla, se entrega la parte Web y se identifica que la otra quedó pendiente. |
| Datos y pago | El rol, TLS y servicios SQL conservan su autoridad. La API transmite la pausa vigente del mismo control que usa el checkout. El Asesor mantiene cotización y carrito y filtra promesas y botones de crear pago cuando conoce la pausa. Un enlace existente sigue sujeto al control de su intento original. |

Los importes y las fechas verificables permanecen fuera de la decisión del modelo. Los casos informativos resueltos mediante fuentes deterministas no consumen Gemini. La personalización generativa sigue disponible en la ruta existente, con su límite de llamadas y minimización de datos. La candidata no introduce nuevos almacenes de PII, roles ni cambios de proveedor.

El cambio trabaja dentro de D-01 y D-02 para mantener la misma voz y conservar ramas independientes. D-03, D-04 y D-18 rigen mutaciones, hechos monetarios y promociones. D-06 limita búsquedas ordinarias a fichas pertinentes, con el listado explícito existente disponible. D-09, D-10 y D-13 guían contexto acotado, ruta directa y degradación. D-12, D-15 y D-19 se aplican a privacidad, procedencia y consentimiento. Las decisiones congeladas y las fases posteriores permanecen regidas por la especificación v1.3.

## Evaluación

`npm run test:intelligence` ejecuta 139 conversaciones sintéticas con fechas e importes fijados. Para el antes y después se cargó el mismo corpus contra los tres archivos originales de la ruta Web en `42d4897`. El estado de cada conversación se empieza desde cero. Las comprobaciones de rutas consultivas nuevas miden el resultado de esas rutas específicas. La base mantiene todavía su ruta general de Gemini, que el comparador de funciones puras no evalúa.

| Medida | Base publicada | Candidata |
| --- | ---: | ---: |
| Conversaciones que satisfacen todas sus comprobaciones | 18/139 | 139/139 |
| Respuestas idénticas en turnos consecutivos de la misma conversación | 4 | 0 |
| p50 del cálculo por turno en una ejecución local | 0.008 ms | 0.014 ms |
| p95 del cálculo por turno en la misma ejecución | 0.076 ms | 0.346 ms |

Las dimensiones automatizadas son relevancia, resolución, retención contextual, precisión factual, recomendación, cálculo, uso de herramientas, seguridad y utilidad. Detectar repetición por igualdad exacta no mide naturalidad semántica. La comparación cualitativa revisó el diálogo real y las secuencias de ejemplo. Falta una evaluación humana independiente y una muestra autorizada con Gemini real.

Los tests de API y navegador ejercitan el backend normal con Gemini simulado, además de PostgreSQL 18 marcado como desechable para persistencia. El modelo simulado emite llamadas o redacciones sintéticas. Los resultados provienen del motor real de catálogo, cotización, envío o Pack y del verificador, según el caso. No representan la calidad del modelo real ni la latencia de Render.

### Reproducción local

```bash
npm test
npm run test:intelligence
npx --no-install playwright test e2e/intelligence-2.spec.js e2e/valquiria-web.spec.js e2e/carrito.spec.js
```

Para comparar con la base, extraer con `git archive` la carpeta `services` y `assets/js/valquiria-web-contexto.js` de `42d4897` en un directorio temporal y pasar ese directorio a `node scripts/evaluar-intelligence-2.js --base`. Para incluir la prueba del formulario, utilizar `VQ_WEB_TEST_DATABASE` con la base loopback `valquiria_test`, marcada como desechable en `db/test-target.js` y migrada con `NODE_ENV=test` y `TEST_DATABASE_URL`. La suite PostgreSQL se ejecuta con `npm run test:commerce` contra la misma clase de base aislada.

El recorrido combinado aprobó 40 casos de Chromium, incluida la persistencia real del formulario, y un test agotó el tiempo de la ejecución conjunta. El test de intención mixta y caída de red pasó al reejecutarlo junto a cuatro pruebas finales. También pasaron las 15 pruebas `LLUM-02`, que preservan navegación a las divisiones. `npm test` terminó con salida 0 sobre la candidata final. Se verificaron 41 casos de integración de comercio en PostgreSQL 18 desechable.

### Latencia y consumo

La matriz mide percentiles p50 y p95 de 167 turnos con `performance.now()`. La prueba HTTP obtuvo p50 de 1.07 ms y p95 de 2.90 ms en 20 turnos Web sobre loopback. La conversación real y sus seguimientos emitieron cero solicitudes a Gemini. Las rutas que utilizan Gemini conservan el presupuesto existente. Una secuencia mixta de pruebas emitió 16 solicitudes al proveedor local con 638,965 bytes de entrada. Es el cuerpo de tráfico sintético, sin equivalencia directa con tokens facturados.

Como referencia de costo estándar por millón de tokens de texto, Gemini 2.5 Flash publica USD 0.30 de entrada y USD 2.50 de salida, incluyendo razonamiento en la salida. Un ejemplo de 2,000 tokens de entrada y 500 de salida o razonamiento equivale a USD 0.00185. El costo real depende de los tokens y llamadas totales, y queda pendiente de una muestra autorizada. [Tarifas oficiales de Gemini](https://ai.google.dev/gemini-api/docs/pricing#gemini-2.5-flash)

### Conversaciones de ejemplo durante la campaña

**Valquiria Web**

1. «Tengo 10k para invertir en una página web». El Asesor muestra Express, Professional, Business y Corporate dentro del presupuesto. Pregunta por el negocio y el objetivo.
2. «¿Qué paquetes tienes?». Muestra los cinco e indica que Enterprise supera el presupuesto por partir de $45,000 MXN.
3. «Tengo una clínica dental». Sugiere Professional para presentar tratamientos, ubicación y solicitudes de cita.
4. «¿Cuál me recomiendas y cuánto me costaría?». Professional cuesta $3,500 MXN durante la campaña.
5. «¿Incluye inteligencia artificial?». Professional no incluye asistente. Corporate lo incluye por $8,000 MXN, con condiciones de servicios externos.
6. «¿Y cuánto me sobraría?». $6,500 MXN con Professional o $2,000 MXN con Corporate sobre el mismo presupuesto.

**Pack**

1. «Tengo un negocio de repostería». El Asesor pregunta por el proyecto.
2. «Necesito empaques personalizados para 12 minibundts». Propone evaluar 12 cavidades y pide dimensiones y tiraje de empaques.
3. «¿Me pueden ayudar?». Conserva las 12 piezas por empaque y pide las medidas de cada minibundt.
4. «¿Cuál sería el proceso?». Explica distribución, base y tapa, prototipo y costo único del molde. Un rango requiere las medidas y el tiraje de empaques.

**Dental**

1. «Quiero un kit de endodoncia». La herramienta existente arma la cotización y confirma el carrito.
2. «¿Es compatible con mi tipodonto?». Identifica la variante documentada para Nissin y solicita marca y modelo.
3. «¿Qué incluye?». Recupera la ficha del kit consultado y señala el nervio sintético y la anatomía interna. Si el cliente necesita un número exacto de piezas, ofrece confirmar la presentación.
4. «Necesito dos kits». El nuevo estado confirmado contiene dos unidades. Si pide pagar, se informa la pausa vigente y se conserva el carrito.

**IA**

1. «Quiero automatizar mi negocio con inteligencia artificial». Ofrece agenda y atención o clasificación y reportes según el cuello de botella.
2. «Tengo una empresa pequeña». Sugiere probar un proceso y medir el resultado antes de ampliar.
3. «¿Qué soluciones me convienen?». Conserva el tamaño de empresa y compara agenda y procesos administrativos. Pregunta qué consume más tiempo para priorizar.

## Riesgos residuales

- La memoria estructurada recupera los hechos del historial acotado de la pestaña. No persiste un perfil independiente del cliente en el servidor ni sincroniza dispositivos.
- Las reglas de orientación cubren expresiones comunes. Formulaciones ajenas, ironía, español regional menos frecuente o requisitos complejos pueden requerir preguntas adicionales o pasar al proveedor. Los resultados sintéticos no garantizan su calidad.
- Las consultas de compatibilidad necesitan una referencia del fabricante y modelo. Pack requiere medidas y tiraje. Una fecha cierta, un inventario físico o una capacidad inmediata necesitan evidencia operativa.
- Se conserva la restricción de compra Dental. Queda pendiente la muestra real de Gemini con autorización y presupuesto. La campaña productiva y su base quedan fuera de estas pruebas.

## Despliegue y rollback

1. Mantener `main` y la instancia activa. Obtener autorización de publicación para un SHA exacto de la rama. Reutilizar los secretos y flags actuales. La candidata no necesita cambios de esquema ni variables nuevas.
2. Con Auto-Deploy Off, desplegar ese SHA en Render antes del frontend. Verificar `/health` y `/ready`, versión, TLS y rol por una lectura agregada, campaña, formulario, pausa vigente y una consulta sintética Web sin escritura. La versión actual del frontend puede seguir consumiendo el mismo contrato.
3. Después del control del backend, avanzar `main` sin forzar. Verificar GitHub Pages y los dos HTML que cargan `app.js?v=86`. Repetir una sesión móvil corta con presupuesto, listado, recomendación y estado de checkout. Hacer una prueba real de Gemini sólo con la cuota y el permiso acordados.
4. Ante regresión, fijar Render al SHA estable `42d4897` con las mismas variables SQL. Si Pages ya se publicó, revertir la revisión del frontend mediante un avance normal de `main`. Mantener PostgreSQL, los datos escritos y la pausa de checkout. Verificar disponibilidad, revisión y campaña después del retorno.
