# Valquiria Web · crecimiento orgánico, fase I

## Estado y decisiones

La línea base publicada es `8cddd251aba06ecf779e1560dfe76e3fa1ae013e`. GitHub Pages reportó `built` y Render respondió `/ready` con 200. Los cambios de esta fase viven en `codex/valquiria-organic-growth`.

- El HTML inicial venía de Pages con `Cache-Control: max-age=600`. El generador desactivaba la campaña deliberadamente, pero escribía «Sin promoción vigente», preguntas de campaña ocultas y un aviso inicial de formulario caído. El endpoint de oferta respondió 200, `no-store`, promoción activa desde $1,499 MXN y formulario disponible. El navegador aplicaba la oferta después de cargar. La contradicción se originaba en el texto de la base estática.
- El HTML y JSON-LD contienen información perenne. Las tarifas regulares llevan una etiqueta explícita. La landing y la guía muestran promociones únicamente tras confirmar la política vigente en el endpoint existente. Ambas retiran campos promocionales, comparativas y enlaces promocionales al vencer. El corte de diciembre es el 1 de enero de 2027 a las 00:00 en Ciudad de México. Se conservan los importes, condiciones y anticipos. El tratamiento del IVA debe confirmarse en cotización.
- El formulario distingue comprobación, disponible, enviando, confirmación, error e indisponibilidad. Si se pierde la respuesta después de guardar, un reintento con los mismos datos conserva la clave en la misma página. La prueba confirma una sola fila durable. WhatsApp requiere una acción del visitante.
- El sitemap público y robots respondieron 200 con tipos XML y texto, respectivamente. Las ocho URLs publicadas se validaron como accesibles y autocanónicas. La candidata conserva el sitemap y añade siete rutas. Las variantes UTM de Valquiria Web y la apertura parametrizada del Asesor conservan sus canonicals limpios. El 404 muestra ayuda y enlaces en la URL solicitada.
- Las páginas comerciales usan contenido HTML original, tablas y una referencia común a Valquiria Inc. El caso y la guía identifican a la empresa como autora. El marcado de negocio local que publicaba coordenadas y horarios sin una ubicación de atención verificada se retiró. Se conserva Pachuca e Hidalgo como cobertura declarada. [Marcado de negocio local](https://developers.google.com/search/docs/appearance/structured-data/local-business)
- El rastreo para Google Search y las preferencias de uso para entrenamiento tienen controles distintos. Las políticas existentes de `robots.txt` siguen vigentes. El trabajo de visibilidad generativa consiste en contenido útil y rastreable más referencias públicas verificables. [Google Search y funciones generativas](https://developers.google.com/search/docs/fundamentals/ai-optimization-guide) · [Rastreo JavaScript](https://developers.google.com/search/docs/crawling-indexing/javascript/javascript-seo-basics) · [Google-Extended](https://developers.google.com/crawling/docs/crawlers-fetchers/google-common-crawlers#google-extended) · [Políticas de datos estructurados](https://developers.google.com/search/docs/appearance/structured-data/sd-policies)

## Search Console

1. Agrega una propiedad **Prefijo de URL** para `https://valquiriainc.com/`. Si ya existe y tienes acceso, usa la misma propiedad. Para verificar una propiedad nueva, elige **Archivo HTML**, publica el archivo de verificación que Google entregue en la raíz de Pages y comprueba que abre en una ventana privada. Presiona **Verificar** y conserva el archivo. [Agregar una propiedad](https://support.google.com/webmasters/answer/34592) · [Verificar la propiedad](https://support.google.com/webmasters/answer/9008080)
2. Tras publicar la candidata, abre **Sitemaps**, envía `https://valquiriainc.com/sitemap.xml` y verifica el estado y el número de URLs descubiertas. [Informe de sitemaps](https://support.google.com/webmasters/answer/7451001) · [Construir un sitemap](https://developers.google.com/search/docs/crawling-indexing/sitemaps/build-sitemap)
3. Usa **Inspección de URLs** → **Probar URL publicada** para `/ia/web/`, Pachuca, Web con IA y la guía. Revisa acceso, canonical declarado y HTML renderizado. Solicita indexación de las páginas prioritarias tras resolver errores de acceso. En **Rendimiento**, filtra por página y país México y compara impresiones, clics, CTR y consultas por periodos equivalentes. [Inspección de URLs](https://support.google.com/webmasters/answer/9012289)

## Bing Webmaster Tools y PageSpeed Insights

- En Bing, selecciona **Agregar sitio**. Con autorización de la cuenta puedes importar la propiedad verificada de Search Console. También puedes agregar `https://valquiriainc.com/` manualmente y verificar con el archivo que entrega Bing. En **Sitemaps**, comprueba que figura `https://valquiriainc.com/sitemap.xml`. [Agregar y verificar en Bing](https://www.bing.com/webmasters/help/add-and-verify-site-12184f8b)
- En PageSpeed Insights, analiza la landing y la guía en móvil y escritorio después de publicar. Registra fecha y URL. Revisa LCP, CLS e INP cuando haya datos de campo. Conserva los resultados de Lighthouse como mediciones de laboratorio separadas. [PageSpeed Insights](https://pagespeed.web.dev/) · [Interpretar resultados](https://developers.google.com/speed/docs/insights/v5/about)

## Captación y campañas

El receptor de telemetría existente acepta visitas agregadas. El alta confirmada del formulario se cuenta desde la bandeja comercial. El sistema actual carece de eventos separados para la apertura del Asesor, clics en paquetes y WhatsApp e inicio de formulario. Da seguimiento a los prospectos válidos desde la bandeja y usa los informes de las plataformas para clics e impresiones.

| Canal | utm_source | utm_medium |
| --- | --- | --- |
| Facebook orgánico | facebook | organic_social |
| Instagram orgánico | instagram | organic_social |
| WhatsApp | whatsapp | messaging |
| Socio o directorio | nombre_del_socio | referral |

Usa `utm_campaign=valquiria_web_dic_2026` y una etiqueta de pieza como `utm_content=flyer_corporate`. Añade parámetros sólo a enlaces que se distribuyen fuera del sitio. Los nombres de contactos y demás datos personales quedan fuera de las UTMs.

## Comprobación tras publicar

Confirma el SHA de Pages, abre las 15 URLs del sitemap y verifica la oferta visible y el formulario desde el dominio público. Revisa un recorrido hasta el Asesor con preguntas Web deterministas y confirma que las rutas internas siguen devolviendo 404. El envío de prueba debe quedarse en la base desechable.

## Evidencia de la candidata

- `npm test` pasó, con 63 comprobaciones del verificador y 104 de seguridad. `npm run test:intelligence` pasó 139 de 139 conversaciones sintéticas.
- Chromium aprobó 20 casos de landing y Asesor con PostgreSQL 18 desechable y proveedor de IA simulado, 19 casos de sitemap y navegación de divisiones, y 10 casos focalizados tras el ajuste final de diseño. Se comprobó que la acción principal queda visible en móvil y escritorio. La revisión cubrió nombres accesibles, contraste de texto y bordes, foco de teclado, reflujo y anuncios del formulario. Queda pendiente una pasada manual con lector de pantalla.
- Jekyll 3.10 generó 81 archivos públicos. `scripts/verificar-publicacion.js` reportó cero faltantes y cero rechazados. `xmllint` validó el sitemap. El SHA estable seguía publicado al cierre. Consumo de Gemini en esta fase: cero.
