# Valquiria Web 2.0 · Fase 1.5

Remediación focalizada de F1–F6, ejecutada entre el 27 y el 28 de noviembre de 2026 en Ciudad de México. La revisión independiente de GPT-6.2 y Claude sigue pendiente.

## Línea base y aislamiento

El árbol inicial de `web-2.0/fase-1`, en HEAD `aa60a01321345a53864c604850c71aabc19fb652`, coincidió byte a byte con los 144 archivos auditados por Claude. Se comprobó el manifiesto privado de 12 entradas y la igualdad de los dos manifiestos de árbol de la auditoría. Antes de editar se guardó y verificó otro respaldo de los 144 archivos, incluidos los que ya estaban sin seguimiento. La carpeta original de Fase 1.4 se usó en lectura.

Se reubicaron los scripts de Claude cambiando únicamente la ruta hardcodeada `/tmp/aud`. Se ejecutaron antes y después con Node, sin cargar `.env`. La red de ejecución se limitó a loopback. El proveedor falso, los compradores, las órdenes y los pagos de prueba fueron sintéticos. La matriz SQL usó PostgreSQL 18.6 desechable con marca de prueba y las migraciones 001/002 existentes. El harness de navegador sirvió el HTML real por HTTPS local y sustituyó las respuestas comerciales externas.

## Reproducción de los hallazgos

| Caso | Antes | Después y regresión permanente |
| --- | --- | --- |
| F1 · alta. Preparación confundida con envío | `nucleo.mjs` guardó `enviado` con cero POST y reprodujo el bloqueo del carrito nuevo al instante y a las 26 h. | `nucleo.mjs` observó `preparado` y pudo avanzar en ambas revisiones. Las unidades del registro ejercitan la ventana entre persistencia y red, dos pestañas y un reloj sintético. La barrera de navegador muta el carrito antes de soltar el permiso de envío, verifica cero POST de la revisión obsoleta y una sola solicitud con la clave nueva. |
| F2 · alta. Cierre con evidencia de la solicitud actual | `a4.js` obtuvo un HTTP 200 que se trata como perdido, reinició legacy sin token y recibió `sin_operacion`. La misma clave tras reiniciar creó una segunda orden. La clave nueva forzada por el script produjo una tercera. | El replay literal recibe `incierto` sin prueba terminal. Sus dos POST de creación forzados siguen demostrando F8. La prueba complementaria retira y restaura el token por IPC **sin reiniciar**, corta realmente el HTTP 200 mediante un proxy y recupera una orden y una preferencia, con cero pagos. SQL recupera el mismo resultado después de reiniciar sin token. La regresión browser conserva UUID y visitante ante 400 y 503, incluida recarga. |
| F3 · alta. Origen histórico dependiente del contenido | `nucleo.mjs` reprodujo A → B → A sobre v1. La reconciliación eliminó la unidad de Endo recreada. | El mismo script devolvió `aplicada:false, revisar:true` y conservó Endo. Las unidades ejercitan dos migraciones simultáneas, cambios de revisión y origen al recrear una línea, retorno con foto histórica o ausente y corrección de orígenes derivados de v1 que ya estaban en v2. |
| F4 · media. Corrupción o desaparición de v2 | `nucleo.mjs` reprodujo una escritura desde memoria obsoleta y una segunda resurrección al volver a importar v1 después de borrar v2. | El mismo script dejó de reproducir ambas variantes. La mutación se bloquea y conserva los bytes dañados. Las unidades verifican borrado, cuota y fallo entre marcador y v2, recarga y arranque concurrente. La regresión browser empieza un carrito nuevo sólo por acción explícita, conserva el registro del intento listo y no envía otro POST. Una prueba focalizada adicional cerró realmente una pestaña después de escribir el marcador y antes de crear v2 en ambos motores. |
| F5 · media. Registro de intentos inválido | `nucleo.mjs` expuso un error de parseo y no había un diagnóstico específico en la interfaz. | La misma reproducción devuelve `intentos_por_revisar`, con los mismos bytes. La unidad cubre JSON inválido y JSON de forma inválida. En navegador se conserva el carrito, se ofrece revisión por WhatsApp y se verifica cero solicitudes de pago. |
| F6 · media. La suite verde omitía las causas | El registro de Claude contó 501 comprobaciones en verde con F1–F5 presentes. | Se añadieron pruebas directas del registro, casos de carrito, integración y cinco escenarios por motor. Siete mutaciones de las causas originales y la retirada de la comprobación de revisión en WebKit dieron exit 1 con las aserciones específicas. |

