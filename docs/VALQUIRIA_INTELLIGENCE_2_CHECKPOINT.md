# Valquiria Intelligence 2.0 · checkpoint local

## Diagnóstico reproducido · 6-dic-2026

Rama `codex/valquiria-intelligence-2`, base publicada `42d4897`. Ambos turnos del encargo reprodujeron el mismo texto, con `resto` vacío y `meta.fuente=politica_comercial_valquiria_web`. La API retorna esa rama antes de Gemini. El enrutador reconoce «página web» y conserva el segundo turno por contexto. `services/valquiria-web-asesor.js` carece de extracción de presupuesto y el patrón de listado acepta «hay» y «tienen», pero omite «tienes». Ambos turnos alcanzan el mismo fallback y agregan el texto de propuesta de forma incondicional. Se conservará `services/valquiria-web.js` como fuente de tarifas y vigencia. Próximo control: prueba de continuación con presupuesto, giro, recomendación, IA y saldo, además de rutas mixtas y promoción vencida.

## Candidata y pruebas en curso

- El enrutador transporta las ramas independientes. Valquiria Web extrae presupuesto, giro, alcance y paquete consultado, interpreta expresiones como `10k` y calcula saldo en centavos. La oferta vigente sale de la misma política que la página. Se verificó la reproducción completa tras recargar el navegador.
- Se añadieron consultas de Pack, Dental e IA sobre fuentes existentes. El estimador de Pack usa el tiraje solicitado por el cliente. El carrito, la cotización, el inventario y las operaciones de pago siguen en sus servicios existentes. La búsqueda del Asesor deja vacías las coincidencias irrelevantes y conserva el listado explícito de catálogo.
- Se compara el mismo set sintético antes y después. Base `42d4897` pasó 18 de 139 conversaciones. La candidata pasó 139 de 139 y bajó de cuatro repeticiones consecutivas exactas a cero en 167 turnos. Son comprobaciones de la suite, sin valoración humana de naturalidad ni llamadas facturadas.
- PostgreSQL 18 desechable aplicó y verificó 001–003. Pasaron 41 de 41 pruebas de comercio. Se empezó la regresión de Chromium con carrito, formulario SQL y Asesor híbrido. Producción sigue fuera de esta ejecución.

La ejecución conjunta de Chromium verificó 40 casos, incluida la recepción del formulario en la base aislada. El caso de Asesor mixto y caída de red agotó el timeout conjunto y pasó al reejecutar cinco pruebas focalizadas de la candidata final. En esas pruebas también pasó la conversación real tras recargar, seguida de una mutación verificada con checkout en pausa. Pasaron las 15 pruebas de navegación del Asesor hacia divisiones y `npm test` terminó con salida 0 sobre la candidata final. El clúster PostgreSQL temporal se detuvo al concluir. No se ejecutó una muestra facturada de Gemini ni se aplicó ningún cambio productivo. El despliegue requiere la autorización expresa del titular.
