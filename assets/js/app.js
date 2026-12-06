/* ═══════════════════════════════════════════════════════════════════════════
   VALQUIRIA — APLICACIÓN
   ───────────────────────────────────────────────────────────────────────────
   Router de hash, catálogo, carrito y el Asesor.

   Una sola página: el canvas de impresión vive entre rutas, así que cambiar
   de sección no recarga nada — la pieza anterior se retrae y la nueva se
   imprime encima de la misma plataforma.
   ═══════════════════════════════════════════════════════════════════════════ */
/* Web 2.0 · Fase 1 — la escena 3D ya NO es una dependencia del comercio.
   Antes era `import './escena.js'` estático: si three.js, Draco o WebGL
   fallaban, no cargaba este módulo y con él se perdían catálogo, carrito,
   checkout y Asesor. Ahora la escena se pide con import() dinámico solo en las
   rutas que muestran una figura; /catalogo/ no descarga three.js ni un .glb.
   Mientras no llega (o si nunca llega), `VQ.escena` es un sustituto inerte con
   la misma superficie. */
const PAGINA = (document.body && document.body.dataset.pagina) || 'spa';
const ESCENA_INERTE = {
  inerte: true,
  /* Sin escena no hay animación que respetar: las tarjetas se ven completas. */
  reducido: true,
  _alProgresar: null,
  atenuar() {}, mostrar() {}, init() {}, precargar() {},
  arrancar() { return true; },
  capasDe() { return 0; }, mmDe() { return 0; },
  primeraFigura(id, progreso, listo) { listo(); },
  alProgresar(fn) { this._alProgresar = fn; }
};
window.VQ = window.VQ || {};
window.VQ.escena = ESCENA_INERTE;
let escenaPedida = null;
function cargarEscena() {
  if (!escenaPedida) {
    escenaPedida = import('./escena.js?v=76')
      .then(() => {
        const real = window.VQ.escena;
        if (!real || real === ESCENA_INERTE) throw new Error('escena sin API');
        if (ESCENA_INERTE._alProgresar) real.alProgresar(ESCENA_INERTE._alProgresar);
        return real;
      })
      .catch(err => {
        /* three.js, Draco o un .glb no llegaron: la página sigue sin figura. */
        console.warn('[valquiria] escena 3D no disponible; el sitio sigue sin ella:', err && err.message);
        window.VQ.escena = ESCENA_INERTE;
        return null;
      });
  }
  return escenaPedida;
}
/* Las reglas de «qué se puede creer al volver de pagar» viven aparte y sin
   DOM, para que las pruebas puedan ejecutarlas contra un ataque real. */
import { decidirVeredicto, folioDeLaUrl } from './veredicto-pago.js?v=76';
import { visitanteDeSesion } from './visitante.js?v=76';
/* Lo que el comprador ve de su entrega y lo que entra al hilo del modelo son
   dos textos distintos: el segundo no lleva ni un dato suyo. */
import { TURNO_DATOS_CAPTURADOS, mensajePedirDatos, mensajeConfirmacion, tacharEntrega,
  purgarCompradorAntiguo } from './entrega-privada.js?v=76';
/* Lo que se ve y lo que se envía al modelo son dos hilos separados. */
import { crearHilo } from './hilo-asesor.js?v=76';
/* Las mismas reglas de identificadores que aplica el servidor (un solo
   archivo para los dos lados); aquí solo se usan las de tarjeta. */
import './pii-comercial.js?v=76';
import './valquiria-web-contexto.js?v=2';
const { sinTarjetas } = globalThis.VQPiiComercial;
/* Catálogo público GENERADO desde productos.json (scripts/generar-catalogo.js)
   y la plantilla única de tarjeta que también escribe el HTML de /catalogo/. */
import { PRODUCTOS, TOPE_POR_LINEA, ENVIO_GRATIS_DESDE, COSTO_ENVIO,
  IVA_INCLUIDO, IVA_TASA_PORCENTAJE } from './catalogo-datos.js?v=3';
import { tarjetaProducto } from './tarjeta-producto.js?v=1';
import { cantidadValida, crearNucleoCarrito, LLAVE_CARRITO, MARCA_CARRITO } from './carrito-nucleo.js?v=5';
import { crearIntentosCheckout, LLAVE_INTENTOS, mismosItemsCheckout } from './checkout-intento.js?v=3';
import { crearRevisionesLocales } from './revision-local.js?v=1';

/* Aviso al vigilante del index: los módulos llegaron y se están evaluando.
   A partir de aquí lo que tarde es trabajo, no una carga rota, así que puede
   cancelar el rescate por fallo de carga. Va lo primero de todo —antes de
   cualquier otra cosa que pudiera lanzar— porque su valor está justo en
   distinguir «no llegó» de «está tardando». */
if (window.__vqArranco) window.__vqArranco();

/* ── Configuración ───────────────────────────────────────────────────────── */
const CFG = {
  /* Backend del Asesor. Si no responde, el Asesor sigue funcionando en modo
     local: busca en el catálogo, cotiza y cierra por WhatsApp. Un backend
     dormido no puede dejar la página muda. */
  backend: 'https://rodrigo-corrales1429-github-io.onrender.com',
  whatsapp: '527717959131',
  correo: 'ventas@valquiriadental.com',
  /* ⚠️ ESPEJO DEL SERVIDOR. Estos tres valores existen también en
     quote-engine.js y envios.js, que son los que MANDAN: el servidor
     recalcula todo antes de cobrar. Aquí solo se usan para pintar el carrito
     antes de que responda el backend.
     Si cambias ENVIO_GRATIS_DESDE_CENTAVOS en Render, cambia también esta
     línea — hay una prueba (`npm test`) que falla si se desincronizan. */
  envioGratisDesde: ENVIO_GRATIS_DESDE,  // centavos, generado desde quote-engine.js
  costoEnvio: COSTO_ENVIO,              // centavos, generado desde quote-engine.js
  ivaIncluido: IVA_INCLUIDO,
  ivaTasa: IVA_TASA_PORCENTAJE,
  timeoutMs: 42000
};

/* Parte de impuesto contenida en un importe que YA lo lleva dentro.
   No suma nada al total: lo separa para que se pueda leer. */
function ivaDe(centavosConIva){
  if (!CFG.ivaIncluido || !CFG.ivaTasa) return 0;
  const t = CFG.ivaTasa / 100;
  return Math.round(centavosConIva - centavosConIva / (1 + t));
}

/* ── Catálogo ─────────────────────────────────────────────────────────────
   PRODUCTOS llega de catalogo-datos.js, GENERADO desde productos.json. Antes
   era una copia a mano con un stock fijo (27/23/15/10) que limitaba el carrito
   aunque el inventario real fuera otro. Los precios siguen en CENTAVOS ENTEROS,
   igual que en el servidor: con flotantes, 444.01 * 3 deja de coincidir con el
   total que cobra la pasarela. La disponibilidad la decide el servidor al
   pagar; aquí solo hay un tope de protección por línea (TOPE_POR_LINEA). */
const porSku = sku => PRODUCTOS.find(p => p.sku === sku);

/* ── Utilidades ──────────────────────────────────────────────────────────── */
const $ = s => document.querySelector(s);
const $$ = s => [...document.querySelectorAll(s)];

/* Centavos enteros → "$1,234.56 MXN". La única función que produce decimales. */
function mxn(centavos) {
  const neg = centavos < 0, abs = Math.abs(centavos);
  return (neg ? '-' : '') + '$' +
    Math.floor(abs / 100).toLocaleString('en-US') + '.' +
    String(abs % 100).padStart(2, '0');
}

/* El texto del Asesor viene de un modelo de lenguaje, que a su vez puede estar
   reflejando lo que escribió el usuario. Escapar antes de tocar el DOM no es
   opcional. */
function esc(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

/* Markdown mínimo, aplicado DESPUÉS de escapar: negritas, cursivas y párrafos. */
function md(s) {
  return esc(s)
    .replace(/\*\*([^*\n]+)\*\*/g, '<strong>$1</strong>')
    .replace(/(^|[\s(])\*([^*\n]+)\*/g, '$1<em>$2</em>')
    .split(/\n{2,}/).map(p => '<p>' + p.replace(/\n/g, '<br>') + '</p>').join('');
}

const normaliza = s => String(s).toLowerCase()
  .normalize('NFD').replace(/[̀-ͯ]/g, '')
  .replace(/[^\w\s]/g, ' ').replace(/\s+/g, ' ').trim();

/* "a", "a y b", "a, b y c" — la coma de más delata al programa. */
const unir = xs => xs.length <= 1 ? (xs[0] || '')
  : xs.slice(0, -1).join(', ') + ' y ' + xs[xs.length - 1];

/* Lo que hay en el carrito, en prosa. Cuando el asesor local quita algo, el
   cliente necesita ver con qué se queda sin abrir el cajón. */
const resumenCarrito = () => unir(
  Carrito.lista().map(({ sku, cantidad: n }) => {
    const p = porSku(sku);
    return n + ' × ' + (p ? p.nombre : sku);
  })
) || 'nada';

/* ═══════════════════════════════════════════════════════════════════════════
   CARRITO
   ═══════════════════════════════════════════════════════════════════════════ */
/* El estado vive en carrito-nucleo.js (sin DOM, probado en Node). Aquí solo
   se conecta al almacenamiento real y a la interfaz. */
function almacenLocal() {
  try { return window.localStorage; } catch { return null; }
}
const revisionesLocales = crearRevisionesLocales(window.indexedDB);
const nucleoCarrito = crearNucleoCarrito({
  almacen: almacenLocal(), esSku: sku => typeof sku === 'string' && !!porSku(sku), tope: TOPE_POR_LINEA,
  revisiones: revisionesLocales,
  bloquear: navigator.locks ? fn => navigator.locks.request(LLAVE_CARRITO, fn) : null
});

const Carrito = {
  LLAVE: LLAVE_CARRITO,
  cargar() { return nucleoCarrito.prepararSnapshot(); },
  sincronizar() {
    const cambio = nucleoCarrito.sincronizar();
    if (cambio) this.refrescar();
    return cambio;
  },

  capturar() {
    this.sincronizar();
    const snapshot = nucleoCarrito.snapshot();
    return nucleoCarrito.porRevisar ? { ...snapshot, items: [], lineas: [] } : snapshot;
  },
  async confirmar() {
    const antes = nucleoCarrito.snapshot();
    const actual = await nucleoCarrito.prepararSnapshot();
    if (antes.revision !== actual.revision || antes.disponibilidad !== actual.disponibilidad) this.refrescar();
    return actual;
  },
  lista() { return nucleoCarrito.porRevisar ? [] : nucleoCarrito.lista(); },
  piezas() { return nucleoCarrito.porRevisar ? 0 : nucleoCarrito.piezas(); },

  async aplicar(ops, revision) {
    const inicial = nucleoCarrito.snapshot();
    const r = await nucleoCarrito.aplicar(ops, revision);
    if (r.aplicado) {
      this.cambio();
      if (!r.despues.persistente) toast('El carrito se actualizó en esta página.');
    }
    else if (r.despues.revision !== inicial.revision || r.despues.disponibilidad !== inicial.disponibilidad) this.refrescar();
    return r;
  },
  agregar(sku, cantidad) { return this.aplicar([{ tipo: 'agregar', sku, cantidad }]); },
  quitar(sku) { return this.aplicar([{ tipo: 'quitar', sku }]); },
  async conciliar(folio, snapshot) {
    const r = await nucleoCarrito.conciliar(folio, snapshot);
    this.refrescar();
    return r;
  },

  totales() {
    let subtotal = 0;
    const lineas = [];
    for (const { sku, cantidad } of this.lista()) {
      const p = porSku(sku);
      const linea = p.precio * cantidad;
      lineas.push({ p, cantidad, linea });
      subtotal += linea;
    }
    const gratis = subtotal >= CFG.envioGratisDesde;
    const envio = (subtotal === 0 || gratis) ? 0 : CFG.costoEnvio;
    return {
      lineas, subtotal, envio, gratis,
      total: subtotal + envio,
      falta: gratis ? 0 : CFG.envioGratisDesde - subtotal
    };
  },

  refrescar() {
    $('#cart-n').textContent = nucleoCarrito.porRevisar ? '!' : this.piezas();
    $('#cart-btn').setAttribute('aria-label', nucleoCarrito.porRevisar ? 'Abrir carrito por revisar' : 'Abrir carrito');
    pintarDrawer();
  },

  cambio() {
    const b = $('#cart-btn');
    b.classList.remove('pulse'); void b.offsetWidth; b.classList.add('pulse');
    this.refrescar();
  }
};

/* Otra pestaña o documento cambió el carrito; o este documento volvió del
   BFCache con un mapa viejo en memoria. */
addEventListener('storage', e => {
  if (e.key === null || e.key === LLAVE_CARRITO || e.key === MARCA_CARRITO) Carrito.sincronizar();
});
addEventListener('pageshow', e => { if (e.persisted) Carrito.sincronizar(); });

/* ════════════════════════════════════════════════════════════════════════════
   MEMORIA DE LA VISITA
   ───────────────────────────────────────────────────────────────────────────────
   Mercado Pago no abre una pestaña nueva: se lleva la que hay. Cuando el
   cliente vuelve, este documento se cargó otra vez desde cero y todo lo que
   vivía en RAM —el hilo del Asesor, sobre todo— ya no existe. El síntoma era
   un Asesor con amnesia ofreciendo el catálogo genérico a alguien que
   acababa de mandar a pagar dos kits de endodoncia.

   El carrito ya vivía en localStorage. Aquí se le añade lo que faltaba:
     · el hilo de la conversación (sessionStorage: dura lo que la pestaña,
       que es exactamente lo que dura una compra),
     · los datos de entrega ya tecleados (sessionStorage),
     · la señal de que se fue a pagar y hay que recibirlo de vuelta.

   Nada de esto guarda tokens, llaves ni nada que sirva fuera de este
   navegador. Si el almacenamiento está bloqueado —modo privado de iOS con
   el disco lleno— todo sigue funcionando en memoria: se pierde el rescate,
   no la tienda.
   ═════════════════════════════════════════════════════════════════════════════ */
const Memoria = {
  escribir(llave, valor, persistente) {
    try {
      (persistente ? localStorage : sessionStorage).setItem(llave, JSON.stringify(valor));
      return true;
    } catch { return false; }
  },
  leer(llave, persistente) {
    try {
      const raw = (persistente ? localStorage : sessionStorage).getItem(llave);
      return raw ? JSON.parse(raw) : null;
    } catch { return null; }
  },
  borrar(llave, persistente) {
    try { (persistente ? localStorage : sessionStorage).removeItem(llave); } catch {}
  }
};

/* ── De quién es la reserva ─────────────────────────────────────────────
   El servidor aparta mercancía «una reserva viva por visitante». Antes el
   visitante era la IP, y detrás de una misma IP pública —datos móviles,
   Wi-Fi de universidad, oficina, hospital— hay muchas personas: el pedido de
   una borraba la reserva de otra. Ahora el dueño es este número aleatorio
   (UUID v4, 122 bits): no lleva datos personales ni depende de la red, y
   dura lo que la pestaña, que es lo que dura una compra. No sirve para nada
   más: los límites anti-abuso del servidor siguen contando por IP. El
   formato y la generación viven en visitante.js, el mismo contrato que
   valida el servidor. Con el almacenamiento bloqueado vive en memoria. */
const Visitante = {
  LLAVE: 'vq_visitante',
  enMemoria: null,
  id() {
    return visitanteDeSesion({
      leer: () => Memoria.leer(this.LLAVE, false) ?? this.enMemoria,
      escribir: v => { this.enMemoria = v; Memoria.escribir(this.LLAVE, v, false); }
    });
  }
};

/* ── Envío cotizado ─────────────────────────────────────────────────────
   La última cotización de envío que dio el SERVIDOR, para que el desglose del
   Asesor y el del carrito digan el mismo número. Caduca a las seis horas: una
   tarifa de anteayer es peor que no tener tarifa, porque se dice con la misma
   seguridad. */
const Envio = {
  dato: null,
  secuencia: 0,
  recordar(d) {
    this.dato = { ...d, revision: nucleoCarrito.snapshot().revision,
      direccion: Comprador.datos.direccion, cuando: Date.now() };
  },
  vigente() {
    const d = this.dato;
    if (!d || d.revision !== nucleoCarrito.snapshot().revision ||
        d.direccion !== Comprador.datos.direccion || d.cp !== Comprador.datos.cp ||
        Date.now() - d.cuando > 6 * 60 * 60 * 1000) return null;
    return d;
  },
  olvidar() { this.dato = null; this.secuencia++; }
};

/* La consulta que alimenta al veredicto de pago. Devuelve `{status, body}` en
   vez de lanzar: el módulo de veredicto tiene que distinguir un 404 —«ese
   folio no existe», que es concluyente— de un fallo de red, que solo significa
   «vuelve a intentarlo». Confundirlos borraría el carrito de alguien que sí
   pagó, o daría por bueno un folio inventado. */
async function consultarPedido(folio) {
  const ctrl = new AbortController();
  const reloj = setTimeout(() => ctrl.abort(), 10000);
  try {
    const r = await fetch(
      CFG.backend + '/api/pedido/' + encodeURIComponent(folio),
      { signal: ctrl.signal }
    );
    const body = r.status === 200 ? await r.json().catch(() => null) : null;
    return { status: r.status, body };
  } finally { clearTimeout(reloj); }
}

/* Cotiza el envío contra el SERVIDOR y lo recuerda. El costo y la fecha los
   decide envios.js —el mismo motor que usa el Asesor—: aquí solo se guarda lo
   que respondió. Devuelve la opción recomendada, o null si no se pudo. */
async function solicitarEnvio(cp) {
  if (!/^\d{5}$/.test(String(cp || ''))) return null;
  const snapshot = Carrito.capturar();
  const direccion = Comprador.datos.direccion;
  const cpComprador = Comprador.datos.cp;
  const secuencia = ++Envio.secuencia;
  const ctrl = new AbortController();
  const reloj = setTimeout(() => ctrl.abort(), 12000);
  try {
    const r = await fetch(CFG.backend + '/api/envio', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ cp_destino: String(cp), items: snapshot.items,
        direccion_destino: direccion || undefined }),
      signal: ctrl.signal
    });
    const d = await r.json();
    if (secuencia !== Envio.secuencia || !vigenteCarrito(snapshot) ||
        cpComprador !== Comprador.datos.cp || direccion !== Comprador.datos.direccion) return null;
    if (!r.ok || !d.ok) return { error: d.error || 'No se pudo calcular el envío.' };
    if (String(d.destino?.cp) !== cp || !Array.isArray(d.opciones)) return null;
    const rec = d.opciones.find(o => o.recomendada) || d.opciones[0];
    if (!rec || !Number.isSafeInteger(rec.costo_centavos) || rec.costo_centavos < 0) return null;
    return { d, rec };
  } catch { return null; }
  finally { clearTimeout(reloj); }
}