El replay `http.js` dio los mismos resultados antes y después. El origen permitido obtuvo preflight 204 para `Idempotency-Key`, el ajeno 403, las claves corta y larga HTTP 400 y el folio inexistente HTTP 404. La ruta de cliente histórico sin cabecera conservó su comportamiento ante el proveedor sintético no disponible. En el replay literal `a4.js` aparecen comentarios impresos de la versión anterior del cliente. El script no carga el frontend. Las pruebas de navegador y de integración son la evidencia del estado actual del cliente y del cambio deliberado de configuración en un mismo proceso.

## Máquina de estados del checkout

| Estado | Evidencia disponible | Transición |
| --- | --- | --- |
| `preparado` | UUID y snapshot registrados. Ninguna pestaña ha adquirido permiso para enviar. | Un cambio de revisión puede cancelar la preparación bajo el mismo lock. Si otra pestaña ya tomó el permiso, deja intacto su estado. Una preparación sin permiso puede caducar. |
| `posible` | El cliente grabó el permiso justo antes de iniciar la red. | Se mantiene la clave para reintentar la misma compra o consultar. La ventana entre persistir y emitir el HTTP es inevitable. No hay una transacción que abarque localStorage y la red. |
| `incierto` | Timeout, fallo de red o respuesta sin prueba de efecto ni de cierre. | Reusa la clave y el visitante para el mismo payload. Cambiar contacto con una operación incierta no habilita una clave nueva. Si cambió el contenido, sólo se consulta la foto anterior. La UI ofrece conciliación por WhatsApp cuando no puede recuperar el resultado. |
| `listo` | Folio válido y enlace del servidor al destino permitido. | Se puede consultar el enlace registrado con la misma identidad. Si cambió el contenido, el enlace recuperado no se presenta como checkout del carrito actual. La foto usada al conciliar sigue siendo la de la compra original. |
| `terminal` | El POST devuelve `estado_intento: terminal` e `intento_confirmado` igual a la clave de la solicitud validada. En un retorno, el folio local coincide con el veredicto autorizado. | Una acción posterior explícita puede iniciar otra compra. Un error o una respuesta tardía no reabren un intento terminal. |

Se comprueban revisión y comprador bajo el lock de intentos al tomar el permiso, y otra vez inmediatamente antes del POST. El lock queda libre durante la red. Si el documento se cierra después de persistir el permiso, una nueva pestaña usa la identidad anterior. Las primeras 24 h permiten reintentar el mismo payload que aún corresponde a la compra. Desde el límite de 24 h, los intentos enviados o pendientes sólo se consultan. No se purgan por edad. Los terminales probados se purgan a partir de 24 h desde el cierre. Los antiguos `enviado` se tratan como ambiguos. Los `terminal` históricos sin fecha del nuevo contrato también se tratan como ambiguos porque pudieron provenir de HTTP 400 o `sin_operacion`.

La recuperación `recuperar_intento: true` valida visitante, clave, comprador e items igual que el POST normal. Sólo busca una identidad existente. Si el sistema no puede probar el estado, responde con incertidumbre sin arrendar un intento ni crear una orden. Un resultado negativo momentáneo puede preceder al commit de otra solicitud. Con una orden lista, el backend recupera el enlace registrado aun sin token de proveedor. Consulta de folio, autenticación de webhooks, validación de orígenes y límites conservan sus fronteras anteriores.

El backend sólo prueba un terminal tras encontrar la identidad y el fingerprint, con estado terminal verificado del pedido o rechazo definitivo de la preferencia registrado. SQL conserva el lease, fencing y transacciones anteriores. Los 400/503 genéricos, ausencia de configuración, conflictos y vencimiento del enlace mientras sigue pendiente no constituyen un terminal. El registro local guarda una huella con sal del comprador, el visitante, el snapshot y el estado. El diagnóstico de corrupción y su mensaje de WhatsApp no incluyen datos del comprador, el contenido dañado ni la clave.

## Recuperación del carrito

La migración y los snapshots de checkout se ejecutan bajo Web Locks. La confirmación de un enlace y la selección de lo que se envía al servidor también comparan la revisión confirmada. Una sola pestaña registra v2 y asigna revisión y orígenes aleatorios. También se reemplazan orígenes históricos que un cliente anterior hubiera guardado en v2. Las fotografías antiguas con origen derivado del contenido sirven para revisión y se rechazan como prueba suficiente para restar unidades.

Se distingue almacenamiento inicial, histórico a migrar, migrado, eliminado, inaccesible, corrupto y degradado a memoria. El marcador `vq_carrito_v2_iniciado` se escribe antes de v2. Si la segunda escritura falla o se interrumpe, un documento posterior ve un caso por revisar y no reimporta v1. Si v2 no se puede leer, se conserva el último estado visible como referencia interna y se impiden mutaciones o checkout de ese estado. El drawer indica que hace falta revisión y ofrece WhatsApp o empezar explícitamente un carrito nuevo bajo lock. El reinicio vuelve a leer el almacenamiento y preserva cualquier recuperación que otra pestaña haya realizado antes. El registro de compras sigue independiente.

