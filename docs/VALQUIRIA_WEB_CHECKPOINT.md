# Checkpoint de Valquiria Web

Pausa solicitada el 4 de diciembre de 2026, hora de Ciudad de México. Rama local `codex/valquiria-web-lanzamiento`. Punto de partida verificable `db82e5c1e5b62c4919c348ab6c8f35cd21391490`, preservado en `web-2.0/fase-1`. La campaña sigue sin publicar y el dictamen de producción está pendiente.

## Trabajo guardado

- Landing `/ia/web/` con los cinco paquetes, comparativa adaptable, caso real de Valquiria, demostración del Asesor existente, proceso de contratación, WhatsApp, formulario y FAQ. La portada, la navegación, Valquiria IA, el pie y el sitemap enlazan la landing.
- `services/valquiria-web.js` concentra importes en centavos, ahorros, descuentos, fechas y condiciones. El backend valida en horario de Ciudad de México, permite desactivación manual y trata capacidad cero como cierre. El salto a enero muestra las tarifas regulares. El temporizador del navegador se limita al último minuto para evitar el desbordamiento observado en diciembre.
- Pages recibe HTML perenne y consulta la oferta del servidor. La respuesta HTML de Render permite entregar título y Open Graph de campaña a rastreadores sin JavaScript si la URL pública se enruta al backend. Imágenes OG de 1200 × 630 y capturas de la plataforma guardadas en `assets/vq-web/`.
- El Asesor responde con la política autorizada, permite revisar las preguntas sugeridas antes de enviarlas, preserva el carrito y ofrece WhatsApp. La prueba mixta ejercita una recomendación web y agregar dos Endo. Las cotizaciones dedicadas de envío usan el resumen autorizado de la herramienta, con la distinción entre referencia y cotización en vivo.
- El formulario valida consentimiento, campos, origen e idempotencia. El panel privado lee la bandeja **VALQUIRIA WEB — NUEVO PROSPECTO**. La opción `VALQUIRIA_WEB_DATABASE_URL` permite separar el formulario del cutover de checkout. Se reutiliza la tabla SQL existente y el formulario se habilita con `VALQUIRIA_WEB_FORMULARIO_ACTIVO=1`. No se incorporaron dependencias de aplicación, migraciones ni cobros para servicios web.
- Las decisiones congeladas D‑01…D‑23 siguen vigentes. El cambio aplica en particular D‑01, D‑02, D‑03, D‑10, D‑12, D‑13, D‑15, D‑18, D‑19 y D‑22. La parte de handoff de este incremento se apoya en una bandeja privada y el canal comercial existente.

## Línea base y evidencias

| Prioridad | Hallazgo |
| --- | --- |
| P1 | La portada pública aún anunciaba envío gratis desde $999. El checkout y los términos usan $1,000 con la configuración local predeterminada. El código base ya había corregido el literal de portada. Falta verificar la paridad efectiva en Render. |
| P1 | `/ia/web/` y `/llum/` devolvieron HTTP 404 en producción, mientras que `/lux/`, `/ia/` y las demás rutas públicas respondieron 200. La rama base local ya contiene Llum y el alias histórico. |
| P1 | El prompt distinguía tarifas de referencia y tarifas en vivo. La respuesta de una consulta dedicada ahora usa la evidencia del servicio. La verificación de cada afirmación de envío en composiciones mixtas queda pendiente. |
| P2 | La portada local decía que tres divisiones seguían cerradas. Se ajustó al estado de las divisiones en la rama local. |

| Comprobación | Resultado antes de la pausa |
| --- | --- |
| `npm test` | PASS en la última corrida completa. Incluyó 104 pruebas de seguridad y las seis nuevas de Web. Los ajustes finales de contenido y DOM requieren la última repetición. |
| `node --test test-valquiria-web.js` | PASS 6/6. Límites horarios de diciembre, importes, SSR, asesoramiento, captura y envío dedicado. |
| `npm run test:persistence`, `npm run test:domain`, `npm run test:commerce` | PASS en PostgreSQL desechable. Integración comercial 40/40 con proveedores sintéticos. |
| Chrome y Chromium/WebKit mediante Playwright | 158 PASS en la corrida completa interrumpida, incluidos los 12 escenarios de campaña en Chromium. Una prueba de WebKit quedó interrumpida y 77 quedaron sin ejecutar. La corrida focal anterior tuvo 21 PASS y una falla intermitente al cargar la oferta en WebKit. Repetir con el fixture final. |
| Capturas en 1440, 1280, 768, 390 y 360 px | Generadas. Los cinco anchos pasaron las comprobaciones de foco y desbordamiento en Chromium. Pendiente terminar la revisión visual manual y verificar WebKit en la corrida final. |
| Lighthouse 12.8.2 | Laboratorio móvil 96/100/100/100, LCP 2.7 s, CLS 0, TBT 0 ms. Escritorio 100/100/100/100, LCP 0.6 s. El móvil superó la meta de puntuación y quedó por encima del objetivo de LCP de 2.5 s en esta corrida. Pendiente repetir después del ajuste que evita reescribir el titular SSR. INP de campo sin medir. |
| CSP, paridad del catálogo y `git diff --check` | PASS antes de los últimos ajustes de contenido. |
| Artefacto Jekyll, carrusel social externo y operación de producción | NOT TESTED para la versión final. La instalación de Jekyll quedó interrumpida tras resolver la compatibilidad inicial de ffi. Falta comprobar vista previa social, bandeja y configuración de lanzamiento en un ambiente autorizado. |

La evidencia de esta sesión quedó en `/private/tmp/vq-web-qa.Ckw4nh/`, con `evidencia/` para las capturas y Lighthouse, `e2e-completo.log`, `rutas-publicas.log` y logs SQL. El log Node completo está en `/private/tmp/vq-web-regresion-final.log`. Los servidores de prueba y las dos instancias desechables quedaron detenidos.

## Para retomar

1. Leer este checkpoint, el encargo adjunto y el bloque **Estado vivo** del documento canónico. Revisar el diff contra `db82e5c` antes de ampliar alcance.
2. Repetir `npm test` y Playwright completo en Chromium y WebKit. Para cubrir SQL, usar una base marcada `valquiria:disposable-test` con las migraciones vigentes, el certificado TLS local del harness, `VQ_WEB_TEST_DATABASE`, `VQ_E2E_TLS_CERT`, `VQ_E2E_TLS_KEY` y `VQ_WEB_EVIDENCIA`. Los fixtures usan datos sintéticos.
3. Repetir Lighthouse móvil con el renderer final y revisar las cinco capturas, enlaces, consentimiento y disponibilidad en el panel. Terminar el build Jekyll y ejecutar `node scripts/verificar-publicacion.js <artefacto>`.
4. Cerrar el informe comercial con resultados PASS / FAIL / NOT TESTED y decidir el dictamen. Antes de solicitar autorización de producción, verificar el canal autorizado para prospectos y la ruta SSR canónica con Open Graph; mantener el HTML perenne en Pages como soporte.
5. Para rollback del lanzamiento, desactivar campaña y formulario en Render y retirar únicamente el enrutamiento canónico de la landing si se hubiera configurado. Conservar los prospectos ya captados. Reimplantar un artefacto verificado desde la referencia anterior si se necesita retirar la publicación. La rama original permanece disponible y la sesión no modificó infraestructura productiva.

Retomar con la instrucción «Continúa Valquiria Web desde `docs/VALQUIRIA_WEB_CHECKPOINT.md`. Termina las verificaciones y el informe del encargo original. La publicación en producción requiere mi autorización expresa».