function recordarEnvio(cp, rec) {
  Envio.recordar({ cp, costo_centavos: rec.costo_centavos, gratis: !!rec.envio_gratis,
    servicio: rec.servicio || '', texto: rec.texto || '' });
}

async function cotizarEnvio(cp) {
  const r = await solicitarEnvio(cp);
  if (!r?.rec) return null;
  recordarEnvio(cp, r.rec);
  pintarTotalesEnvio(r.rec.costo_centavos);
  return r.rec;
}

/* ════════════════════════════════════════════════════════════════════════════
   COMPRADOR — a quién hay que escribirle
   ───────────────────────────────────────────────────────────────────────────────
   El hueco más caro que tenía la tienda: se podía generar un link de pago sin
   pedir un solo dato de contacto. Si el pago se queda a medias —y una parte
   siempre se queda a medias— no hay a quién escribirle. El pedido existe,
   el dinero no llegó, y nadie sabe de quién era.

   Estos cinco campos son el mínimo para poder ENVIAR y para poder RESCATAR.
   Se piden en el chat, uno detrás de otro y con lo que ya se sabe relleno:
   un formulario de doce campos delante de alguien que ya decidió comprar es
   la forma más cara de perder una venta.
   ═════════════════════════════════════════════════════════════════════════════ */
const CAMPOS_COMPRADOR = [
  { id:'nombre', rotulo:'Nombre completo', tipo:'text', modo:'text',
    auto:'name', ph:'Nombre y apellido' },
  { id:'whatsapp', rotulo:'WhatsApp', tipo:'tel', modo:'numeric',
    auto:'tel-national', ph:'10 dígitos con lada' },
  { id:'email', rotulo:'Correo', tipo:'email', modo:'email',
    auto:'email', ph:'donde te llega el comprobante' },
  { id:'cp', rotulo:'Código postal', tipo:'text', modo:'numeric',
    auto:'postal-code', ph:'5 dígitos' },
  { id:'direccion', rotulo:'Calle y número, colonia y ciudad', tipo:'text', modo:'text',
    auto:'street-address', ph:'Av. Juárez 120, Centro, Pachuca' },
  { id:'referencias', rotulo:'Referencias de entrega', tipo:'text', modo:'text',
    auto:'off', ph:'opcional — portón negro, entre dos farmacias', opcional:true }
];

const Comprador = {
  /* sessionStorage, NO localStorage.
     ─────────────────────────────────────────────────────────────────────
     Aquí viven nombre, correo, WhatsApp y domicilio. En localStorage se
     quedaban indefinidamente —también después de pagar—, así que en la
     computadora de una clínica, un cibercafé o un laboratorio de la
     universidad, el siguiente que abriera el sitio encontraba el pedido
     rellenado con los datos del anterior. Un dato de contacto que sobrevive
     a su dueño es una fuga, aunque nadie la esté buscando.

     El precio es que quien vuelve la semana próxima teclea otra vez su
     dirección. Es un precio que se paga con gusto. */
  LLAVE: 'vq_comprador_v1',
  datos: { nombre:'', whatsapp:'', email:'', cp:'', direccion:'', referencias:'' },

  cargar() {
    const d = Memoria.leer(this.LLAVE);
    if (!d || typeof d !== 'object') return;
    CAMPOS_COMPRADOR.forEach(c => {
      const r = this.revisar(c.id, d[c.id]);
      if (r.ok && r.valor) this.datos[c.id] = r.valor;
    });
    /* El código postal ya se guardaba por su cuenta para el calculador del
       carrito. Si el comprador todavía no tiene, se hereda: teclearlo dos
       veces en la misma visita es justo lo que hay que evitar. */
    if (!this.datos.cp) {
      try {
        const cp = localStorage.getItem(CP_GUARDADO);
        if (/^\d{5}$/.test(String(cp || ''))) this.datos.cp = cp;
      } catch {}
    }
  },

  guardar() { Memoria.escribir(this.LLAVE, this.datos); },

  /* Se llama al confirmar el pago: cumplida su función, el contacto se va.
     El código postal se queda —lo usa el calculador de envío del carrito y
     por sí solo no identifica a nadie—. */
  olvidar() {
    this.datos = { nombre:'', whatsapp:'', email:'', cp:this.datos.cp || '',
                   direccion:'', referencias:'' };
    Memoria.borrar(this.LLAVE);
  },

  /* Normaliza y valida UN campo. Devuelve { ok, valor, error }. Es la única
     puerta por la que estos datos entran: lo que sale de aquí ya viaja al
     servidor y de ahí al aviso de Telegram. */
  revisar(id, bruto) {
    const v = String(bruto == null ? '' : bruto)
      .replace(/[\u0000-\u001F\u007F]/g, ' ').replace(/\s+/g, ' ').trim();

    if (id === 'referencias') return { ok:true, valor: v.slice(0, 140) };

    if (!v) return { ok:false, valor:'', error:'Este dato me hace falta.' };

    if (id === 'nombre') {
      if (v.length < 3 || !/[a-z\u00e1\u00e9\u00ed\u00f3\u00fa\u00f1]/i.test(v)) {
        return { ok:false, valor:'', error:'Escribe tu nombre completo.' };
      }
      return { ok:true, valor: v.slice(0, 80) };
    }

    if (id === 'whatsapp') {
      /* Mexico: diez dígitos. Se aceptan tal cual, con 52 delante, con el 1
         viejo de WhatsApp o con espacios y paréntesis, y se guardan SIEMPRE
         como 52 + diez dígitos, que es como hay que marcarlos desde fuera. */
      let n = v.replace(/\D/g, '');
      if (n.length === 13 && n.startsWith('521')) n = n.slice(3);
      else if (n.length === 12 && n.startsWith('52')) n = n.slice(2);
      else if (n.length === 11 && n.startsWith('1')) n = n.slice(1);
      if (n.length !== 10) {
        return { ok:false, valor:'', error:'Necesito los 10 dígitos, con lada.' };
      }
      return { ok:true, valor:'52' + n };
    }

    if (id === 'email') {
      const e = v.toLowerCase().slice(0, 160);
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e)) {
        return { ok:false, valor:'', error:'Ese correo no tiene forma de correo.' };
      }
      return { ok:true, valor:e };
    }

    if (id === 'cp') {
      const cp = v.replace(/\D/g, '');
      if (!/^\d{5}$/.test(cp)) {
        return { ok:false, valor:'', error:'Son 5 dígitos.' };
      }
      return { ok:true, valor:cp };
    }

    if (id === 'direccion') {
      /* Un número exterior no es un capricho: sin él la guía no se puede
         imprimir y el paquete vuelve. */
      if (v.length < 10 || !/\d/.test(v)) {
        return { ok:false, valor:'',
          error:'Falta calle CON número, colonia y ciudad.' };
      }
      return { ok:true, valor: v.slice(0, 180) };
    }

    return { ok:true, valor: v.slice(0, 180) };
  },

  fijar(id, bruto) {
    const r = this.revisar(id, bruto);
    if (r.ok) { this.datos[id] = r.valor; this.guardar(); }
    return r;
  },

  /* Qué falta para poder cobrar. El orden es el orden en que se pregunta. */
  faltantes() {
    return CAMPOS_COMPRADOR
      .filter(c => !c.opcional && !this.revisar(c.id, this.datos[c.id]).ok)
      .map(c => c.id);
  },

  completo() { return this.faltantes().length === 0; },

  telefonoBonito() {
    const n = String(this.datos.whatsapp || '').replace(/^52/, '');
    return n.length === 10 ? n.slice(0, 3) + ' ' + n.slice(3, 6) + ' ' + n.slice(6) : n;
  },

  /* Lo que viaja al servidor. Nada más: ni el historial ni el carrito, que
     el servidor recalcula por su cuenta. */
  paraServidor() {
    const d = this.datos;
    return {
      nombre: d.nombre,
      whatsapp: d.whatsapp,
      email: d.email,
      cp: d.cp,
      direccion: d.direccion,
      referencias: d.referencias || ''
    };
  }
};

/* Lo que puede entrar al hilo del modelo: sin tarjetas y sin los datos de
   entrega del comprador que haya AHORA. Se aplica al escribir cada turno, no
   al enviar: así, olvidar al comprador después no devuelve nada al modelo. */
const paraElModelo = texto => sinTarjetas(tacharEntrega(texto, Comprador.datos));

/* ── Desglose del pedido ──────────────────────────────────────────────
   Lo que el Asesor tiene que saber decir SIEMPRE, con backend o sin él. Un
   asesor que no sabe recitar el pedido que acaba de armar no es un asesor:
   es un buscador con burbujas. */
/* `sinCp` es la versión para el hilo del modelo: el importe sí, el código
   postal del comprador no. */
function desglosePedido({ sinCp = false } = {}) {
  const t = Carrito.totales();
  if (!t.lineas.length) return '';

  const e = Envio.vigente();
  const envio = e ? e.costo_centavos : t.envio;
  const total = t.subtotal + envio;

  let txt = t.lineas
    .map(l => '• **' + l.cantidad + ' × ' + l.p.nombre + '** — ' + mxn(l.linea))
    .join('\n');

  const cp = Comprador.datos.cp;
  txt += '\n\nSubtotal: **' + mxn(t.subtotal) + '**';
  if (e ? e.gratis : t.gratis) txt += '\nEnvío: **gratis**';
  else if (e) {
    txt += '\nEnvío' + (sinCp ? '' : ' a CP ' + e.cp) + ': **' + mxn(envio) + '**' +
           (e.texto ? ' · ' + e.texto : '');
  } else {
    /* Tarifa de referencia, y se dice que lo es. Prometer un número que luego
       cambia cuesta más caro que no darlo. */
    txt += '\nEnvío estimado' + (cp && !sinCp ? ' a CP ' + cp : '') + ': **' + mxn(envio) + '**';
  }
  txt += '\nTotal: **' + mxn(total) + '**';
  if (CFG.ivaIncluido) txt += '\nIVA ' + CFG.ivaTasa + '% incluido: ' + mxn(ivaDe(total));
  if (!t.gratis && !e) {
    txt += cp
      ? '\n\nEs tarifa de referencia; la fecha y el costo en firme salen al preparar tu guía.'
      : '\n\nDime tu **código postal** y te doy el costo y la fecha exactos.';
  }
  return txt;
}

/* ── Panel del carrito ───────────────────────────────────────────────────── */
function pintarDrawer() {
  const cont = $('#drawer-items'), pie = $('#drawer-pie');
  const activo = document.activeElement;
  const restaurarFoco = $('#drawer').contains(activo) && activo !== $('#drawer-x');
  const skuActivo = activo?.closest('.ci')?.dataset.sku;
  const t = Carrito.totales();
  const envioAutorizado = Envio.vigente();
  const costo = envioAutorizado?.costo_centavos ?? t.envio;
  const total = t.subtotal + costo;

  if (nucleoCarrito.porRevisar) {
    cont.innerHTML = '<div class="vacio" role="status"><p>No pudimos leer el carrito guardado. Puedes empezar un carrito nuevo o pedir ayuda por WhatsApp.</p></div>';
    pie.innerHTML = '<button class="btn" data-reiniciar-carrito>Empezar un carrito nuevo</button>' +
      '<a class="btn ghost" id="ayuda-carrito" target="_blank" rel="noopener" href="' +
      esc(urlWhatsApp('Hola Valquiria, necesito ayuda para revisar mi carrito y cualquier pedido anterior.')) +
      '">Pedir ayuda por WhatsApp</a>';
    if (restaurarFoco) pie.querySelector('[data-reiniciar-carrito]').focus({ preventScroll: true });
    return;
  }

  if (!t.lineas.length) {
    cont.innerHTML = `
      <div class="vacio">
        <p>Tu carrito está vacío.<br>¿Quieres que el Asesor te arme el pedido?</p>
        <button class="btn ia abrir-asesor"><span>Hablar con el Asesor</span></button>
      </div>`;
    pie.innerHTML = `<a class="btn ghost" href="/catalogo/" data-cierra-drawer><span>Ver catálogo</span></a>`;
    if (restaurarFoco) $('#drawer-x').focus({ preventScroll: true });
    return;
  }

  cont.innerHTML = t.lineas.map(l => `
    <div class="ci" data-sku="${esc(l.p.sku)}">
      <img src="${esc(l.p.img)}" alt="" loading="lazy">
      <div class="ci-info">
        <h4>${esc(l.p.nombre)}</h4>
        <span class="ci-p">${mxn(l.linea)}</span>
        <div class="ci-ctl">
          <button data-d="-1" aria-label="Quitar uno">−</button>
          <span>${l.cantidad}</span>
          <button data-d="1" aria-label="Agregar uno">+</button>
          <button class="ci-quitar" data-quitar>Quitar</button>
        </div>
      </div>
    </div>`).join('');

  pie.innerHTML = `
    <div class="tot-l"><span>Subtotal</span><span>${mxn(t.subtotal)}</span></div>
    <div class="tot-l"><span>Envío</span><span id="env-costo">${costo === 0 ? 'Gratis' : mxn(costo)}</span></div>
    ${t.gratis || envioAutorizado ? '' : `<div class="tot-envio">Te faltan ${mxn(t.falta)} para envío gratis</div>`}
    <div class="tot-l grande"><span>Total</span><span id="env-total">${mxn(total)}</span></div>
    ${CFG.ivaIncluido ? `<div class="tot-iva" id="tot-iva">IVA ${CFG.ivaTasa}% incluido: ${mxn(ivaDe(total))}</div>` : ''}

    <!-- Calculador de envío. Va ANTES del botón de pagar a propósito: la
         pregunta "¿cuándo me llega?" se resuelve mientras el cliente todavía
         está decidiendo, no después de haberle pedido la tarjeta. -->
    <div class="env-caja">
      <label class="env-lab" for="env-cp">¿Cuándo me llega?</label>
      <div class="env-fila">
        <input id="env-cp" type="text" inputmode="numeric" autocomplete="postal-code"
               maxlength="5" placeholder="Tu código postal" aria-label="Código postal">
        <button type="button" id="env-calc">Calcular</button>
      </div>
      <div id="env-res" class="env-res" role="status" aria-live="polite"></div>
    </div>

    ${nucleoCarrito.persistente ? '' : '<p class="env-aviso" role="status">Este carrito no se conservará al cerrar o recargar.</p>'}
    <button class="btn" id="ir-pagar"><span>Pagar con Mercado Pago</span></button>
    <a class="btn ghost" id="ir-wa" href="#"><span>Cerrar por WhatsApp</span></a>
    <p class="pie-nota">
      Al continuar aceptas los <a href="#/terminos" data-cierra-drawer>términos de uso</a>.
      Pago procesado por Mercado Pago.
    </p>`;

  montarCalculadorEnvio();
  if (restaurarFoco) {
    let siguiente = activo.id ? document.getElementById(activo.id) : null;
    if (skuActivo) {
      const fila = cont.querySelector(`.ci[data-sku="${CSS.escape(skuActivo)}"]`);
      siguiente = fila?.querySelector(activo.dataset.d ? `[data-d="${activo.dataset.d}"]` : '[data-quitar]');
    }
    (siguiente || $('#drawer-x')).focus({ preventScroll: true });
  }
}

/* ── Calculador de envío ──────────────────────────────────────────────────
   El costo y la fecha los calcula el SERVIDOR, igual que los precios: aquí
   solo se pinta lo que respondió. El código postal se recuerda entre visitas
   porque nadie quiere teclearlo dos veces, y no identifica a nadie. */
const CP_GUARDADO = 'vq_cp';

function pintarTotalesEnvio(costoCentavos) {
  const costo = $('#env-costo'), total = $('#env-total');
  if (!costo || !total) return;
  const totalCentavos = Carrito.totales().subtotal + costoCentavos;
  costo.textContent = costoCentavos === 0 ? 'Gratis' : mxn(costoCentavos);
  total.textContent = mxn(totalCentavos);
  const iva = $('#tot-iva');
  if (iva) iva.textContent = `IVA ${CFG.ivaTasa}% incluido: ${mxn(ivaDe(totalCentavos))}`;
}