Las primeras corridas completas y una copia instrumentada confirmaron un fallo real de WebKit. Un escritor adquiría Web Locks antes de que el valor de localStorage del escritor anterior se propagara a su proceso. Las trazas registraron lecturas de la revisión vacía después de escribir Endo y una segunda escritura que sólo contenía Pulpo. La pérdida seguía presente después de esperar la convergencia.

`revision-local.js` registra en IndexedDB sólo el identificador de la última revisión publicada para cada clave. Bajo el lock, el siguiente escritor coteja su copia con esa revisión y vuelve a leer si el navegador aún entrega la anterior. Se aplica a carrito y registro de intentos. Las dos escrituras pueden fallar por separado. Cuando la copia nunca coincide o la revisión no se puede guardar, el mecanismo se degrada a revisión explícita o memoria aislada y omite el pago en línea. La prueba de navegador obliga a recibir la copia anterior dos veces y comprueba que se conservan ambas líneas. El badge muestra que el carrito requiere revisión cuando existe corrupción o pérdida detectada.

Un fallo de escritura sobre un estado válido permite la degradación aislada en memoria. Se conserva el último v2 validado de otros documentos y el cliente degradado no puede pagar en línea. Un borrado total de claves y evidencias locales, o perder el marcador y v2 antes de que una versión nueva pueda observarlos, queda fuera de lo que puede reconstruir el cliente. El gate de transición debe contemplar ese límite sin combinar v1 y v2.

## Matrices transaccionales

| Escenario | Legacy | SQL |
| --- | --- | --- |
| Respuesta realmente perdida con proveedor ya llamado. Quitar token, repetir clave y restaurar | En el mismo proceso, 1 orden · 1 preferencia · 0 pagos. El replay devuelve el mismo folio y desglose. | 1 orden · 1 preferencia · 0 pagos. El resultado también sobrevive a un reinicio sin token. |
| Clave desconocida en modo consulta | Incertidumbre y ninguna alta. Compatibilidad del cliente sin clave preservada. | Incertidumbre y 0 órdenes · 0 preferencias en el fixture, antes del POST normal explícito. |
| 400 y fingerprint cambiado | 400 sin prueba o 409 conflicto. La orden original se conserva. | 400 sin prueba o 409 conflicto, igual con proveedor desconfigurado. |
| Peticiones concurrentes | Una creación por clave. Un competidor recibe estado en curso. | Lease y clave durable compartida. Se conserva la cobertura de múltiples conexiones y procesos. |
| Proveedor ambiguo | El proceso no repite el POST. La reconciliación operativa sigue pendiente. | Se preserva el intento incierto y una llamada. Reinicio y vencimiento no disparan un segundo POST. |
| Expiración con pago pendiente | El cliente conserva la clave y consulta. El proceso conserva intentos sin cierre hasta el límite de capacidad. | Expirar la preferencia conserva 1 orden pendiente · 1 preferencia · 0 pagos, sin terminal. |
| Rechazo definitivo seguido de una compra explícita | El replay de la clave cerrada no vuelve a llamar al proveedor. Una clave nueva sí puede comprar. | 2 órdenes de intentos separados, 2 llamadas de preferencia y 0 pagos. El intento fallido libera la reserva. |
| Replay de webhook sintético | Preserva los controles de la suite de pagos. | El mismo pago no duplica venta, cambios de inventario ni aviso. |

El mapa legacy sólo reside en un proceso, con capacidad acotada y retención de terminales. Si se satura con intentos todavía abiertos, falla cerrado. El replay independiente que reinicia el proceso sigue contando tres órdenes y tres preferencias **porque fuerza dos creaciones adicionales**. La salida sin token ahora es incierta. La prueba de mismo proceso y la permanencia de la clave en navegador aíslan F2 de la pérdida de RAM de F8.

## Pruebas y harness

| Comprobación | Resultado |
| --- | --- |
| `npm test` | 516 comprobaciones, exit 0. Preserva las 501 comprobaciones y amplía registro, carrito y legacy. |
| Suites SQL | Persistencia y dominio exit 0. Comercio 40/40, exit 0. |
| Navegadores, pases focalizados | 22/22 durante la primera integración. 12/12 en WebKit, con cuatro repeticiones de tres escenarios. Cierre de pestaña a mitad de la migración, 2/2. |
| Chromium y WebKit, pase completo 1 | 150/150, 75 por motor, exit 0 en 157 s. |
| Chromium y WebKit, pase completo 2 | 150/150, 75 por motor, exit 0 en 159 s. |
| Concurrencia | 50 pares de altas y 50 pares de eliminación/decremento por motor en cada pase completo, con barreras verificadas. |
| Mutaciones de prueba | 8/8 regresiones detectaron la causa reintroducida. Cada copia mutada salió 1, esperado. |
| Jekyll y verificación del artefacto | 61 archivos. Cero prohibidos y cero requeridos ausentes. Ambos exit 0. |
| `catalogo:check`, `catalogo:paridad`, `csp`, `git diff --check HEAD` | Exit 0. Paridad validada con la configuración local. |