function montarCalculadorEnvio() {
  const campo = $('#env-cp'), boton = $('#env-calc'), salida = $('#env-res');
  if (!campo || !boton) return;
  let solicitud = 0;
  try { campo.value = Comprador.datos.cp || localStorage.getItem(CP_GUARDADO) || ''; }
  catch { /* modo privado */ }

  campo.addEventListener('input', () => {
    campo.value = campo.value.replace(/[^0-9]/g, '').slice(0, 5);
    solicitud++;
    boton.disabled = false;
    salida.textContent = '';
  });
  campo.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); calcularEnvio(); } });
  boton.addEventListener('click', calcularEnvio);
  if (campo.value && !Envio.vigente() && $('#drawer').classList.contains('on')) calcularEnvio();

  async function calcularEnvio() {
    const cp = campo.value.trim();
    if (!/^\d{5}$/.test(cp)) {
      salida.textContent = 'Escribe los 5 dígitos de tu código postal.';
      return;
    }
    const id = ++solicitud;
    salida.textContent = 'Calculando…';
    boton.disabled = true;
    const resultado = await solicitarEnvio(cp);
    if (id !== solicitud || !campo.isConnected || campo.value.trim() !== cp) return;
    boton.disabled = false;
    if (!resultado?.rec) {
      salida.textContent = resultado?.error || 'La cotización no está disponible. Vuelve a calcular.';
      return;
    }
    const { d, rec } = resultado;
    try { localStorage.setItem(CP_GUARDADO, cp); } catch { /* modo privado */ }
    Comprador.fijar('cp', cp);
    recordarEnvio(cp, rec);
    salida.innerHTML =
      `<div class="env-dest">${esc(d.destino.estado)} · CP ${esc(cp)}</div>` +
      d.opciones.map(o => `
        <div class="env-op${o.recomendada ? ' rec' : ''}">
          <div class="env-op-l"><b>${esc(o.paqueteria)} · ${esc(o.servicio)}</b><span>${esc(o.texto)}</span></div>
          <span class="env-op-p">${esc(o.costo)}</span>
        </div>`).join('') +
      (d.es_estimacion
        ? '<p class="env-nota">Precio total estimado de envío de Valquiria. La guía definitiva se confirma al prepararlo.</p>'
        : `<p class="env-nota">Precio total de envío de Valquiria, cotizado vía ${esc(d.fuente)}.</p>`);
    pintarTotalesEnvio(rec.costo_centavos);
  }
}

/* ═══════════════════════════════════════════════════════════════════════════
   BLOQUEO DE SCROLL
   ───────────────────────────────────────────────────────────────────────────
   Tres paneles pueden tapar la página —el carrito, el menú de móvil y el
   Asesor— y cualquiera de ellos necesita que el fondo deje de moverse. Antes
   cada uno escribía `body.style.overflow` por su cuenta y el que cerraba
   primero desbloqueaba a los demás; había un `if` suelto comprobando el
   carrito, que es justo el parche que deja de funcionar al aparecer el tercer
   panel. Aquí el bloqueo se pide y se suelta por NOMBRE, y solo se levanta
   cuando no queda nadie pidiéndolo.

   Lo que resuelve el `--sb`: en Windows la barra de scroll ocupa ancho real,
   así que al ocultarla el viewport se ENSANCHA ~15px de golpe. Todo lo que
   esté anclado a la derecha —el nav fijo, el botón del Asesor, el toast— da
   un salto lateral, y eso es lo que se veía «raro». La anchura no se adivina
   ni se codifica: se mide el clientWidth ANTES y DESPUÉS de bloquear, y la
   diferencia es exactamente lo que hay que devolver. Medido así da 0 solo
   cuando de verdad no hay salto —en móvil, con barras superpuestas, o si el
   navegador ya reserva el hueco con scrollbar-gutter— y entonces no se toca
   nada.
   ═══════════════════════════════════════════════════════════════════════════ */
const BloqueoScroll = {
  duenos: new Set(),

  pedir(quien) {
    if (this.duenos.has(quien)) return;
    const primero = this.duenos.size === 0;
    this.duenos.add(quien);
    if (!primero) return;

    const antes = document.documentElement.clientWidth;
    document.body.classList.add('sin-scroll');
    const salto = document.documentElement.clientWidth - antes;
    if (salto > 0) {
      document.documentElement.style.setProperty('--sb', salto + 'px');
    }
    document.addEventListener('touchmove', this.guardiaTactil, { passive: false });
  },

  soltar(quien) {
    if (!this.duenos.delete(quien) || this.duenos.size) return;
    document.body.classList.remove('sin-scroll');
    document.documentElement.style.removeProperty('--sb');
    document.removeEventListener('touchmove', this.guardiaTactil, { passive: false });
  },

  /* iOS ignora `overflow:hidden` en el body: el dedo sigue arrastrando la
     página por debajo del panel —el «rubber band»— y al soltar la sección
     que había detrás quedó en otro sitio. La única defensa es cancelar el
     gesto, pero cancelarlo TODO dejaría el hilo del chat y la lista del
     carrito igual de muertos. Así que se cancela solo lo que no ocurre
     dentro de una zona con scroll propio que además pueda moverse: si la
     zona ya está tocando su tope y el dedo insiste en esa dirección, el
     desplazamiento se lo comería la página, y ahí también se corta. */
  guardiaTactil(e) {
    if (e.touches.length > 1) return;              // pellizco para zoom: es del usuario
    const zona = e.target.closest && e.target.closest('[data-scrollable]');
    if (!zona) { e.preventDefault(); return; }
    const alto = zona.scrollHeight - zona.clientHeight;
    if (alto <= 0) { e.preventDefault(); return; }
    const y = e.touches[0].clientY;
    const dy = y - (zona._ultimoY == null ? y : zona._ultimoY);
    zona._ultimoY = y;
    const arriba = zona.scrollTop <= 0 && dy > 0;
    const abajo = zona.scrollTop >= alto - 1 && dy < 0;
    if (arriba || abajo) e.preventDefault();
  }
};

/* Al empezar a tocar se reinicia la referencia vertical de la zona: sin esto,
   el primer movimiento de un gesto nuevo se compara contra el último del
   gesto anterior y da una dirección falsa. */
addEventListener('touchstart', e => {
  const zona = e.target.closest && e.target.closest('[data-scrollable]');
  if (zona) zona._ultimoY = e.touches[0].clientY;
}, { passive: true });

/* ═══════════════════════════════════════════════════════════════════════════
   VIEWPORT VISUAL — el teclado del móvil
   ───────────────────────────────────────────────────────────────────────────
   En un teléfono hay DOS viewports y esa es la raíz de todo el problema. El
   de layout (`innerHeight`, y también `svh`/`vh`) no se entera de que el
   teclado subió: sigue midiendo la pantalla entera. El visual —el trozo que
   el usuario ve de verdad— sí se encoge. Un panel dimensionado con `svh`, o
   pegado con `bottom:0`, se queda con su mitad inferior debajo del teclado, y
   el campo de escribir es justo lo que desaparece.

   `visualViewport` es la única fuente que sabe la verdad. De ahí salen dos
   medidas que el CSS consume como variables:

     --vvh  alto realmente visible.
     --kb   cuánto teclado hay tapando por abajo. Es la resta entre el fondo
            del viewport de layout y el fondo del visual; en iOS hay que
            sumar `offsetTop` porque al enfocar un campo el sistema además
            DESPLAZA la página hacia arriba, y sin ese término el panel se va
            medio teclado de más.

   Se escriben en el <html> y no en el panel para que cualquier pieza futura
   —un modal, una hoja de filtros— pueda usarlas sin repetir esta lógica.
   ═══════════════════════════════════════════════════════════════════════════ */
const Viewport = {
  vv: window.visualViewport || null,
  UMBRAL_TECLADO: 90,   // por debajo de esto es la barra del navegador, no un teclado

  /* «Hoja» = el Asesor ocupa el ancho completo pegado abajo. El número tiene
     que ser el MISMO que el de la media query del CSS: si se separan, el JS
     bloquea el scroll en un layout que no lo necesita, o al revés. */
  esHoja: () => matchMedia('(max-width:520px)').matches,

  iniciar() {
    this.medir();
    if (this.vv) {
      /* `resize` cubre el teclado; `scroll` cubre el desplazamiento que iOS
         hace al enfocar, que no dispara resize. */
      this.vv.addEventListener('resize', () => this.medir());
      this.vv.addEventListener('scroll', () => this.medir());
    }
    addEventListener('orientationchange', () => setTimeout(() => this.medir(), 120));
    addEventListener('resize', () => { this.medir(); this.sincronizarBloqueo(); });
  },

  medir() {
    const raiz = document.documentElement;
    if (!this.vv) { raiz.style.setProperty('--vvh', innerHeight + 'px'); return; }

    const alto = this.vv.height;
    const teclado = Math.max(0, innerHeight - (alto + this.vv.offsetTop));

    const hayTeclado = teclado > this.UMBRAL_TECLADO;
    raiz.style.setProperty('--vvh', Math.round(alto) + 'px');
    raiz.style.setProperty('--kb', Math.round(hayTeclado ? teclado : 0) + 'px');
    document.body.classList.toggle('teclado', hayTeclado);

    /* El panel acaba de encogerse para dejarle sitio al teclado, así que el
       final del hilo quedó fuera de cuadro. Se vuelve a bajar aquí —y no solo
       al enfocar— porque el teclado también aparece y desaparece por cuenta
       propia: al girar el teléfono, o con el autocompletado del sistema. */
    if (hayTeclado && Asesor.abierto) Asesor.fin();
  },

  /* El Asesor tapa la pantalla entera solo en modo hoja. En escritorio es un
     panel de esquina y congelar la página detrás sería un estorbo, no una
     mejora — por eso el bloqueo se pide según el layout y se revisa cuando la
     ventana cambia de tamaño o gira. */
  sincronizarBloqueo() {
    if (Asesor.abierto && this.esHoja()) BloqueoScroll.pedir('asesor');
    else BloqueoScroll.soltar('asesor');
  }
};

let disparadorDrawer = null;
let fondoDrawer = [];
function abrirDrawer(v) {
  const drawer = $('#drawer'), velo = $('#velo');
  if (drawer.classList.contains('on') === v) return;
  drawer.classList.toggle('on', v);
  velo.classList.toggle('on', v);
  drawer.inert = !v;
  drawer.setAttribute('aria-hidden', String(!v));
  if (v) {
    disparadorDrawer = document.activeElement;
    fondoDrawer = [...document.body.children].filter(el => el !== drawer && el !== velo && !el.inert);
    for (const elemento of fondoDrawer) elemento.inert = true;
    BloqueoScroll.pedir('drawer');
    $('#drawer-x').focus({ preventScroll: true });
  } else {
    for (const elemento of fondoDrawer) elemento.inert = false;
    fondoDrawer = [];
    BloqueoScroll.soltar('drawer');
    const foco = disparadorDrawer?.isConnected && disparadorDrawer !== document.body ? disparadorDrawer : $('#cart-btn');
    foco.focus({ preventScroll: true });
    disparadorDrawer = null;
  }
}

function contenerTabDrawer(e) {
  const drawer = $('#drawer');
  const controles = [...drawer.querySelectorAll('button:enabled, a[href], input:enabled')].filter(el => el.getClientRects().length);
  if (!controles.length) return;
  const activo = controles.indexOf(document.activeElement);
  const punto = activo < 0 ? (e.shiftKey ? 0 : -1) : activo;
  const siguiente = (punto + (e.shiftKey ? -1 : 1) + controles.length) % controles.length;
  e.preventDefault();
  controles[siguiente].focus();
}

/* ── Pedido en texto, para WhatsApp ───────────────────────────────────────
   El cliente abre WhatsApp con el pedido ya escrito: cantidades, importes,
   total y folio. Del otro lado se responde, no se transcribe. */
function folio() {
  return 'VQ-' + Date.now().toString(36).toUpperCase().slice(-6);
}

function textoPedido(f) {
  const t = Carrito.totales();
  if (!t.lineas.length) {
    return 'Hola Valquiria, me gustaría recibir asesoría sobre sus productos.';
  }
  const l = t.lineas.map(x =>
    `• ${x.cantidad} × ${x.p.nombre} — ${mxn(x.linea)}`).join('\n');
  /* Los datos de entrega ya tecleados viajan con el pedido: del otro lado se
     responde, no se vuelve a preguntar lo que el cliente ya escribió. */
  const d = Comprador.datos;
  const entrega = [
    d.nombre ? `Nombre: ${d.nombre}` : '',
    d.cp ? `CP: ${d.cp}` : '',
    d.direccion ? `Dirección: ${d.direccion}` : ''
  ].filter(Boolean).join('\n');

  return 'Hola Valquiria, quiero confirmar este pedido:\n\n' + l +
    `\n\nSubtotal: ${mxn(t.subtotal)}` +
    `\nEnvío: ${t.gratis ? 'gratis' : mxn(t.envio)}` +
    `\nTotal: ${mxn(t.total)}` +
    (entrega ? `\n\n${entrega}` : '') +
    `\n\nFolio: ${f}`;
}

const urlWhatsApp = txt => `https://wa.me/${CFG.whatsapp}?text=${encodeURIComponent(txt)}`;

/* ── Checkout ─────────────────────────────────────────────────────────────
   Al servidor se le mandan SKUs y cantidades, nunca precios: los importes se
   recalculan allá contra el catálogo. Un carrito manipulado desde la consola
   no puede cambiar lo que se cobra. */
/* El viaje a Mercado Pago se hace en la MISMA pestaña, a propósito. Abrir
   una segunda con `window.open` parece más amable y en un iPhone es lo
   contrario: o la bloquea el navegador —porque la llamada llega después de
   un `await` y ya no cuenta como gesto del usuario— o deja al comprador con
   dos pestañas y sin saber en cuál está su pedido. Ir en la misma solo es
   seguro si el estado está escrito ANTES de saltar, y eso es justo lo que
   hace `guardarAntesDeSaltar`. */
const PAGO_EN_CURSO = 'vq_pago_en_curso';
const Intentos = crearIntentosCheckout({
  almacen: almacenLocal(),
  revisiones: revisionesLocales,
  bloquear: navigator.locks ? fn => navigator.locks.request(LLAVE_INTENTOS, fn) : null
});

/* El único destino al que este sitio manda a alguien fuera de sí mismo por
   dinero es Mercado Pago. Comprobarlo cuesta cuatro líneas y cierra la puerta
   a que una respuesta del backend —o algo que se cuele en ella— convierta el
   botón de pagar en un redirector abierto hacia una pasarela falsa. */
const HOSTS_MP = ['mercadopago.com', 'mercadopago.com.mx', 'mercadolibre.com',
                  'mercadolibre.com.mx', 'mercadopago.com.ar'];

function esLinkDeMercadoPago(url) {
  try {
    const u = new URL(String(url), location.origin);
    if (u.protocol !== 'https:') return false;
    return HOSTS_MP.some(h => u.hostname === h || u.hostname.endsWith('.' + h));
  } catch { return false; }
}

function guardarAntesDeSaltar(datos) {
  Asesor.recordar();
  Comprador.guardar();
  Memoria.escribir(PAGO_EN_CURSO, { ...datos, cuando: Date.now() });
}

function vigenteCarrito(snapshot) {
  const actual = Carrito.capturar();
  return !nucleoCarrito.porRevisar && actual.revision === snapshot.revision && actual.persistente === snapshot.persistente;
}

async function checkoutVigente(snapshot, comprador) {
  const actual = await Carrito.confirmar();
  return actual.persistente && actual.revision === snapshot.revision &&
    JSON.stringify(comprador) === JSON.stringify(Comprador.paraServidor());
}

/**
 * Guarda el desglose que devolvió el servidor y responde si el total que el
 * cliente tenía delante cambió. Devolver `null` significa «lo que se enseñaba
 * ya era correcto»; devolver un objeto significa «hay que enseñarle esto
 * antes de cobrarle».
 */
function adoptarDesgloseDelServidor(d) {
  if (!d || !Number.isInteger(d.total_centavos)) return null;

  const t = Carrito.totales();
  const e = Envio.vigente();
  const antes = t.subtotal + (e?.costo_centavos ?? t.envio);

  if (d.envio && /^\d{5}$/.test(String(d.envio.cp || '')) &&
      Number.isSafeInteger(d.envio.costo_centavos) && d.envio.costo_centavos >= 0) {
    Envio.secuencia++;
    Envio.recordar({
      cp: String(d.envio.cp),
      costo_centavos: d.envio.costo_centavos,
      gratis: !!d.envio.gratis,
      servicio: d.envio.servicio || '',
      texto: d.envio.texto || ''
    });
    pintarTotalesEnvio(d.envio.costo_centavos);
  }

  if (antes === d.total_centavos) return null;
  return {
    total: mxn(d.total_centavos),
    totalAntes: mxn(antes),
    envio: d.envio && d.envio.gratis ? 'gratis' : mxn(d.envio_centavos)
  };
}

// Compartida por TODOS los botones; desactivar sólo uno permite dos POST.
let pagoEnVuelo = false;