El sitio, el backend y el proveedor simulado reciben puertos efímeros por worker. El backend enlaza directamente el puerto 0 y anuncia el número real. Se eliminó el intervalo entre reservar un puerto, liberarlo y enlazar el proceso. El proxy usa el origen de desarrollo ya autorizado para ejercitar CORS. La prueba reserva deliberadamente 5174 durante ambos pases y comprueba seis puertos independientes al arrancar dos fixtures, el cierre de las seis conexiones y la liberación del puerto reservado al terminar. Se conservan los diagnósticos del contrato DOM y del mostrador que exigían cadenas literales de Fase 1.3. Los equivalentes comprueban el mismo contrato con el snapshot del intento y la persistencia asíncrona dentro del lock. Las dos corridas iniciales dieron 147/148 y 146/148. La prueba F1 en WebKit agotó el tiempo al sustituir el método de una instancia de LockManager. La barrera actual se encola al persistir `preparado`. La segunda corrida inicial también perdió una alta en Gate B. La instrumentación reprodujo esa pérdida en 3 de 12 repeticiones de Gate B y separó el fallo de la prueba F1, que pasó las 12. El primer pase con cotejo de revisiones pasó 148/148. El siguiente pasó 147/148 y detectó un foco diferido del formulario que movió los dígitos del código postal al campo de nombre. Se acotó el foco automático a los casos en que el usuario conserva el foco inicial. Se conservaron las trazas sintéticas de diagnóstico.

## Archivos y estado Git

- `assets/js/checkout-intento.js`, `assets/js/carrito-nucleo.js`, `assets/js/revision-local.js` y `assets/js/app.js` implementan las transiciones, el marcador y la recuperación visible.
- `server.js`, `services/commerce.js` y `services/postgres-runtime.js` añaden recuperación antes de rechazar por configuración y respuestas terminales vinculadas a la clave.
- `e2e/harness.js`, `e2e/fixtures/backend-configurable.cjs`, `e2e/fase1.spec.js` y las suites de carrito, intención, comercio legacy y SQL prueban efectos reales de los fixtures. Las aserciones de mostrador y seguridad comprueban el envío desde el snapshot y la escritura antes de navegar.
- `index.html` y `catalogo/index.html` actualizan la versión del módulo. `package.json` vincula las regresiones y `_config.yml` excluye el test interno nuevo. La especificación canónica sólo actualiza su Estado vivo.

Se preservaron HEAD, la rama y las referencias protegidas `main = aa60a01`, `feature/admin-control-center-v1 = 30c3466` y `fix/critical-commerce-advisor-recovery = 02c62a4`. Los 144 archivos de la línea base siguen presentes. El manifiesto final enumera los 18 archivos modificados y cuatro incorporados después del respaldo. Los cuatro SKU y sus precios en `productos.json`, las migraciones 001/002 y las decisiones congeladas conservan su contrato. D-03, D-04, D-09 y D-12 guían la verificación, autoridad transaccional, estado estructurado y minimización de PII. La entrega queda en el árbol local, sin commit, push ni despliegue.

## Gates de lanzamiento pendientes

**F7 · Transición de clientes.** Validar la actualización coordinada de HTML y módulos con clientes antiguos aún abiertos antes de habilitar checkout. La prueba conserva evidencia de que una pestaña v1 todavía escribe en su clave, ignorada por v2. El plan propuesto es pausar nuevas preferencias durante la transición, comprobar renovaciones del cliente, conservar el retorno verificado para todos los clientes y conciliar intentos activos antes de un rollback. Un rollback a un cliente que sólo lee v1 requiere un mecanismo explícito de traspaso validado en un ensayo separado. Evitar escrituras duales o reconciliaciones por contenido.

**F8 · Persistencia de producción.** Habilitar el nuevo checkout sólo después de demostrar PostgreSQL operativo con sus guardas y probar el reintento tras reinicio, reserva, proveedor incierto, webhook y cutover. El comportamiento legacy entre procesos sigue limitado por la RAM. La configuración comercial efectiva y los ejercicios de transición de producción quedan para el gate autorizado de lanzamiento.

La evidencia estable, con copias de los scripts reubicados, logs, reportes, manifiestos del árbol y artefacto Pages, queda en `/Users/rod1429/Downloads/Valquiria-Fase-1.5-evidencia.oN5FCqr3`. El siguiente paso es la revisión focalizada de GPT-6.2 y Claude.