async function irAPagar(boton) {
  if (pagoEnVuelo) return;
  Carrito.sincronizar();
  if (nucleoCarrito.porRevisar) { abrirDrawer(true); return; }
  const t = Carrito.totales();
  if (!t.lineas.length) return;

  /* SIN CONTACTO NO HAY LINK. Es la regla que le faltaba a la tienda: un
     pago que se queda a medias sin nombre ni WhatsApp es un pedido del que
     no se puede rescatar nada. El servidor también lo exige —esta
     comprobación es por cortesía, no por seguridad—, pero pedirlo aquí
     evita el viaje y deja al Asesor haciendo la pregunta, que es su oficio. */
  const faltan = Comprador.faltantes();
  if (faltan.length) {
    abrirDrawer(false);
    Asesor.abrir();
    Asesor.pedirDatos(faltan);
    return;
  }

  const original = boton ? boton.innerHTML : '';
  let reloj;
  pagoEnVuelo = true;

  try {
    if (boton) { boton.innerHTML = '<span>Generando link…</span>'; boton.disabled = true; }
    const snapshot = await Carrito.confirmar();
    const comprador = Comprador.paraServidor();
    if (!snapshot.persistente) throw new Error('intento_no_persistente');
    if (!snapshot.items.length) throw new Error('checkout_obsoleto');
    const vigente = () => checkoutVigente(snapshot, comprador);
    const preparado = await Intentos.preparar(snapshot, comprador, Visitante.id());
    if (!preparado) throw new Error('intento_por_conciliar');
    const pedidoAnterior = !mismosItemsCheckout(preparado.snapshot.items, snapshot.items);
    const intento = await Intentos.iniciar(preparado.id, vigente, pedidoAnterior);
    if (!intento || !await vigente()) throw new Error('checkout_obsoleto');
    const ctrl = new AbortController();
    reloj = setTimeout(() => ctrl.abort(), CFG.timeoutMs);
    let r, data;
    try {
      r = await fetch(CFG.backend + '/api/pago', {
        method: 'POST', headers: { 'Content-Type': 'application/json', 'Idempotency-Key': intento.id },
        body: JSON.stringify({ items: intento.snapshot.items, comprador, visitante: intento.visitante,
          ...(intento.soloConsulta ? { recuperar_intento: true } : {}) }),
        signal: ctrl.signal
      });
      data = await r.json();
    } catch (error) {
      await Intentos.registrarRespuesta(intento.id, null, false).catch(() => {});
      throw error;
    }
    const enlaceValidado = r.ok && esLinkDeMercadoPago(data?.url) && !!folioDeLaUrl(data?.folio);
    const terminal = data?.estado_intento === 'terminal' && data.intento_confirmado === intento.id;
    if (!await Intentos.registrarRespuesta(intento.id, data, enlaceValidado)) throw new Error('checkout_obsoleto');

    // La orden puede existir aunque el carrito cambie. El intento se conserva.
    if (!await vigente()) throw new Error('checkout_obsoleto');
    if (terminal) throw new Error('terminal');
    if (pedidoAnterior) throw new Error(enlaceValidado ? 'intento_anterior_recuperado' : 'intento_por_conciliar');

    /* El servidor dice QUÉ dato le falta. Se convierte en la siguiente
       pregunta del Asesor, no en un error rojo sin salida. */
    if (r.status === 400 && Array.isArray(data?.faltan) && data.faltan.length) {
      if (boton) { boton.innerHTML = original; boton.disabled = false; }
      abrirDrawer(false);
      Asesor.abrir();
      Asesor.pedirDatos(data.faltan.filter(id => CAMPOS_COMPRADOR.some(c => c.id === id)));
      return;
    }

    if (!enlaceValidado) {
      const estado = data?.estado_intento;
      const error = new Error(['incierto', 'en_curso'].includes(estado) ? estado : 'checkout_no_disponible');
      if (error.message === estado) error.mensaje = data.error;
      else if (r.status === 503 && typeof data?.error === 'string') error.detalle = data.error.slice(0, 350);
      throw error;
    }

    /* EL TOTAL DE LA PANTALLA SE SUSTITUYE POR EL DEL SERVIDOR, Y SI CAMBIA,
       NO SE SALTA.
       ────────────────────────────────────────────────────────────────────
       El servidor cotiza el envío por código postal; el carrito, mientras no
       se calcula, enseña una tarifa de referencia. Cuando no coincidían, el
       cliente veía $536.83 en la página y $551.83 en el banco. Quince pesos
       de diferencia y toda la confianza: el importe de la pasarela
       desmintiendo al del sitio.

       Ahora el desglose del servidor entra al mismo sitio del que sale el que
       se enseña, y si el total cambió se enseña el bueno y se espera un
       segundo toque. El link ya está creado: confirmar no genera otro. */
    const listo = { url: data.url, folio: data.folio, total: data.total || '', snapshot, comprador,
      snapshotCompra: intento.snapshot, id: intento.id };
    const cambio = adoptarDesgloseDelServidor(data.desglose);

    if (cambio) {
      abrirDrawer(false);
      Asesor.abrir();
      const ajuste = desglose =>
        'Con tu código postal el envío queda en **' + cambio.envio + '**, así que ' +
        'el total es **' + cambio.total + '** y no ' + cambio.totalAntes + '.\n\n' +
        desglose + '\n\nEs el importe exacto que vas a ver en Mercado Pago. ¿Lo confirmo?';
      Asesor.decir(ajuste(desglosePedido()), ajuste(desglosePedido({ sinCp: true })));
      Asesor.acciones([
        { tipo:'pago_listo', rotulo:'Confirmar y pagar ' + cambio.total, pago: listo },
        { tipo:'carrito' }
      ]);
      return;
    }

    guardarAntesDeSaltar({
      folio: listo.folio,
      total: listo.total,
      items: listo.snapshotCompra.items, snapshot: listo.snapshotCompra, id: listo.id
    });
    location.href = listo.url;
  } catch (e) {
    if (boton) { boton.innerHTML = original; boton.disabled = false; }
    /* Sin popup automático: se ofrece el botón y lo toca quien quiera. Un
       `window.open` disparado por código después de una espera es
       exactamente lo que Safari bloquea. */
    abrirDrawer(false);
    Asesor.abrir();
    const mensajes = {
      checkout_obsoleto: 'Tu carrito cambió durante el checkout. Si se generó un enlace, corresponde al intento anterior.',
      intento_por_conciliar: 'Hay un intento anterior por conciliar. Conservamos tu carrito. Escríbenos para revisar ese intento.',
      intento_anterior_recuperado: 'Recuperamos el enlace de tu pedido anterior. Si quieres revisarlo, escríbenos por WhatsApp.',
      intentos_por_revisar: 'No pudimos comprobar si ya se inició un pago en este navegador. Tu carrito sigue guardado. Escríbenos por WhatsApp para revisar el pedido.',
      intento_no_persistente: 'No pudimos guardar la identidad de esta compra. Conservamos el carrito en esta página.',
      terminal: 'El intento anterior ya concluyó. Puedes iniciar otra compra si quieres volver a pedir estos productos.'
    };
    const msg = mensajes[e.message] || e.mensaje ||
      'No pude generar el link de pago en este momento. Tu carrito sigue aquí.' + (e.detalle ? ' ' + e.detalle : '');
    Asesor.burbuja('bot', md(msg + '\n\n' + desglosePedido()));
    const revisar = ['incierto', 'intento_por_conciliar', 'intentos_por_revisar', 'intento_anterior_recuperado'].includes(e.message);
    const acciones = [{ tipo:'whatsapp', rotulo: revisar ? 'Revisar por WhatsApp' : 'Cerrar por WhatsApp',
      texto: revisar ? 'Hola Valquiria, quisiera revisar el estado de un intento de pago anterior.' : textoPedido(folio()) }];
    if (!revisar && e.message !== 'intento_no_persistente') acciones.push({ tipo:'pago' });
    Asesor.acciones(acciones);
    Asesor.recordar();
  } finally {
    clearTimeout(reloj);
    if (boton) { boton.innerHTML = original; boton.disabled = false; }
    pagoEnVuelo = false;
  }
}

/* ── La vuelta de Mercado Pago ─────────────────────────────────────────────
   El momento más frágil de la compra: el cliente vuelve de un dominio ajeno a
   un documento recién cargado, y lo único que trae consigo son unos
   parámetros en la URL.

   La decisión de QUÉ creer no vive aquí: vive en `veredicto-pago.js`, sin DOM
   y sin red, para que `npm test` pueda ejecutarla contra el ataque real en vez
   de comprobar que el código «parece» correcto. Aquí solo queda lo que hay
   que pintar. */
let graciasAtendido = false;

async function recibirDePago() {
  if (graciasAtendido) return;
  graciasAtendido = true;

  const enCurso = Memoria.leer(PAGO_EN_CURSO);
  const params = parametrosVisita();
  const folioPrevio = folioDeLaUrl(params.get('external_reference')) ||
                      folioDeLaUrl(enCurso?.folio);

  /* Nadie viene de pagar: alguien abrió /gracias a pelo, o llegó por un enlace
     viejo. Aquí NO se dice nada. */
  if (!folioPrevio && !enCurso) return;

  const ROTULO = {
    aprobado: 'Pago confirmado',
    pendiente: 'Confirmando el pago',
    revision: 'Pago en revisión',
    fallo: 'El pago no se completó',
    'sin-verificar': 'No pudimos verificar el pago'
  };

  /* La cabecera de la vista también es una afirmación. Dejarla en «Gracias,
     tu pedido ya está con nosotros» mientras el recuadro de abajo dice «no
     pudimos verificar el pago» es la misma mentira, escrita más grande. */
  const CABECERA = {
    aprobado: ['Pedido recibido', 'Gracias. Tu pedido ya está con nosotros.',
      'Te escribimos por correo con el número de guía en cuanto salga. Si algo ' +
      'no cuadra, escríbenos y lo resolvemos con una persona, no con un formulario.'],
    pendiente: ['Pago en proceso', 'Estamos confirmando tu pago.',
      'Mercado Pago todavía no lo confirma. Puede tardar unos minutos —y con ' +
      'SPEI o pago en efectivo, más—. No vuelvas a pagar: te avisamos en cuanto ' +
      'se acredite.'],
    revision: ['Pago en revisión', 'Estamos revisando tu pago.',
      'El importe cobrado no coincide con el del pedido, así que lo mira una ' +
      'persona antes de mover nada. No vuelvas a pagar: escríbenos con tu folio ' +
      'y lo resolvemos hoy.'],
    fallo: ['Pago no completado', 'El pago no se completó.',
      'Tu pedido sigue guardado tal como lo dejaste. Puedes reintentar el link ' +
      'o cerrarlo por WhatsApp con una persona.'],
    'sin-verificar': ['Sin confirmar', 'No pudimos confirmar tu pago.',
      'No hemos tocado tu pedido. Si ya pagaste, escríbenos con tu folio y lo ' +
      'verificamos a mano; si no, puedes reintentar el link.']
  };

  const pintarCabecera = estado => {
    const c = CABECERA[estado];
    if (!c) return;
    const mono = $('#gracias-mono'), titulo = $('#gracias-titulo'), intro = $('#gracias-intro');
    if (mono) mono.textContent = c[0];
    if (titulo) titulo.textContent = c[1];
    if (intro) intro.textContent = c[2];
    /* «Lo que sigue» describe una compra hecha: preparar, empacar, mandar la
       guía. Solo tiene sentido con el pago confirmado. */
    const siguiente = $('#gracias-siguiente');
    if (siguiente) siguiente.hidden = estado !== 'aprobado';
  };

  const slot = $('#gracias-estado');
  const pintarSlot = (estado, folio, desglose) => {
    if (!slot) return;
    slot.innerHTML =
      '<div class="gr-estado gr-' + estado + '">' +
        '<span class="mono">' + esc(ROTULO[estado] || '') + '</span>' +
        (folio ? '<b>Folio ' + esc(folio) + '</b>' : '') +
      '</div>' +
      (desglose ? '<div class="gr-desglose">' + md(desglose) + '</div>' : '');
  };

  /* Mientras se pregunta, se dice que se está preguntando. Es la diferencia
     entre una pantalla que espera y una pantalla que miente. */
  pintarSlot('pendiente', folioPrevio, '');
  pintarCabecera('pendiente');
  Asesor.saludado = true;
  Asesor.abrir();
  const esperando = Asesor.burbuja('bot', md(
    'Estoy **confirmando tu pago** con Mercado Pago' +
    (folioPrevio ? ', folio **' + folioPrevio + '**' : '') + '. Un momento…'));

  const { estado, folio, pedido } = await decidirVeredicto({
    params,
    enCurso,
    consultar: consultarPedido
  });

  if (esperando) esperando.remove();

  const intento = Intentos.porFolio(folio) || (enCurso?.folio === folio ? enCurso : null);
  let revisar = false;
  if (estado === 'aprobado') {
    const r = await Carrito.conciliar(folio, pedido?.folio === folio ? intento?.snapshot : null);
    revisar = r.revisar;
    if (r.aplicada) Envio.olvidar();
    if (intento && enCurso?.id && intento.id === enCurso.id) Comprador.olvidar();
  }
  if (intento?.id && pedido?.folio === folio && ['aprobado', 'fallo'].includes(estado)) {
    await Intentos.cerrarPorFolio(intento.id, folio).catch(() => {});
  }

  const desglose = estado === 'aprobado' ? '' : desglosePedido();
  pintarSlot(estado, folio, desglose);
  pintarCabecera(estado);

  const mensaje =
    estado === 'aprobado'
      ? '**Pago confirmado.**' + (folio ? ' Tu folio es **' + folio + '**.' : '') +
        (revisar ? '\n\nConservé las líneas que necesitan revisión antes de reconciliar el carrito.' : '') +
        '\n\nTe llega el comprobante de Mercado Pago al correo y la guía en cuanto salga.'
    : estado === 'fallo'
      ? 'El pago no se completó, así que **aquí sigue tu pedido** tal como lo dejaste:' +
        (desglose ? '\n\n' + desglose : '') +
        '\n\nPodemos reintentar el link o cerrarlo por WhatsApp, como prefieras.'
    : estado === 'revision'
      ? 'Tu pago entró, pero **el importe no coincide** con el del pedido, así ' +
        'que lo estamos revisando a mano antes de mover nada. **No vuelvas a ' +
        'pagar**: escríbenos con tu folio' +
        (folio ? ' **' + folio + '**' : '') + ' y lo resolvemos hoy.'
    : estado === 'pendiente'
      ? 'Mercado Pago **todavía no confirma** tu pago' +
        (folio ? ', folio **' + folio + '**' : '') +
        '. Puede tardar unos minutos —y con SPEI o pago en efectivo, más—. ' +
        '**No vuelvas a pagar**: en cuanto se confirme te escribimos.' +
        (desglose ? '\n\nTu pedido sigue guardado:\n\n' + desglose : '')
      : 'No pude confirmar el pago' +
        (folio ? ' del folio **' + folio + '**' : '') +
        '. **No he tocado tu pedido**: sigue tal cual.' +
        (desglose ? '\n\n' + desglose : '') +
        '\n\nSi ya pagaste, escríbenos con tu folio y lo verificamos a mano; ' +
        'si no, puedes reintentar el link.';

  Asesor.burbuja('bot', md(mensaje));

  /* Los botones se eligen por el riesgo de cada estado. Ofrecer «Pagar» a
     quien puede haber pagado ya es invitarlo a pagar dos veces. */
  if (estado === 'fallo' && Carrito.piezas() > 0) {
    Asesor.acciones([{ tipo: 'pago' }, { tipo: 'whatsapp' }, { tipo: 'carrito' }]);
  } else if (estado !== 'aprobado') {
    Asesor.acciones([
      { tipo: 'whatsapp', rotulo: 'Escribir por WhatsApp',
        texto: 'Hola Valquiria, quiero confirmar el estado de mi pedido' +
               (folio ? ' con folio ' + folio : '') + '.' },
      { tipo: 'carrito' }
    ]);
  }
  Asesor.recordar();

  if (enCurso?.folio === folio && ['aprobado', 'fallo'].includes(estado)) Memoria.borrar(PAGO_EN_CURSO);
}

/* ═══════════════════════════════════════════════════════════════════════════
   CATÁLOGO
   ═══════════════════════════════════════════════════════════════════════════ */
function pintarCatalogo() {
  const grid = $('#grid');
  if (!grid || grid.dataset.listo) return;
  grid.dataset.listo = '1';

  /* /catalogo/ llega con las tarjetas ya escritas en HTML (indexables y
     visibles sin JavaScript), generadas con la MISMA plantilla. Aquí solo se
     hidratan; si la rejilla viene vacía, se pinta. */
  if (!grid.querySelector('.card')) grid.innerHTML = PRODUCTOS.map(tarjetaProducto).join('');
  grid.querySelectorAll('.buy[hidden]').forEach(b => { b.hidden = false; });

  /* La impresión por capas de cada tarjeta se conserva, pero solo para las
     que todavía no se ven: una tarjeta ya visible no se borra para volver a
     imprimirse, y sin escena o con movimiento reducido se quedan completas. */
  const sinMovimiento = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (sinMovimiento || !('IntersectionObserver' in window)) return;
  const io = new IntersectionObserver(es => {
    es.forEach(en => {
      if (!en.isIntersecting) return;
      io.unobserve(en.target);
      const m = en.target.querySelector('.media');
      let s = 0; const N = 30;
      m.style.setProperty('--scan', 1);
      const iv = setInterval(() => {
        s++; const f = s / N;
        m.style.setProperty('--built', (f * 100) + '%');
        m.style.setProperty('--f', f.toFixed(3));
        if (s >= N) { clearInterval(iv); m.style.setProperty('--scan', 0); }
      }, 35);
    });
  }, { threshold: .3 });
  grid.querySelectorAll('.card').forEach(c => {
    if (c.getBoundingClientRect().top < innerHeight) return;
    const m = c.querySelector('.media');
    m.style.setProperty('--built', '0%'); m.style.setProperty('--f', 0);
    io.observe(c);
  });
}

/* ═══════════════════════════════════════════════════════════════════════════
   ROUTER
   ═══════════════════════════════════════════════════════════════════════════ */
/* Destinos públicos de cada ruta para las páginas que no son la SPA. */
const URL_LIMPIA = {
  '/': '/', '/dental': '/dental/', '/ia': '/ia/', '/3d': '/3d/', '/pack': '/pack/',
  '/lux': '/llum/', '/llum': '/llum/', '/catalogo': '/catalogo/', '/filosofia': '/#filosofia',
  '/contacto': '/#contacto', '/privacidad': '/#privacidad', '/terminos': '/#terminos',
  '/gracias': '/#/gracias'
};

const RUTAS = {
  '/':           { vista:'v-hub',        fig:'valquiria', tope:1,    lado:1,  titulo:'Valquiria Inc. | Manufactura Aditiva, Tecnología Dental e IA' },
  '/dental':     { vista:'v-dental',     fig:'diente',    tope:1,    lado:-1, titulo:'Valquiria Dental — Modelos anatómicos con nervio sintético' },
  '/ia':         { vista:'v-ia',         fig:'cyborg',    tope:.94,  lado:1,  titulo:'Valquiria IA — Automatización y consultoría en inteligencia artificial' },
  '/3d':         { vista:'v-3d',         fig:'engrane',   tope:.62,  lado:-1, titulo:'Valquiria 3D — Prototipado y manufactura aditiva' },
  /* El tope subió de .55 a .88: la charola nueva es baja y con .55 el corte
     caía antes de la cavidad y el sello — se veía una losa, no un empaque.
     Con .88 todo el detalle imprime y la esquina alta queda en obra. */
  '/pack':       { vista:'v-pack',       fig:'empaque',   tope:.88,  lado:1,  titulo:'Valquiria Pack — Empaque termoformado a la medida' },
  /* Valquiria Llum (antes Lux). `/lux` se conserva como alias histórico de la
     misma vista; `v-lux` y `lampara` son identificadores técnicos. */
  '/llum':       { vista:'v-lux',        fig:'lampara',   tope:.68,  lado:-1, titulo:'Valquiria Llum — Iluminación impresa' },
  '/lux':        { vista:'v-lux',        fig:'lampara',   tope:.68,  lado:-1, titulo:'Valquiria Llum — Iluminación impresa' },
  '/catalogo':   { vista:'v-catalogo',   fig:null, titulo:'Catálogo — Valquiria Dental' },
  /* Mercado Pago devuelve al cliente aquí después de pagar. */
  '/gracias':    { vista:'v-gracias',    fig:null, titulo:'Gracias por tu pedido — Valquiria Inc.' },
  '/filosofia':  { vista:'v-filosofia',  fig:null, titulo:'Filosofía — Valquiria Inc.' },
  '/contacto':   { vista:'v-contacto',   fig:null, titulo:'Contacto — Valquiria Inc.' },
  '/privacidad': { vista:'v-privacidad', fig:null, titulo:'Aviso de privacidad — Valquiria Inc.' },
  '/terminos':   { vista:'v-terminos',   fig:null, titulo:'Términos de uso — Valquiria Inc.' }
};

/* El hash puede traer cola de parámetros. Mercado Pago devuelve al cliente
   con `?collection_status=approved&payment_id=…` pegado a la URL de retorno,
   y leyendo la ruta en crudo `/gracias?collection_status=approved` no
   coincidía con ninguna ruta conocida: el visitante que ACABABA DE PAGAR
   aterrizaba en el home, sin folio y sin confirmación. Se parte una sola vez
   y se usa en los dos sitios. */
function hashPartido() {
  const frag = (location.hash || '').replace(/^#/, '');
  const i = frag.indexOf('?');
  return {
    ruta: i === -1 ? frag : frag.slice(0, i),
    cola: i === -1 ? '' : frag.slice(i + 1)
  };
}

/* Todo lo que llegue por query —del hash o del path— en un solo sitio: la
   página puente /gracias/ pasa lo suyo por el hash, pero si algún día
   Mercado Pago lo deja en el path, se lee igual. */
function parametrosVisita() {
  const p = new URLSearchParams(location.search || '');
  new URLSearchParams(hashPartido().cola).forEach((v, k) => p.set(k, v));
  return p;
}

const rutaActual = () => {
  const fragmento = hashPartido().ruta;
  const anclasHome = {
    filosofia: '/filosofia', contacto: '/contacto',
    privacidad: '/privacidad', terminos: '/terminos'
  };
  if (anclasHome[fragmento]) return anclasHome[fragmento];
  const h = fragmento || '/';
  return Object.hasOwn(RUTAS, h) ? h : '/';
};

let rutaViva = null;

/* La escena se pide la primera vez que una ruta muestra figura. Si no llega,
   la vista se queda sin pieza y todo lo demás sigue funcionando. */
let escenaIniciada = false;
function iniciarEscena(esc) {
  if (!esc || esc.inerte) return false;
  if (escenaIniciada) return true;
  try {
    esc.init();
    escenaIniciada = esc.disponible();
    return escenaIniciada;
  }
  catch (err) {
    /* Una excepción al iniciar WebGL no puede tumbar el sitio: la escena se
       da por perdida en esta visita y todo sigue sin figura. */
    console.warn('[valquiria] la escena 3D falló al iniciar; el sitio sigue sin ella:', err && err.message);
    window.VQ.escena = ESCENA_INERTE;
    escenaPedida = Promise.resolve(null);
    return false;
  }
}

async function conEscena(clave, fn) {
  const esc = await cargarEscena();
  if (rutaViva !== clave || rutaActual() !== clave || !iniciarEscena(esc)) return;
  fn(esc);
}

/* La lectura de capas sale de la geometría real de la pieza, así que se
   escribe cuando la escena existe, no antes. */
function pintarLecturaCapas(R, esc) {
  const vista = document.getElementById(R.vista);
  const lectura = vista && vista.querySelector('[data-capas]');
  if (!lectura || !R.fig) return;
  const capas = esc.capasDe(R.fig);
  const hechas = Math.round((R.tope || 1) * capas);
  lectura.textContent = hechas >= capas
    ? capas + ' capas · división activa'
    : 'capa ' + hechas + ' de ' + capas;
}

function navegar(primera) {
  const clave = rutaActual();
  /* La tienda dejó de ser una vista de la SPA: vive en /catalogo/. `replace`
     para que «Atrás» vuelva a la vista anterior y no a este salto. */
  if (clave === '/catalogo') { location.replace('/catalogo/'); return; }
  if (clave === rutaViva && !primera) return;
  rutaViva = clave;
  const R = RUTAS[clave];

  /* `ir` distingue la SPA activa de una entrada histórica que debe ir a SEO.
     Se sustituye la entrada actual, sin añadir pasos al historial. El hash
     sigue gobernando la vista; no se tocan los parámetros de retorno de MP. */
  if (clave !== '/gracias') {
    const entrada = new URL(location.href);
    if (clave === '/') entrada.searchParams.delete('ir');
    else entrada.searchParams.set('ir', clave.slice(1));
    if (entrada.href !== location.href) history.replaceState(history.state, '', entrada.href);
  }

  $$('.vista').forEach(v => v.classList.toggle('on', v.id === R.vista));
  document.title = R.titulo;

  $$('[data-ruta]').forEach(a => a.classList.toggle('act', a.dataset.ruta === clave));

  if (R.fig) {
    // La vista y los controles ya están disponibles antes de inicializar WebGL.
    setTimeout(() => {
      if (rutaViva !== clave) return;
      conEscena(clave, esc => {
        esc.atenuar(1);
        if (!primera || !esc.arrancar(R.fig, R.tope)) esc.mostrar(R.fig, R.tope, R.lado);
        pintarLecturaCapas(R, esc);
        if (primera) esc.precargar(['valquiria','diente','cyborg','engrane','lampara','empaque']
          .filter(id => id !== R.fig));
      });
    }, 0);
    $('#riel').classList.add('on');
  } else {
    VQ.escena.atenuar(0);
    $('#riel').classList.remove('on');
  }

  /* La barra de estado de cada división se llena al entrar, y su lectura de
     capas se calcula desde la geometría real de la pieza. Escritos a mano, el
     texto y el riel terminan diciendo números distintos de la misma cosa. */
  const vista = document.getElementById(R.vista);
  if (vista) {
    const barra = vista.querySelector('.estado-bar i');
    if (barra) {
      /* Reflow forzado en vez de requestAnimationFrame: en una pestaña de
         fondo el rAF no corre y la barra se quedaría vacía para siempre.
         Leer offsetWidth confirma el 0 y deja que la transición arranque. */
      barra.style.width = '0';
      void barra.offsetWidth;
      barra.style.width = ((R.tope || 1) * 100) + '%';
    }
  }

  /* La vuelta de Mercado Pago. NO se vacía el carrito aquí: `recibirDePago`
     enseña primero qué se compró y solo entonces lo vacía, y únicamente si
     el pago salió aprobado. Vaciarlo de entrada dejaba a quien volvía de un
     pago RECHAZADO sin pedido y sin forma de reintentar. */
  if (clave === '/gracias') recibirDePago();

  cerrarMenu();
  if (!primera) window.scrollTo({ top: 0, behavior: 'instant' in document.documentElement.style ? 'instant' : 'auto' });
}

if (PAGINA === 'spa') addEventListener('hashchange', () => navegar(false));
// Las entradas SPA también difieren en query (`ir`): al recorrerlas puede
// emitirse popstate sin hashchange. Ambos pasan por el mismo router idempotente.
if (PAGINA === 'spa') addEventListener('popstate', () => navegar(false));

/* ── Menú móvil ──────────────────────────────────────────────────────────── */
function cerrarMenu() {
  $('#menu').classList.remove('on');
  $('#burger').classList.remove('on');
  $('#burger').setAttribute('aria-expanded', 'false');
  /* Ya no hace falta preguntar por el carrito: el bloqueo se levanta solo
     cuando lo suelta el último que lo pidió. */
  BloqueoScroll.soltar('menu');
}
$('#burger').addEventListener('click', () => {
  const abre = !$('#menu').classList.contains('on');
  $('#menu').classList.toggle('on', abre);
  $('#burger').classList.toggle('on', abre);
  $('#burger').setAttribute('aria-expanded', abre ? 'true' : 'false');
  abre ? BloqueoScroll.pedir('menu') : BloqueoScroll.soltar('menu');
});

/* ═══════════════════════════════════════════════════════════════════════════
   EL RIEL
   Traduce el avance de la impresión a cota y número de capa. Las etiquetas se
   mantienen cortas a propósito: es texto vertical dentro de un carril de alto
   fijo, y una etiqueta larga se recortaría.
   ═══════════════════════════════════════════════════════════════════════════ */
let lineasHero = [];

function montarRielPortada() {
  const track = $('#riel-track');
  const rielFill = $('#riel-fill'), rielHead = $('#riel-head'),
        rielZ = $('#riel-z'), rielCapa = $('#riel-capa'), rielSec = $('#riel-sec');

  for (let i = 1; i < 8; i++) {
    const t = document.createElement('div');
    t.className = 'riel-tick'; t.style.top = (i * 12.5) + '%';
    track.appendChild(t);
  }

  const ETIQUETA = { imprime:'Imprimiendo', retrae:'Retrayendo', espera:'En espera' };
  lineasHero = $$('#v-hub [data-at]');

  VQ.escena.alProgresar(function (e) {
    const capas = VQ.escena.capasDe(e.figura);
    const pct = (e.p * 100).toFixed(2);
    rielFill.style.height = pct + '%';
    rielHead.style.top = pct + '%';
    rielZ.textContent = (VQ.escena.mmDe(e.figura) * e.p).toFixed(2) + ' mm';
    /* Formato compacto: el carril del riel mide 62px y "Capa 007 / 201" no cabe
       sin desbordarse sobre el contenido. */
    rielCapa.textContent = 'Capa ' + String(Math.round(e.p * capas)).padStart(3, '0') + '/' + capas;

    const listo = e.fase === 'listo';
    const txt = listo ? (e.tope >= 1 ? 'Pieza lista' : 'En proceso') : (ETIQUETA[e.fase] || 'Muestreando');
    if (rielSec.textContent !== txt) rielSec.textContent = txt;
    rielSec.classList.toggle('listo', listo && e.tope >= 1);

    /* En el hub las líneas del titular las revela el cabezal al alcanzarlas. */
    if (e.figura === 'valquiria' && rutaViva === '/') {
      for (let i = 0; i < lineasHero.length; i++) {
        if (e.p >= parseFloat(lineasHero[i].dataset.at)) lineasHero[i].classList.add('built');
      }
    }

  });
}

/* ═══════════════════════════════════════════════════════════════════════════
   ASESOR
   ═══════════════════════════════════════════════════════════════════════════ */
/* ═══════════════════════════════════════════════════════════════════════════
   ACCIONES DEL ASESOR
   ───────────────────────────────────────────────────────────────────────────
   El backend no manipula la página: DESCRIBE lo que quiere que pase y aquí se
   decide si se hace. Esa dirección importa. La respuesta del chat viene de un
   modelo de lenguaje que a su vez está leyendo lo que escribió el visitante,
   así que tratarla como una orden directa sería dejar que un desconocido
   redirija el navegador o vacíe un carrito escribiendo la frase adecuada. Cada
   acción de aquí valida sus propios datos contra el catálogo y las rutas
   reales, y lo que no reconoce lo ignora sin ruido.

   Se dividen en dos familias que NO se mezclan:
     · las de EFECTO —estas— se ejecutan solas al llegar la respuesta;
     · las de BOTÓN (pago, whatsapp, carrito, ir) pintan un botón y esperan a
       que el visitante lo toque. Viven en `Asesor.acciones`.
   La frontera es deliberada: nada que cueste dinero o saque al visitante del
   sitio ocurre sin que él lo pida.
   ═══════════════════════════════════════════════════════════════════════════ */
const AccionesAsesor = {
  operaciones(a) {
    if (a.tipo === 'carrito_set') return [{ tipo: 'reemplazar', items: a.items }];
    if (a.tipo === 'carrito_add') return [{ tipo: 'agregar', sku: a.sku, cantidad: a.cantidad }];
    if (a.tipo !== 'actualizar_carrito') return [];
    const modo = a.modo || a.accion || 'reemplazar';
    if (modo === 'reemplazar') return [{ tipo: 'reemplazar', items: a.items }];
    if (!Array.isArray(a.items) || !['sumar', 'restar'].includes(modo)) return [null];
    const tipo = modo === 'sumar' ? 'agregar' : 'restar';
    return a.items.map(i => ({ ...i, tipo }));
  },

  mapa: {
    /* ── Navegación ───────────────────────────────────────────────────────
       Solo rutas del propio router. Sin esta comprobación, un `ruta` con una
       URL externa convertiría al asesor en un redirector abierto. */
    navegar(a) {
      const r = String(a.ruta || a.vista || '');
      if (!RUTAS[r]) return;
      if (r === '/catalogo') {
        const grid = $('#grid');
        if (grid) grid.scrollIntoView({ behavior: 'smooth', block: 'start' });
        else location.assign('/catalogo/');
        return;
      }
      /* Fuera de la SPA no hay router de hash: se va a la URL limpia. */
      if (PAGINA !== 'spa') { location.assign(URL_LIMPIA[r] || '/'); return; }
      location.hash = '#' + r;
    },

    /* ── Resaltar un producto ─────────────────────────────────────────────
       Para «ese es el que te conviene»: lleva la tarjeta al centro y la
       marca un momento. Si la tarjeta no está en pantalla —porque la sección
       es otra— no se fuerza nada: la acción `navegar` es la que decide eso. */
    resaltar_producto(a) {
      const p = porSku(a.sku);
      if (!p) return;
      const carta = document.querySelector(`.card[data-sku="${CSS.escape(p.sku)}"]`);
      if (!carta) return;
      carta.scrollIntoView({ behavior: 'smooth', block: 'center' });
      carta.classList.remove('resaltado');
      /* Reiniciar la animación exige un reflujo entre quitar y poner: sin él
         el navegador funde los dos cambios en uno y no se reproduce nada
         cuando el asesor resalta dos veces la misma tarjeta. */
      void carta.offsetWidth;
      carta.classList.add('resaltado');
      setTimeout(() => carta.classList.remove('resaltado'), 2600);
    },

    /* ── Pago inmediato ───────────────────────────────────────────────────
       Salta el botón y genera el link. `irAPagar` ya se planta solo si el
       carrito está vacío, así que no puede cobrar la nada. */
    generar_pago_inmediato() { irAPagar(null); },

    abrir_carrito() { abrirDrawer(true); }
  },

  async ejecutar(acciones, revision) {
    const lista = Array.isArray(acciones) ? acciones.filter(a => a && typeof a.tipo === 'string') : [];
    const ops = lista.flatMap(a => this.operaciones(a));
    const resultado = ops.length ? await Carrito.aplicar(ops, revision) : null;
    if (resultado && !resultado.ok) return resultado;
    for (const a of lista) {
      if (Object.hasOwn(this.mapa, a.tipo)) this.mapa[a.tipo](a);
    }
    return resultado;
  }
};

/* Se publica en el mismo espacio que `VQ.escena` para poder probar y depurar
   una acción sin tener que provocar la conversación entera que la dispara.
   No abre ninguna puerta nueva: quien ya puede ejecutar JavaScript en esta
   página puede tocar el carrito de todos modos, y los precios los decide el
   servidor, no el navegador. */
window.VQ = window.VQ || {};
window.VQ.acciones = AccionesAsesor;

const Asesor = {
  log: $('#asesor-log'),
  ocupado: false,
  abierto: false,
  saludado: false,
  modoLocal: false,
  contextoWeb: false,
  checkoutPausado: false,

  /* ── Memoria del hilo ───────────────────────────────────────────────────
     El historial vivía SOLO en RAM. Bastaba con recargar —o con irse a pagar,
     que es una recarga con otro dominio en medio— para que el Asesor olvidara
     que acababa de armar un pedido de dos kits de endodoncia y un pulpo.

     Se guarda en sessionStorage: dura lo que la pestaña, que es exactamente
     lo que dura una compra, y no deja rastro en el equipo de quien usa una
     computadora prestada. Solo texto: ni tokens, ni llaves, ni el carrito
     —ese ya tiene su propio cajón—.

     El tope es doble a propósito. Cuarenta turnos son los que manda el
     servidor; los 24 000 caracteres son los que el servidor RECORTA, así que
     guardar más es guardar algo que nunca se va a enviar.

     Son DOS hilos (ver hilo-asesor.js): el de pantalla, para repintar la
     conversación, y el del modelo, lo único que sale hacia /api/chat, saneado
     al escribir cada turno. Cada uno en su llave, con versión explícita. */
  MAX_TURNOS: 40,
  MAX_TEXTO: 24000,

  get hilo() {
    if (!this._hilo) {
      this._hilo = crearHilo({
        almacen: {
          leer: llave => Memoria.leer(llave),
          escribir: (llave, valor) => Memoria.escribir(llave, valor),
          borrar: llave => Memoria.borrar(llave)
        },
        sanear: paraElModelo, maxTurnos: this.MAX_TURNOS, maxTexto: this.MAX_TEXTO
      });
    }
    return this._hilo;
  },

  /* Lo único que viaja a /api/chat: el hilo del modelo, recortado. */
  hiloRecortado() { return this.hilo.paraEnviar(); },

  recordar() {
    this.hilo.saludado = this.saludado;
    this.hilo.guardar();
  },

  /* Repinta la conversación tal cual quedó, desde el hilo de PANTALLA. Las
     tarjetas de producto y los botones NO se reconstruyen: son acciones de un
     turno que ya pasó, y revivir un botón de pago viejo con un carrito nuevo
     sería mentir. Lo que sí vuelve —porque es lo que importa— es el hilo y
     el pedido. */
  restaurar() {
    if (!this.hilo.restaurar()) return false;
    this.saludado = true;
    this.hilo.pantalla().forEach(e => {
      this.burbuja(e.quien, e.quien === 'yo' ? '<p>' + esc(e.texto) + '</p>' : md(e.texto));
    });
    return true;
  },

  olvidar() { this.hilo.olvidar(); },

  abrir() {
    this.abierto = true;
    $('#asesor').classList.add('on');
    $('#asesor').setAttribute('aria-hidden', 'false');
    $('#asesor-btn').classList.add('abierto');
    $('#asesor-btn').setAttribute('aria-expanded', 'true');
    $('#asesor-punto').classList.remove('on');
    Viewport.sincronizarBloqueo();
    if (!this.saludado) { this.saludado = true; this.saludo(); }
    /* El ping va SIEMPRE, no solo con el saludo. Quien vuelve de pagar llega
       con el hilo restaurado y `saludado` ya en true: sin este empujón su
       primer mensaje se volvería a comer los ~50 s que tarda Render en
       despertar, justo en el turno que menos lo perdona. */
    this.despertar();
    /* El foco automático solo en escritorio. En un teléfono, enfocar sin que
       el visitante haya tocado el campo levanta el teclado encima de un panel
       que todavía se está abriendo: se ve el salto, y además tapa el saludo
       antes de que le dé tiempo a leerlo. */
    if (!Viewport.esHoja()) {
      const foco = document.activeElement;
      setTimeout(() => {
        if (this.abierto && document.activeElement === foco && !this.log.querySelector('.chat-datos:not(.listo)')) {
          $('#asesor-in').focus();
        }
      }, 320);
    }
  },

  /* El backend duerme en el plan gratuito de Render y tarda ~50 s en levantar.
     Ese despertar cae completo sobre el primer mensaje del usuario, que es
     justo el que decide si el Asesor sirve o no. Al abrir el panel se manda un
     ping: mientras el visitante lee el saludo y escribe, el servidor arranca. */
  despertar() {
    if (this.pingHecho) return;
    this.pingHecho = true;
    const ctrl = new AbortController();
    setTimeout(() => ctrl.abort(), 55000);
    fetch(CFG.backend + '/health', { signal: ctrl.signal })
      .catch(() => { /* si no despierta, el modo local toma el relevo */ });
  },

  cerrar() {
    this.abierto = false;
    $('#asesor').classList.remove('on');
    $('#asesor').setAttribute('aria-hidden', 'true');
    $('#asesor-btn').classList.remove('abierto');
    $('#asesor-btn').setAttribute('aria-expanded', 'false');
    /* Soltar el campo cierra el teclado; si no, en iOS se queda levantado
       sobre una página que ya no tiene dónde escribir. */
    $('#asesor-in').blur();
    BloqueoScroll.soltar('asesor');
  },

  saludo() {
    this.burbuja('bot',
      '<p>Soy el <strong>Asesor Valquiria</strong>. Puedo cotizar tu pedido, organizar tu carrito y ' +
      'orientarte en Dental, impresión 3D, Pack, Llum y Valquiria IA, ' +
      'incluido el desarrollo de páginas y soluciones digitales con Valquiria Web.</p>');
    this.sugerencias([
      'Quiero 2 kits de endodoncia',
      '¿Qué tienen para pulpotomía?',
      'Algo compatible con tipodonto Nissin',
      'Quiero automatizar mi negocio con IA',
      'Quiero una página web para mi negocio.'
    ]);
  },

  /* Bajar al final del hilo. Se hace tres veces a propósito: ya mismo con el
     layout actual, tras el siguiente cuadro (cuando el bloque recién insertado
     ya midió), y otra vez pasados 150 ms para cuando cargan las imágenes de
     las tarjetas de producto y el hilo crece de golpe. */
  fin() {
    const l = this.log;
    const abajo = () => { l.scrollTop = l.scrollHeight; };
    abajo();
    requestAnimationFrame(abajo);
    setTimeout(abajo, 150);
  },

  burbuja(quien, html) {
    const d = document.createElement('div');
    d.className = 'msj ' + quien;
    d.innerHTML = html;
    this.log.appendChild(d);
    this.fin();
    return d;
  },

  sugerencias(lista) {
    const c = document.createElement('div');
    c.className = 'chips';
    c.innerHTML = lista.map(t => `<button class="chip">${esc(t)}</button>`).join('');
    c.addEventListener('click', e => {
      const b = e.target.closest('.chip');
      if (!b) return;
      c.remove();
      this.enviar(b.textContent);
    });
    this.log.appendChild(c); this.fin();
  },

  pensando(v) {
    const y = this.log.querySelector('.pensando');
    if (v && !y) {
      const d = document.createElement('div');
      d.className = 'pensando';
      d.innerHTML = '<i></i><i></i><i></i>';
      this.log.appendChild(d); this.fin();
    } else if (!v && y) y.remove();
  },

  tarjetas(prods) {
    if (!prods || !prods.length) return;
    const c = document.createElement('div');
    c.className = 'chat-prods';
    c.innerHTML = prods.slice(0, 4).map(p => {
      const local = porSku(p.sku);
      const img = (local && local.img) || p.imagen || '';
      const precio = local ? mxn(local.precio) : esc(p.precio || '');
      return `<div class="chat-prod" data-sku="${esc(p.sku)}">
        <img src="${esc(img)}" alt="" loading="lazy">
        <div class="chat-prod-i">
          <b>${esc(p.nombre)}</b>
          <span>${precio}</span>
        </div>
        <button type="button">Agregar</button>
      </div>`;
    }).join('');
    c.addEventListener('click', async e => {
      const b = e.target.closest('button'); if (!b) return;
      const sku = b.closest('.chat-prod').dataset.sku;
      b.disabled = true;
      const r = await Carrito.agregar(sku, 1);
      if (r.ok) b.textContent = 'Agregado';
      else { avisoMutacion(sku, r); b.disabled = false; }
      this.trasCarrito();
    });
    this.log.appendChild(c); this.fin();
  },

  cotizacion(cot) {
    if (!cot || !cot.lineas) return;
    const c = document.createElement('div');
    c.className = 'chat-cot';
    c.innerHTML =
      cot.lineas.map(l => `<div class="cl">
          <span>${l.cantidad} × ${esc(l.nombre)}</span>
          <span>${esc(l.subtotal_linea)}</span></div>`).join('') +
      `<div class="cl"><span>Envío</span><span>${cot.envio && cot.envio.gratis ? 'Gratis' : esc(cot.envio ? cot.envio.costo : '')}</span></div>` +
      `<div class="cl tot"><span>Total</span><span>${esc(cot.total)}</span></div>`;
    this.log.appendChild(c); this.fin();
  },

  /* Botonera de cierre: pagar, WhatsApp, ver carrito. */
  acciones(lista) {
    if (!lista?.length) return;
    if (this.checkoutPausado) lista = lista.filter(a => a.tipo !== 'pago');
    if (!lista.length) return;
    const c = document.createElement('div');
    c.className = 'chat-acts';
    c.innerHTML = lista.map(a => {
      if (a.tipo === 'pago')
        return `<button class="chat-act" data-acc="pago">Pagar con Mercado Pago</button>`;
      if (a.tipo === 'whatsapp')
        return `<button class="chat-act wa" data-acc="wa"${
          a.texto ? ` data-txt="${esc(a.texto)}"` : ''}>${
          esc(a.rotulo || 'Cerrar por WhatsApp')}</button>`;
      if (a.tipo === 'pago_listo')
        return `<button class="chat-act" data-acc="pago-listo">${
          esc(a.rotulo || 'Confirmar y pagar')}</button>`;
      if (a.tipo === 'carrito')
        return `<button class="chat-act sec" data-acc="carrito">Ver mi carrito</button>`;
      if (a.tipo === 'ir') {
        /* En la SPA las divisiones son vistas de hash; fuera de ella, y para
           la tienda siempre, el destino es la URL limpia. Solo rutas propias. */
        const r = String(a.ruta || '');
        if (r === '/ia/web/') return `<a class="chat-act sec" href="/ia/web/">${esc(a.texto || 'Valquiria Web')}</a>`;
        if (!RUTAS[r]) return '';
        const destino = (PAGINA !== 'spa' || r === '/catalogo') ? URL_LIMPIA[r] : '#' + r;
        return `<a class="chat-act sec" href="${esc(destino)}">${esc(a.texto || 'Abrir')}</a>`;
      }
      return '';
    }).join('');
    c.addEventListener('click', async e => {
      const b = e.target.closest('[data-acc]'); if (!b) return;
      const t = b.dataset.acc;
      if (t === 'pago') irAPagar(b);
      else if (t === 'pago-listo') {
        /* El link ya existe y la mercancía ya está apartada: confirmar NO
           crea otra preferencia. Volver a llamar a /api/pago aquí gastaría
           una reserva más del visitante por el simple hecho de haber leído
           el total corregido. */
        const listo = (lista.find(x => x.tipo === 'pago_listo') || {}).pago;
        if (!listo || b.disabled || !esLinkDeMercadoPago(listo.url)) return;
        b.disabled = true;
        if (!await checkoutVigente(listo.snapshot, listo.comprador)) {
          this.decir('Tu carrito cambió. Este enlace de pago ya no corresponde al pedido actual.');
          this.trasCarrito();
          return;
        }
        guardarAntesDeSaltar({ folio: listo.folio, total: listo.total,
          items: listo.snapshotCompra.items, snapshot: listo.snapshotCompra, id: listo.id });
        location.href = listo.url;
      }
      else if (t === 'wa') {
        /* Una consulta de servicios de IA no debe abrir WhatsApp con un
           pedido de dientes: la acción puede traer su propio texto. */
        const txt = b.dataset.txt || textoPedido(folio());
        window.open(urlWhatsApp(txt), '_blank', 'noopener');
      } else if (t === 'carrito') abrirDrawer(true);
    });
    this.log.appendChild(c); this.fin();
  },

  trasCarrito() {
    const t = Carrito.totales();
    if (!t.lineas.length) return;
    this.acciones([{ tipo:'pago' }, { tipo:'whatsapp' }, { tipo:'carrito' }]);
  },

  /* Decir algo Y recordarlo. Las intervenciones del propio front —pedir la
     dirección, confirmar el pedido, avisar de la vuelta del pago— entran al
     historial como turnos del modelo. Si no entraran, al recargar la página
     el cliente vería su respuesta sin la pregunta, y el modelo volvería a
     pedirle los datos que ya dio. */
  decir(texto, paraModelo = texto) {
    this.burbuja('bot', md(texto));
    /* Lo que queda en el hilo del modelo puede ser menos que lo que se ve:
       los datos de entrega se enseñan al comprador, pero no viajan al modelo. */
    this.hilo.bot(texto, paraModelo);
    this.recordar();
  },

  /* ── Checkout conversacional ────────────────────────────────────────────
     No es un formulario de doce campos: son los que FALTAN, en el orden en
     que hacen falta, dentro del mismo hilo donde el cliente ya está. Lo que
     ya se sabe de él no se vuelve a preguntar. */
  pedirDatos(faltan) {
    const ids = (Array.isArray(faltan) && faltan.length ? faltan : Comprador.faltantes())
      .filter(id => CAMPOS_COMPRADOR.some(c => c.id === id));

    if (!ids.length) { this.confirmarPedido(); return; }

    /* Si ya hay un formulario abierto no se apila otro: se lleva el foco al
       que hay. Dos formularios pidiendo lo mismo es la forma más rápida de
       que alguien escriba su dirección en el equivocado. */
    /* Solo cuenta uno SIN completar: el ya enviado queda deshabilitado en el
       hilo, y tras olvidar al comprador en la misma pestaña bloqueaba al
       siguiente con el foco en un formulario muerto. */
    const abierto = this.log.querySelector('.chat-datos:not(.listo)');
    if (abierto) {
      abierto.scrollIntoView({ behavior:'smooth', block:'center' });
      const primero = abierto.querySelector('input');
      if (primero && !Viewport.esHoja()) primero.focus();
      return;
    }

    const campos = CAMPOS_COMPRADOR.filter(c => ids.includes(c.id));
    /* Las referencias van de propina cuando ya se está pidiendo la dirección:
       preguntar por ellas en un turno aparte no vale un turno aparte. */
    if (ids.includes('direccion') && !ids.includes('referencias')) {
      campos.push(CAMPOS_COMPRADOR.find(c => c.id === 'referencias'));
    }

    const pide = mensajePedirDatos(Comprador.datos.nombre,
      campos.filter(c => !c.opcional).length === 1);
    this.decir(pide.enPantalla, pide.paraModelo);

    const f = document.createElement('form');
    f.className = 'chat-datos';
    f.setAttribute('novalidate', '');
    f.innerHTML = campos.map(c => `
      <label class="cd-campo">
        <span>${esc(c.rotulo)}</span>
        <input name="${esc(c.id)}" type="${esc(c.tipo)}" inputmode="${esc(c.modo)}"
               autocomplete="${esc(c.auto)}" placeholder="${esc(c.ph)}"
               value="${esc(Comprador.datos[c.id] || '')}"
               maxlength="180" ${c.opcional ? '' : 'required'}>
        <em class="cd-err" aria-live="polite"></em>
      </label>`).join('') +
      /* El aviso va AQUÍ, en el punto exacto donde se piden nombre, WhatsApp,
         correo y domicilio. Un enlace en el pie de la página no informa a
         nadie en el momento en que importa; este sí. */
      `<p class="cd-aviso">Usamos estos datos solo para entregarte el pedido y ` +
      `avisarte de su estado. Los reciben Mercado Pago, la paquetería y ` +
      `nuestro canal interno de pedidos. <a href="#/privacidad">` +
      `Aviso de privacidad</a>.</p>` +
      `<button class="chat-act" type="submit">Continuar</button>`;

    f.addEventListener('submit', async e => {
      e.preventDefault();
      let todoBien = true;
      campos.forEach(c => {
        const inp = f.elements[c.id];
        const err = inp.closest('.cd-campo').querySelector('.cd-err');
        const r = Comprador.revisar(c.id, inp.value);
        if (r.ok) {
          err.textContent = '';
          inp.classList.remove('mal');
          inp.value = r.valor;
        } else {
          err.textContent = r.error;
          inp.classList.add('mal');
          if (todoBien) inp.focus();
          todoBien = false;
        }
      });
      if (!todoBien) { this.fin(); return; }

      campos.forEach(c => Comprador.fijar(c.id, f.elements[c.id].value));
      f.querySelectorAll('input, button').forEach(x => { x.disabled = true; });
      f.classList.add('listo');

      /* Al hilo del modelo entra QUE los dio, no cuáles son: el modelo no
         necesita el dato para razonar, y ese hilo viaja a /api/chat y se
         guarda. Los datos siguen en el formulario, a la vista del comprador.
         Y lo que tecleó en el chat ANTES de darlos se vuelve a sanear con
         ellos: si escribió su domicilio a mano, tampoco se queda. */
      this.hilo.nota('user', TURNO_DATOS_CAPTURADOS);
      this.hilo.barrer();

      await this.confirmarPedido();
    });

    this.log.appendChild(f);
    this.fin();
    if (!Viewport.esHoja()) {
      const primero = f.querySelector('input');
      const foco = document.activeElement;
      if (primero) setTimeout(() => {
        if (this.abierto && f.isConnected && !primero.disabled && document.activeElement === foco) primero.focus();
      }, 120);
    }
  },

  /* Desglose final antes del link: productos, envío real y total. Es el
     último momento en que el cliente puede decir «espera, eso no». */
  async confirmarPedido() {
    if (!Carrito.piezas()) {
      this.decir('Tu carrito está vacío. Dime qué necesitas y te lo armo.');
      return;
    }

    const cp = Comprador.datos.cp;
    if (cp && !Envio.vigente()) {
      this.pensando(true);
      await cotizarEnvio(cp);
      this.pensando(false);
    }

    /* El comprador ve adónde va y a qué número se le avisa; el hilo, solo
       que la entrega quedó capturada y el desglose sin código postal. */
    const confirma = mensajeConfirmacion({
      nombre: Comprador.datos.nombre, direccion: Comprador.datos.direccion,
      cp, telefono: Comprador.telefonoBonito()
    }, { enPantalla: desglosePedido(), paraModelo: desglosePedido({ sinCp: true }) });
    this.decir(confirma.enPantalla, confirma.paraModelo);
    this.acciones([{ tipo:'pago' }, { tipo:'whatsapp' }, { tipo:'carrito' }]);
  },

  async enviar(texto) {
    texto = String(texto || '').trim();
    if (!texto || this.ocupado) return;

    /* Una tarjeta no se guarda ni sale de aquí, tampoco en la burbuja. */
    const visible = sinTarjetas(texto);
    this.burbuja('yo', '<p>' + esc(visible) + '</p>');
    this.hilo.usuario(texto, visible);
    /* Se guarda YA, antes de esperar al servidor: si el visitante recarga
       mientras el Asesor piensa, su pregunta no se pierde. */
    this.recordar();
    this.ocupado = true;
    $('#asesor-send').disabled = true;
    this.pensando(true);

    let data = null;
    let avisoServidor = '';
    // Se captura antes del primer await: pedirAlServidor serializa el mismo
    // carrito sin que una edición manual pueda intercalarse entre ambos.
    const carritoSolicitado = Carrito.capturar();
    const consultaWeb = globalThis.VQWebContexto.separar(texto, this.contextoWeb);
    if (!this.modoLocal || consultaWeb) {
      try { data = await this.pedirAlServidor(carritoSolicitado.items); }
      catch (e) {
        if (e.pasajero) {
          /* Cuota agotada o proveedor saturado: este mensaje lo contesta el
             asesor local, pero el siguiente vuelve a intentar el backend. Un
             pico de tráfico de dos minutos no debe dejar al visitante con el
             asesor de repuesto durante toda su visita. */
          console.warn('[asesor] fallo pasajero (' + (e.motivo || '?') +
                       '), contesto en local y reintento en el siguiente mensaje.');
          /* El tope propio del servidor no es la cuota de Gemini, y decirlo
             como si el asesor «llegara a su límite» asusta sin informar. Se
             dice cuánto hay que esperar y —esto es lo importante— que el
             pedido sigue donde estaba: la respuesta local que viene detrás
             lo desglosa. */
          avisoServidor = e.motivo === 'rate-limit' && e.espera
            ? 'El Asesor está ocupado ~' + e.espera + ' s. **Tu carrito sigue aquí.**'
            : (e.mensajeUsuario || '');
        } else {
          console.warn('[asesor] backend no disponible, paso a modo local:', e.message);
          if (!consultaWeb) this.modoLocal = true;
        }
      }
    }
    if (!vigenteCarrito(carritoSolicitado)) {
      data = respuestaCarritoObsoleto();
      avisoServidor = '';
    } else if (!data && consultaWeb) {
      data = {
        reply: 'No pude consultar los paquetes y precios vigentes. Para definir el alcance, piensa si necesitas presentar servicios, mostrar productos o atender consultas con IA. Puedes retomar aquí cuando vuelva la conexión o consultar el alcance con Valquiria Web.',
        acciones: [{ tipo: 'ir', ruta: '/ia/web/', texto: 'Ver Valquiria Web' }, {
          tipo: 'whatsapp', rotulo: 'Hablar por WhatsApp',
          texto: 'Hola, me interesa Valquiria Web. Me gustaría conversar sobre una propuesta.'
        }]
      };
      if (consultaWeb.resto) {
        const otra = await this.responderLocal(consultaWeb.resto, carritoSolicitado.revision);
        data = { ...otra, reply: data.reply + '\n\n' + otra.reply,
          acciones: [...data.acciones, ...(otra.acciones || [])] };
      }
    } else if (!data) {
      data = await this.responderLocal(texto, carritoSolicitado.revision);
    } else {
      if (typeof data.meta?.checkout_pausado === 'boolean') this.checkoutPausado = data.meta.checkout_pausado;
      const r = await AccionesAsesor.ejecutar(data.acciones, carritoSolicitado.revision);
      if (r?.motivo === 'revision') data = respuestaCarritoObsoleto();
      else if (r && !r.ok) {
        data = { reply: 'No pude aplicar el cambio completo al carrito. ' + desglosePedido(),
          acciones: [{ tipo: 'carrito' }] };
      }
    }
    /* Si el servidor explicó por qué no pudo, se dice UNA vez y arriba del
       todo: el visitante merece saber que está hablando con el suplente. */
    if (avisoServidor) data = { ...data, reply: avisoServidor + '\n\n' + data.reply };

    this.pensando(false);
    this.ocupado = false;
    $('#asesor-send').disabled = false;

    this.burbuja('bot', md(data.reply));
    this.hilo.bot(data.reply);
    this.contextoWeb = Boolean(consultaWeb);
    /* `recordar` recorta por turnos Y por caracteres, y deja el hilo escrito.
       Antes solo se recortaba por turnos y no se escribía en ningún sitio. */
    this.recordar();

    this.tarjetas(data.products);
    this.cotizacion(data.cotizacion);

    const botones = (data.acciones || []).filter(a =>
      a.tipo === 'pago' || a.tipo === 'whatsapp' || a.tipo === 'carrito' || a.tipo === 'ir');
    if (botones.length) this.acciones(botones);
    else if (data.cotizacion || (data.acciones || []).some(a => a.tipo && a.tipo.indexOf('carrito') === 0)) {
      this.trasCarrito();
    }

    /* Si la respuesta pide datos de entrega, el formulario va DETRÁS del
       texto y de los botones: primero se entiende, luego se teclea. Los
       campos se filtran contra la lista real, igual que las acciones: lo que
       llega del servidor propone, aquí se decide. */
    if (Array.isArray(data.datos) && data.datos.length) {
      this.pedirDatos(data.datos.filter(id => CAMPOS_COMPRADOR.some(c => c.id === id)));
    }
  },

  async pedirAlServidor(items) {
    const ctrl = new AbortController();
    const reloj = setTimeout(() => ctrl.abort(), CFG.timeoutMs);
    try {
      const contexto = this.contextoWeb ? '?contexto=valquiria-web' : '';
      const r = await fetch(CFG.backend + '/api/chat' + contexto, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        /* Solo el hilo del modelo, que ya se saneó al escribirse: nada de
           aquí depende de los datos que el comprador tenga en este momento.
           Los datos de entrega viajan solo a /api/pago. */
        body: JSON.stringify({ messages: this.hiloRecortado(), carrito: items, visitante: Visitante.id() }),
        signal: ctrl.signal
      });
      const j = await r.json();
      if (!r.ok) {
        const e = new Error(j.error || ('HTTP ' + r.status));
        /* El servidor dice POR QUÉ falló. Un 429 o una saturación son
           pasajeros y no deben condenar la sesión entera al modo local. */
        e.motivo = j.motivo || '';
        e.pasajero = r.status === 429 || r.status === 503 || r.status === 504;
        e.mensajeUsuario = j.error || '';
        /* Los segundos vienen en el cuerpo y no en Retry-After: la cabecera
           existe, pero leerla desde otro origen exige exponerla en el CORS, y
           un dato de cortesía no justifica ampliar lo que el navegador deja
           leer al JavaScript de la página. */
        e.espera = parseInt(j.espera_s, 10) || 0;
        throw e;
      }
      if (!j.reply) throw new Error('respuesta vacía');
      return j;
    } finally { clearTimeout(reloj); }
  },

  /* ── Modo local ────────────────────────────────────────────────────────
     Sin backend el Asesor no se disculpa: busca en el catálogo, entiende
     cantidades y cierra por WhatsApp. Es peor que el modelo, pero vende. */
  async responderLocal(texto, revision) {
    const q = normaliza(texto);

    const puntuar = frag => PRODUCTOS.map(p => {
      let score = 0;
      if (frag.includes(normaliza(p.sku))) score += 5;
      p.claves.forEach(k => { if (frag.includes(normaliza(k))) score += 3; });
      return { p, score };
    }).filter(x => x.score > 0).sort((a, b) => b.score - a.score);

    const encontrados = puntuar(q);

    /* Cantidad: "2 de endo", "dame tres kits". */
    const PALABRA = { un:1, una:1, dos:2, tres:3, cuatro:4, cinco:5, seis:6, siete:7, ocho:8, nueve:9, diez:10 };
    const cantidadDe = bruto => {
      const num = bruto.match(/(?:^|\s)([+-]?\d+(?:[.,]\d+)?(?:e[+-]?\d+)?|NaN|Infinity)(?=\s|$)/i);
      if (num) return { n: /^\d+$/.test(num[1]) ? cantidadValida(num[1]) : null, explicita: true };
      const frag = normaliza(bruto);
      for (const [w, n] of Object.entries(PALABRA)) {
        if (frag.split(/\s+/).includes(w)) return { n, explicita: true };
      }
      return { n: 1, explicita: false };
    };

    /* "2 de endo y uno de nissin" son DOS líneas, no una.

       El corte va sobre el texto CRUDO, y ese detalle era el bug: `normaliza`
       hace replace(/[^\w\s]/g,' '), o sea que se lleva por delante las comas
       — y este split intentaba cortar por una coma que ya no existía. Con eso,
       "2 endos, 3 realistas, 1 nisin, 1 pulpo" colapsaba a un solo fragmento,
       se quedaba con el mejor producto y con el PRIMER número: "2 × endodoncia",
       y los otros tres se perdían sin que nadie se enterara. Se normaliza
       DESPUÉS de cortar, que es cuando ya da igual.

       Cada tramo lleva su propio verbo, y el verbo se arrastra hasta que otro
       lo cambie: "elimina los 2 endo y agrega el pulpo" son dos operaciones
       distintas en una sola frase, y tratarlas como una sola es justo lo que
       hacía que borrar acabara agregando. */
    const VERBO_QUITA = /\b(elimina|eliminar|elimine|quita|quitar|quite|borra|borrar|saca|sacar|remueve|remover|descarta|descartar|sin)\b/;
    const VERBO_PON   = /\b(agrega|agregar|añade|anade|añadir|pon|poner|ponme|quiero|dame|suma|sumar|mete|meter)\b/;

    const pedido = new Map();       // sku → { n, verbo }
    let verboVigente = null;

    String(texto)
      .split(/\s*(?:;|(?<!\d),|,(?!\d))\s*|\s+(?:y|mas|más|además|ademas|tambien|también)\s+|\s+\+\s+/i)
      .map(f => f.trim()).filter(Boolean)
      .forEach(bruto => {
        const frag = normaliza(bruto);
        if (VERBO_QUITA.test(frag)) verboVigente = 'quitar';
        else if (VERBO_PON.test(frag)) verboVigente = 'agregar';
        const hit = puntuar(frag)[0];
        if (hit && !pedido.has(hit.p.sku)) {
          pedido.set(hit.p.sku, { ...cantidadDe(bruto), verbo: verboVigente || 'agregar' });
        }
      });

    /* Intenciones que hablan del carrito entero y no de un producto. */
    const mencionaCarrito = /\b(carrito|pedido|orden|todo|todos|todas|productos|articulos|art[ií]culos)\b/.test(q);
    const quiereVaciar =
      /\b(vacia|vaciar|vacie|limpia|limpiar|resetea|reinicia)\b/.test(q) ||
      (VERBO_QUITA.test(q) && mencionaCarrito && !pedido.size);
    const quiereQuitar = VERBO_QUITA.test(q) && !quiereVaciar;

    const quiereComprar = /\b(quiero|dame|compr|pedid|llevo|agrega|añade|anade|necesito|pon)/.test(q);
    const quiereCerrar = /\b(pagar|pago|confirmo|confirmar|cierra|cerrar|listo|proced|checkout|si)\b/.test(q);
    const quiereMayoreo = /\b(mayoreo|volumen|distribuid|factura|universidad|escuela|instituci)/.test(q);

    /* Consultas de la división de IA. Van antes que la búsqueda de catálogo:
       "quiero automatizar mi consultorio" trae la palabra consultorio y
       terminaría enseñándole dientes a alguien que viene por software. */
    /* Ojo con las palabras ambiguas: "modelo" y "pieza" son vocabulario del
       catálogo dental antes que de software, y meterlas aquí manda a un
       cliente que pide modelos de dientes a la división equivocada. */
    const quiereIA = /\b(automatiz|inteligencia artificial|\bia\b|agente|chatbot|asistente virtual|secretaria|consultor[ií]a|software|desarrollo a la medida|pagina web|página web|sitio web|visi[oó]n artificial|visi[oó]n por computadora|machine learning|aprendizaje autom)/.test(q);

    /* Impresión 3D: en modo local se dan las tarifas de referencia — son las
       mismas del estimador del servidor, así el mensaje no cambia según qué
       ruta respondió. Pack va antes: "molde" y "empaque" no deben caer aquí. */
    const quierePack = /\b(empaque|empaques|termoformad|blister|clamshell|charola|bandeja|molde para|empacar)/.test(q);
    const quiere3D = /\b(imprimir|impresion 3d|imprimen|filamento|petg|resina|stl|step|prototipos?|prototipar|maquetas?|gramos?|pieza 3d)\b/.test(q) || /\b(pla|abs|asa|tpu)\b/.test(q);

    if (quierePack && !encontrados.length) {
      return { reply:
        'Eso es de **Valquiria Pack**: empaque termoformado con molde hecho a la ' +
        'medida de tu producto. Trabajamos base de **poliestireno blanco** y tapa o ' +
        'blíster de **PET o vinil transparente**, con descuento por mayoreo en ' +
        'tirajes grandes.\n\n' +
        'Cada molde es distinto, así que el precio se conversa con un especialista. ' +
        'Cuéntame **qué producto va dentro, sus dimensiones y el tiraje** que ' +
        'estimas, y te ponemos en contacto.',
        acciones:[
          { tipo:'whatsapp', rotulo:'Cotizar por WhatsApp',
            texto:'Hola Valquiria, me interesa un empaque termoformado a la medida. Mi producto es:' },
          { tipo:'ir', ruta:'/pack', texto:'Ver Valquiria Pack' }
        ] };
    }

    if (quiere3D && !encontrados.length) {
      /* Si el mensaje ya trae gramos, la estimación se da aquí mismo. Es la
         misma tabla del estimador del servidor (impresion3d.js): centavos
         enteros, por gramo, mínimo $150. Un número real vende más que una
         promesa de número. */
      const peso = q.match(/\b(\d{1,5})\s*(?:g|gr|grs|gramos?)\b/);
      if (peso) {
        const TARIFA = { pla:250, petg:300, abs:300, asa:300, tpu:350, resina:500 };
        let mat = 'pla';
        for (const k in TARIFA) if (new RegExp('\\b' + k + '\\b').test(q)) { mat = k; break; }
        const gramos = parseInt(peso[1], 10);
        const bruto = gramos * TARIFA[mat];
        const total = Math.max(15000, bruto);
        return { reply:
          'Estimación preliminar: **' + gramos + ' g en ' + mat.toUpperCase() +
          '** ≈ **' + mxn(total) + '**' +
          (total > bruto ? ' (aplica el pedido mínimo de $150.00)' : '') +
          '. Si el trabajo tarda pocas horas puede salir aún más barato: también ' +
          'cobramos a **$80.00 por hora de impresión**, lo que más te convenga.\n\n' +
          'La cifra en firme la confirma un especialista con tu archivo STL o ' +
          'STEP en la mano — mándalo por WhatsApp y te responde una persona.',
          acciones:[
            { tipo:'whatsapp', rotulo:'Mandar mi archivo por WhatsApp',
              texto:'Hola Valquiria, quiero imprimir una pieza de ~' + gramos + ' g en ' + mat.toUpperCase() + '. Les mando mi archivo:' },
            { tipo:'ir', ruta:'/3d', texto:'Ver Valquiria 3D' }
          ] };
      }
      return { reply:
        'Eso lo ve **Valquiria 3D**. Las tarifas de referencia: **$2.50 MXN por ' +
        'gramo** en PLA (PETG y ABS $3.00, TPU $3.50, resina $5.00) o **$80 por ' +
        'hora de impresión** — se aplica lo que más te convenga. Lijado +20%, ' +
        'pintura +50%, pedido mínimo $150.\n\n' +
        'Es una estimación preliminar: la cifra en firme la confirma un ' +
        'especialista con tu archivo STL o STEP en la mano. Si me dices el **peso ' +
        'aproximado en gramos y el material**, te doy el número; o manda tu ' +
        'archivo directo por WhatsApp.',
        acciones:[
          { tipo:'whatsapp', rotulo:'Mandar mi archivo por WhatsApp',
            texto:'Hola Valquiria, quiero cotizar una impresión 3D. Les mando mi archivo:' },
          { tipo:'ir', ruta:'/3d', texto:'Ver Valquiria 3D' }
        ] };
    }

    if (quiereIA && !encontrados.length) {
      return { reply:
        'Sí, eso lo vemos en **Valquiria IA**. Trabajamos automatización de ' +
        'procesos, agentes de atención y agenda, visión por computadora para ' +
        'control de calidad y consultoría sobre dónde conviene aplicar IA.\n\n' +
        'No manejamos lista de precios porque cada proceso es distinto: ' +
        'primero revisamos cómo lo haces hoy. Cuéntame **qué proceso quieres ' +
        'resolver y con qué volumen** lo manejas, y te ponemos en contacto con ' +
        'el equipo.',
        acciones:[
          { tipo:'whatsapp', rotulo:'Escribir por WhatsApp',
            texto:'Hola Valquiria, me interesa un proyecto con Valquiria IA. Quiero automatizar este proceso:' },
          { tipo:'ir', ruta:'/ia', texto:'Ver Valquiria IA' }
        ] };
    }

    if (quiereMayoreo) {
      return { reply:
        'Para **mayoreo, distribución o facturación a instituciones** te atiende directamente una persona ' +
        'del equipo: los precios por volumen dependen de la cantidad y del destino.\n\n' +
        'Escríbenos por WhatsApp al **+52 771 795 9131** o a **' + CFG.correo + '** y te pasan las condiciones.',
        acciones:[{ tipo:'whatsapp' }] };
    }

    /* ── EL CARRITO MANDA ──────────────────────────────────────────────
       Con piezas dentro, «cuánto es», «desglosa», «qué pedí» y «el link» son
       preguntas sobre ESE pedido, no sobre el catálogo. Este era el bug caro:
       sin backend, alguien con dos kits de endodoncia y un pulpo en el
       carrito preguntaba «cuánto es» y recibía el menú de tipodontos Nissin,
       como si acabara de llegar. Un asesor con amnesia no vende: descoloca.

       Un código postal suelto también cuenta. «03330» a secas no trae verbo
       ni producto, pero después de armar un pedido solo puede significar una
       cosa, y responder «¿en qué te ayudo?» a eso es de recepcionista. */
    const hayCarrito = Carrito.piezas() > 0;

    /* Un número de cinco dígitos solo es un código postal si el mensaje habla
       de envío, o si el mensaje ENTERO es ese número. Sin esa cautela «quiero
       12000 dientes» acabaría cotizando un envío a la Ciudad de México, y el
       cliente vería una fecha de entrega que nadie le prometió. */
    const cpSuelto = (String(texto).match(/(?:^|\D)(\d{5})(?:\D|$)/) || [])[1];
    const pistaEnvio = /\b(envio|envios|enviar|envia|manda|mandar|mandas|entrega|entregar|cp|codigo postal|llega|llegar|domicilio|direccion)\b/.test(q);
    const cpNuevo = cpSuelto && (pistaEnvio || /^\s*\d{5}\s*$/.test(String(texto).trim()))
      ? cpSuelto : null;
    const preguntaPedido = /\b(desglos\w*|cuanto (es|sale|seria|queda|cuesta|va|me sale)|el total|mi total|total|que pedi|que llevo|que traigo|mi pedido|el pedido|mi carrito|el carrito|resumen|el link|link de pago|mi orden|mis datos|donde lo mandas)\b/.test(q);

    if (hayCarrito && !pedido.size && !quiereVaciar && !quiereQuitar &&
        (preguntaPedido || quiereCerrar || cpNuevo)) {

      let envio = null;
      if (cpNuevo) {
        Comprador.fijar('cp', cpNuevo);
        /* El costo y la fecha los da el servidor de envíos, que sí responde
           aunque Gemini no: son dos servicios distintos del mismo backend. */
        envio = await cotizarEnvio(cpNuevo);
      }

      const cabecera = envio
        ? 'Cotizado a **CP ' + cpNuevo + '**. Tu pedido queda así:\n\n'
        : 'Tu pedido, punto por punto:\n\n';

      if (this.checkoutPausado) {
        return { reply: cabecera + desglosePedido() + '\n\nEl pago en línea de Valquiria Dental está pausado. Puedes consultar por WhatsApp.',
          acciones:[{ tipo:'whatsapp' }, { tipo:'carrito' }] };
      }

      const faltan = Comprador.faltantes();
      if (faltan.length) {
        return { reply: cabecera + desglosePedido() +
          '\n\nPara generar el link de pago necesito tus datos de entrega.',
          datos: faltan };
      }
      return { reply: cabecera + desglosePedido() + '\n\n¿Te genero el link de pago?',
        acciones:[{ tipo:'pago' }, { tipo:'whatsapp' }, { tipo:'carrito' }] };
    }

    /* ── Vaciar el carrito ──────────────────────────────────────────────── */
    if (quiereVaciar) {
      if (!Carrito.piezas()) {
        return { reply: 'Tu carrito ya está vacío. ¿Te armo un pedido? Dime qué ' +
          'práctica necesitas —endodoncia, pulpotomía, kit completo o tipo Nissin—.' };
      }
      const r = await Carrito.aplicar([{ tipo: 'reemplazar', items: [] }], revision);
      if (!r.ok) return respuestaCarritoObsoleto();
      return { reply:
        'Listo, vacié tu carrito.\n\n¿Qué quieres poner en su lugar?',
        acciones:[{ tipo:'carrito' }] };
    }

    if (pedido.size && (quiereQuitar || quiereComprar || pedido.size > 1)) {
      const ops = [...pedido].map(([sku, { n, verbo, explicita }]) => ({
        sku, cantidad: n, tipo: verbo === 'quitar' ? (explicita ? 'restar' : 'quitar') : 'agregar'
      }));
      const r = await Carrito.aplicar(ops, revision);
      if (r.motivo === 'revision') return respuestaCarritoObsoleto();
      if (r.motivo === 'cantidad_o_sku') {
        return { reply: 'El carrito sigue igual. Indica cantidades enteras entre 1 y ' + TOPE_POR_LINEA + '.' };
      }
      const cambios = r.detalles.filter(d => d.aplicada > 0);
      const mensajes = cambios.map(d => (d.tipo === 'agregar' ? 'Agregué ' : 'Quité ') +
        '**' + d.aplicada + ' × ' + porSku(d.sku).nombre + '**.');
      if (r.motivo === 'tope') {
        mensajes.push(cambios.length ? 'Apliqué el tope por línea.' : 'No agregué unidades. Ya alcanzaste el tope por línea.');
      }
      if (!mensajes.length) mensajes.push('Esa línea no estaba en tu carrito.');
      if (cpNuevo) {
        Comprador.fijar('cp', cpNuevo);
        await cotizarEnvio(cpNuevo);
      }
      if (Carrito.capturar().revision !== r.despues.revision) {
        mensajes.push('El carrito volvió a cambiar. Revisa el estado actual.');
      }
      const desglose = desglosePedido();
      return { reply: mensajes.join(' ') + (desglose ? '\n\n' + desglose : ''),
        acciones: desglose ? [{ tipo:'pago' }, { tipo:'whatsapp' }, { tipo:'carrito' }] : [{ tipo:'carrito' }] };
    }

    if (encontrados.length) {
      return { reply: 'Esto es lo que tengo para lo que me pides:',
        products: encontrados.slice(0, 3).map(x => ({ sku:x.p.sku, nombre:x.p.nombre, imagen:x.p.img })) };
    }

    /* Última red. Con carrito, NUNCA el catálogo desde cero: quien ya eligió
       no quiere que le vuelvan a preguntar qué práctica hace. */
    if (hayCarrito) {
      return { reply:
        'No te entendí del todo, pero **tu pedido sigue aquí**:\n\n' + desglosePedido() +
        '\n\n¿Lo cierro, le agrego algo o quito una línea?',
        acciones:[{ tipo:'pago' }, { tipo:'carrito' }, { tipo:'whatsapp' }] };
    }

    return { reply:
      'Te muestro el catálogo completo para que elijas. ¿Tu práctica es de **endodoncia**, ' +
      '**pulpotomía**, necesitas un **kit completo de 32 dientes** o algo compatible con ' +
      '**tipodonto Nissin**?',
      products: PRODUCTOS.map(p => ({ sku:p.sku, nombre:p.nombre, imagen:p.img })) };
  }
};

/* ── Toast ───────────────────────────────────────────────────────────────── */
function respuestaCarritoObsoleto() {
  return { reply: 'Tu carrito cambió mientras respondía; no apliqué ese cambio.', acciones: [] };
}

let relojToast;
/* Lo que el tope de protección dejó fuera se dice, no se esconde. */
function avisoMutacion(sku, r) {
  if (r.motivo === 'carrito_por_revisar') {
    toast('Abre el carrito para revisar lo que quedó guardado.');
    return;
  }
  const d = r.detalles.find(it => it.sku === sku);
  if (!d || r.motivo !== 'tope') {
    toast('Indica una cantidad entera válida para actualizar el carrito.');
    return;
  }
  toast('Se agregaron ' + d.aplicada + ' piezas. Quedaron ' + d.total +
    ' en la línea, con un tope de ' + TOPE_POR_LINEA + '.');
}

function toast(m) {
  $('#toast-msg').textContent = m + (nucleoCarrito.persistente ? '' : ' Este carrito no se conservará al cerrar o recargar.');
  $('#toast').classList.add('on');
  clearTimeout(relojToast);
  relojToast = setTimeout(() => $('#toast').classList.remove('on'), 7000);
}

/* ═══════════════════════════════════════════════════════════════════════════
   ENLACES DE EVENTOS
   ═══════════════════════════════════════════════════════════════════════════ */
document.addEventListener('click', e => {
  if (e.target.closest('.abrir-asesor')) { e.preventDefault(); Asesor.abrir(); abrirDrawer(false); return; }
  if (e.target.closest('[data-cierra-drawer]')) abrirDrawer(false);
  if (e.target.closest('#menu a')) cerrarMenu();
});

$('#cart-btn').addEventListener('click', () => abrirDrawer(true));
$('#drawer-x').addEventListener('click', () => abrirDrawer(false));
$('#velo').addEventListener('click', () => abrirDrawer(false));
$('#asesor-btn').addEventListener('click', () => Asesor.abierto ? Asesor.cerrar() : Asesor.abrir());
$('#asesor-x').addEventListener('click', () => Asesor.cerrar());

addEventListener('keydown', e => {
  if (e.key === 'Tab' && $('#drawer').classList.contains('on')) contenerTabDrawer(e);
  if (e.key !== 'Escape') return;
  if ($('#drawer').classList.contains('on')) abrirDrawer(false);
  else if (Asesor.abierto) Asesor.cerrar();
  else if ($('#menu').classList.contains('on')) cerrarMenu();
});

/* Catálogo: cantidad y agregar */
$('#grid')?.addEventListener('click', async e => {
  const card = e.target.closest('.card'); if (!card) return;
  const input = card.querySelector('.qty input');
  const paso = e.target.closest('[data-d]');
  if (paso) {
    input.value = Math.max(1, Math.min(99, (+input.value || 1) + (+paso.dataset.d)));
    return;
  }
  if (e.target.closest('.add')) {
    /* El paso del selector (1–99) es un límite por OPERACIÓN; el de la línea
       es TOPE_POR_LINEA. Se informa lo que de verdad entró. */
    const pedida = cantidadValida(input.value);
    if (pedida === null || pedida > 99) { toast('Elige de 1 a 99 piezas enteras por operación.'); return; }
    const r = await Carrito.agregar(card.dataset.sku, pedida);
    const p = porSku(card.dataset.sku);
    if (r.ok) toast('Agregué ' + pedida + ' × ' + p.nombre + ' a tu carrito.');
    else avisoMutacion(card.dataset.sku, r);
    input.value = 1;
  }
});

/* Carrito: cantidades, quitar, pagar, WhatsApp */
$('#drawer').addEventListener('click', async e => {
  if (e.target.closest('[data-reiniciar-carrito]')) {
    if (await nucleoCarrito.reiniciar()) { Carrito.cambio(); toast('Empezaste un carrito nuevo.'); }
    else { Carrito.refrescar(); toast('El carrito necesita revisión.'); }
    return;
  }
  const fila = e.target.closest('.ci');
  if (fila) {
    const sku = fila.dataset.sku;
    if (e.target.closest('[data-quitar]')) { Carrito.quitar(sku); return; }
    const paso = e.target.closest('[data-d]');
    if (paso) {
      const r = await Carrito.aplicar([{ tipo: paso.dataset.d === '1' ? 'agregar' : 'restar', sku, cantidad: 1 }]);
      if (!r.ok) avisoMutacion(sku, r);
      return;
    }
  }
  if (e.target.closest('#ir-pagar')) { irAPagar(e.target.closest('#ir-pagar')); return; }
  const wa = e.target.closest('#ir-wa');
  if (wa) { e.preventDefault(); window.open(urlWhatsApp(textoPedido(folio())), '_blank', 'noopener'); }
});

/* Asesor: envío y textarea que crece */
$('#asesor-form').addEventListener('submit', e => {
  e.preventDefault();
  const campo = $('#asesor-in');
  const t = campo.value;
  campo.value = '';
  /* Al vaciarse vuelve a una línea, y hay que quitarle también la marca de
     tope: si el mensaje enviado llegaba al máximo, el campo se quedaba con
     la barra de scroll puesta sobre un campo ya vacío. */
  campo.style.height = 'auto';
  campo.classList.remove('tope');
  Asesor.enviar(t);
});
/* Alto del campo = alto de su contenido, hasta el tope. `height:auto` antes de
   medir no es opcional: `scrollHeight` incluye el alto ya fijado, así que sin
   soltarlo el campo crece y nunca vuelve a encogerse al borrar texto. */
const TOPE_CAMPO = 120;
function ajustarCampo(campo) {
  campo.style.height = 'auto';
  const alto = Math.min(campo.scrollHeight, TOPE_CAMPO);
  campo.style.height = alto + 'px';
  /* Solo al llegar al tope hay algo que desplazar. */
  campo.classList.toggle('tope', campo.scrollHeight > TOPE_CAMPO);
}

$('#asesor-in').addEventListener('input', function () { ajustarCampo(this); });

/* Al enfocar en móvil el teclado tapa media pantalla. Para cuando el sistema
   termina de levantarlo y `visualViewport` ya reporta el alto nuevo, el hilo
   tiene que estar abajo del todo: si no, el visitante ve el centro de la
   conversación y su propio mensaje queda fuera de cuadro. Los dos tiempos
   cubren los dos ritmos de animación de teclado que hay entre iOS y Android. */
$('#asesor-in').addEventListener('focus', function () {
  if (!Viewport.esHoja()) return;
  [180, 420].forEach(t => setTimeout(() => Asesor.fin(), t));
});
$('#asesor-in').addEventListener('keydown', function (e) {
  if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); $('#asesor-form').requestSubmit(); }
});

addEventListener('scroll', () => {
  $('#nav').classList.toggle('stuck', scrollY > 40);
}, { passive: true });

/* ═══════════════════════════════════════════════════════════════════════════
   ARRANQUE
   ───────────────────────────────────────────────────────────────────────────
   La primera figura es la de la ruta con la que entró el visitante: si llega
   directo a #/dental, muestreamos el molar y no la valquiria. Nadie debería
   esperar por una pieza que no va a ver.
   ═══════════════════════════════════════════════════════════════════════════ */
let appMontada = false;
async function arrancar() {
  if (appMontada) return;
  appMontada = true;
  /* Antes de leer al comprador: el cajón viejo de localStorage se vacía y
     nunca se consulta (ver entrega-privada.js). */
  try { purgarCompradorAntiguo(localStorage); } catch { /* almacenamiento bloqueado */ }
  $('#anio').textContent = new Date().getFullYear();
  await Carrito.cargar();
  Comprador.cargar();
  Memoria.borrar('vq_envio_v1', true);
  Viewport.iniciar();
  Carrito.refrescar();
  document.documentElement.dataset.comercioListo = '1';

  /* El hilo del Asesor se repinta ANTES de navegar: si el visitante viene de
     pagar, lo primero que tiene que ver al abrir el panel es su propia
     conversación, y encima de ella la confirmación. */
  const hiloRestaurado = Asesor.restaurar();

  /* Los botones no se repintan con el hilo —son acciones de un turno que ya
     pasó—, así que una conversación restaurada terminaba en texto y sin nada
     que tocar. Si el carrito sigue lleno, la botonera vuelve al final: con el
     carrito de AHORA, no con el de ayer. */
  if (hiloRestaurado && Carrito.piezas() > 0 && rutaActual() !== '/gracias') {
    Asesor.acciones([{ tipo:'pago' }, { tipo:'whatsapp' }, { tipo:'carrito' }]);
  }

  /* Volvió de Mercado Pago sin pasar por /gracias: el botón de atrás del
     navegador, o un fallo que devuelve al home. Callarse aquí es lo peor que
     puede hacer la tienda — el cliente no sabe si pagó, si perdió el pedido
     ni a quién preguntarle. */
  const pagoPendiente = Memoria.leer(PAGO_EN_CURSO);
  if (pagoPendiente && rutaActual() !== '/gracias' && Carrito.piezas() > 0) {
    Asesor.saludado = true;
    const volviste = desglose => 'Volviste del checkout. **Tu carrito sigue aquí:**\n\n' + desglose +
      '\n\nPuedes retomar el mismo intento o consultar el estado por WhatsApp.';
    Asesor.decir(volviste(desglosePedido()), volviste(desglosePedido({ sinCp: true })));
    Asesor.acciones([{ tipo:'pago' }, { tipo:'whatsapp' }, { tipo:'carrito' }]);
    Asesor.abrir();
  }

  /* Entradas desde las páginas estáticas. Aquellas enlazaban a `#/catalogo` o
     `#/pack`, y el redirector de rutas antiguas del index las devolvía a la
     misma página de la que venían: el botón de comprar no llevaba a ninguna
     parte. Con un parámetro de query el redirector no se activa —solo mira el
     hash, y ahí ya no hay nada que reconozca— y la aplicación abre lo que se
     le pide. `?asesor=1` abre el Asesor, que es la tienda. */
  const entrada = parametrosVisita();

  /* Páginas multipágina (hoy /catalogo/): mismo carrito, mismo checkout y
     mismo Asesor, sin router de hash, sin preloader y sin escena 3D. */
  if (PAGINA !== 'spa') {
    pintarCatalogo();
    if (entrada.get('asesor') === '1') Asesor.abrir();
    setTimeout(() => {
      if (!Asesor.abierto && !Asesor.saludado) $('#asesor-punto')?.classList.add('on');
    }, 25000);
    return;
  }

  arrancarPortada(entrada);
}

function prepararDemoWeb(entrada) {
  const preguntas = {
    demo: '', precio: '¿Cuánto cuesta una página web para mi negocio?',
    recomendacion: '¿Qué paquete me recomiendas?',
    asistente: '¿Puedo tener un asistente inteligente como tú?',
    mantenimiento: '¿Cuánto cuesta mantener mi página?',
    comparacion: '¿Qué diferencia hay entre Corporate y Enterprise?',
    consultorio: 'Tengo un consultorio dental, ¿qué me recomiendas?',
    catalogo: 'Quiero un catálogo digital.',
    contratar: '¿Cómo puedo contratar?'
  };
  if (!Object.hasOwn(preguntas, entrada)) return;
  Asesor.contextoWeb = true;
  if (preguntas[entrada]) $('#asesor-in').value = preguntas[entrada];
}

function arrancarPortada(entrada) {
  montarRielPortada();
  const irA = '/' + (entrada.get('ir') || '');
  if (!RUTAS[hashPartido().ruta] && irA !== '/' && RUTAS[irA]) location.hash = '#' + irA;
  if (entrada.get('asesor') === '1') {
    prepararDemoWeb(entrada.get('web'));
    Asesor.abrir();
  }

  $('#pre').classList.add('gone');
  // Los botones de portada también quedan visibles con una escena pendiente.
  for (const elemento of lineasHero) if (elemento.classList.contains('acts')) elemento.classList.add('built');
  navegar(true);
  // La tipografía conserva la revelación por capas cuando la pieza responde.
  // Con recursos lentos o ausentes, el texto sigue siendo legible.
  setTimeout(() => { for (const elemento of lineasHero) elemento.classList.add('built'); }, 3200);
  setTimeout(() => {
    if (!Asesor.abierto && !Asesor.saludado) $('#asesor-punto').classList.add('on');
  }, 25000);
}

/* Los módulos son diferidos: cuando este se evalúa el DOM ya está parseado y
   la rama de 'loading' no llega a darse. Se deja por si alguien vuelve a
   cargar el archivo como script clásico. */
if (document.readyState === 'loading') addEventListener('DOMContentLoaded', arrancar, { once: true });
else arrancar();
