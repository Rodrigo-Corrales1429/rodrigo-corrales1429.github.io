/**
 * ============================================================================
 *  PRUEBAS — CATÁLOGO CANÓNICO Y NAVEGACIÓN COMERCIAL (Web 2.0, Fase 1)
 * ============================================================================
 *  Invariantes que esta fase promete y que nadie debe poder romper en silencio:
 *
 *    1. productos.json es la única fuente comercial; lo publicado sale de ahí.
 *    2. Lo publicado contiene solo campos públicos (nunca stock ni internos).
 *    3. /catalogo/ es canónica, indexable, útil sin JavaScript y vende.
 *    4. Comprar no depende de WebGL: la tienda no carga three.js ni .glb y
 *       app.js ya no importa la escena de forma estática.
 *    5. Toda entrada histórica a la tienda termina en /catalogo/ sin bucles.
 *    6. El sitemap solo lista URLs limpias, existentes e indexables.
 * ============================================================================
 */
"use strict";

const assert = require("assert");
const fs = require("fs");
const os = require("os");
const path = require("path");
const vm = require("vm");
const { execFileSync, spawnSync } = require("child_process");
const { pathToFileURL } = require("url");

const ROOT = __dirname;
const leer = f => fs.readFileSync(path.join(ROOT, f), "utf8");

const pruebas = [];
const test = (nombre, fn) => pruebas.push({ nombre, fn });

const SKUS = ["ValEnd", "ValPulpo", "DientesRealistas", "Endotnissin"];
const CAMPOS = ["sku", "nombre", "corto", "precio", "regular", "img", "claves"];
const BACKEND = "https://rodrigo-corrales1429-github-io.onrender.com";

function silenciar(fn) {
  const log = console.log; console.log = () => {};
  try { return fn(); } finally { console.log = log; }
}

async function modulo(rel) {
  const emitir = process.emitWarning;
  process.emitWarning = (w, ...r) => String(w && w.message || w).includes("Module type of")
    ? undefined : emitir.call(process, w, ...r);
  try { return await import(pathToFileURL(path.join(ROOT, rel)).href); }
  finally { process.emitWarning = emitir; }
}

/* ── 1 y 2: datos públicos ─────────────────────────────────────────────── */

test("los datos públicos son exactamente los 4 SKU con los precios de catalog.js", async () => {
  const { PRODUCTOS } = await modulo("assets/js/catalogo-datos.js");
  const { getCatalogoActivo } = silenciar(() => require("./catalog.js"));
  assert.deepStrictEqual(PRODUCTOS.map(p => p.sku), SKUS, "SKU u orden distintos");
  for (const fuente of getCatalogoActivo()) {
    const pub = PRODUCTOS.find(p => p.sku === fuente.sku);
    assert.ok(pub, `${fuente.sku} no se publicó`);
    assert.strictEqual(pub.precio, fuente.precio_centavos, `precio de ${fuente.sku}`);
    assert.strictEqual(pub.regular, fuente.precio_regular_centavos, `regular de ${fuente.sku}`);
    assert.strictEqual(pub.img, fuente.imagen, `imagen de ${fuente.sku}`);
  }
});

test("lo publicado lleva solo campos permitidos: ni stock ni datos internos", async () => {
  const { PRODUCTOS } = await modulo("assets/js/catalogo-datos.js");
  for (const p of PRODUCTOS) {
    assert.deepStrictEqual(Object.keys(p), CAMPOS, `campos de ${p.sku}`);
    assert.ok(Object.isFrozen(p), `${p.sku} debe ser inmutable`);
  }
  const texto = leer("assets/js/catalogo-datos.js");
  for (const prohibido of ["stock", "activo", "descripcion", "keywords", "costo"]) {
    assert.ok(!new RegExp(`"${prohibido}"`).test(texto), `se publicó "${prohibido}"`);
  }
});

test("el tope del carrito es el del servidor, no un stock inventado", async () => {
  const { TOPE_POR_LINEA, ENVIO_GRATIS_DESDE } = await modulo("assets/js/catalogo-datos.js");
  const qe = silenciar(() => require("./quote-engine.js"));
  if (!process.env.CANTIDAD_MAXIMA_POR_LINEA) assert.strictEqual(TOPE_POR_LINEA, qe.CANTIDAD_MAXIMA_POR_LINEA);
  if (!process.env.ENVIO_GRATIS_DESDE_CENTAVOS) assert.strictEqual(ENVIO_GRATIS_DESDE, qe.ENVIO_GRATIS_DESDE_CENTAVOS);
  const app = leer("assets/js/app.js");
  assert.ok(!/p\.stock/.test(app), "el carrito sigue limitado por un stock fijo del frontend");
  assert.ok(!/stock\s*:\s*\d+/.test(app), "app.js conserva un stock escrito a mano");
  assert.ok(app.includes("TOPE_POR_LINEA"), "el carrito no usa el tope del servidor");
});

test("el gate detecta un precio editado a mano en la tienda", () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "vq-catalogo-"));
  try {
    for (const f of ["catalog.js", "quote-engine.js", "productos.json", "index.html",
      "assets/js/tarjeta-producto.js", "assets/js/catalogo-datos.js", "catalogo/index.html",
      "scripts/generar-catalogo.js", "scripts/plantillas/catalogo.html"]) {
      fs.mkdirSync(path.dirname(path.join(tmp, f)), { recursive: true });
      fs.copyFileSync(path.join(ROOT, f), path.join(tmp, f));
    }
    const gen = path.join(tmp, "scripts/generar-catalogo.js");
    const limpio = spawnSync(process.execPath, [gen, "--check"], { encoding: "utf8" });
    assert.strictEqual(limpio.status, 0, "la copia íntegra debería pasar: " + limpio.stderr);
    const html = path.join(tmp, "catalogo/index.html");
    fs.writeFileSync(html, fs.readFileSync(html, "utf8").replace("$401.83", "$399.00"));
    const alterado = spawnSync(process.execPath, [gen, "--check"], { encoding: "utf8" });
    assert.strictEqual(alterado.status, 1, "un precio editado a mano pasó el gate");
    assert.ok(alterado.stderr.includes("catalogo/index.html"), "el gate no nombra el archivo");
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
});

/* ── 3: /catalogo/ canónica, indexable y comercial ─────────────────────── */

const catalogo = leer("catalogo/index.html");

test("/catalogo/ es canónica, indexable y sin redirecciones", () => {
  assert.ok(catalogo.includes('<link rel="canonical" href="https://valquiriainc.com/catalogo/">'));
  assert.ok(catalogo.includes('name="robots" content="index,follow,max-image-preview:large"'));
  assert.ok(!/noindex/i.test(catalogo), "la tienda no puede llevar noindex");
  assert.ok(!/http-equiv="refresh"/i.test(catalogo), "la tienda no puede redirigir");
  assert.ok(!/location\.(replace|assign|href\s*=)/.test(catalogo), "la tienda no puede redirigir por script");
  assert.strictEqual((catalogo.match(/<h1[\s>]/g) || []).length, 1, "debe haber exactamente un H1");
  const titulo = catalogo.match(/<title>([^<]+)<\/title>/)[1];
  const home = leer("index.html").match(/<title>([^<]+)<\/title>/)[1];
  assert.notStrictEqual(titulo, home, "título duplicado con la portada");
  assert.ok(/<meta name="description" content="[^"]{50,170}">/.test(catalogo), "descripción ausente o fuera de rango");
});

test("/catalogo/ muestra los 4 productos y precios en HTML, sin JavaScript", async () => {
  const { PRODUCTOS } = await modulo("assets/js/catalogo-datos.js");
  const { mxnTarjeta } = await modulo("assets/js/tarjeta-producto.js");
  for (const p of PRODUCTOS) {
    assert.ok(catalogo.includes(`data-sku="${p.sku}"`), `falta la tarjeta de ${p.sku}`);
    assert.ok(catalogo.includes(mxnTarjeta(p.precio)), `falta el precio de ${p.sku}`);
  }
  assert.ok(/<noscript>[\s\S]*wa\.me\/527717959131[\s\S]*<\/noscript>/.test(catalogo),
    "sin JavaScript no hay canal de compra");
});

test("/catalogo/ vende: mismo carrito, checkout y Asesor que la portada", () => {
  assert.ok(catalogo.includes('data-pagina="catalogo"'), "falta el modo de página");
  for (const id of ['id="grid"', 'id="cart-btn"', 'id="drawer"', 'id="drawer-items"',
    'id="drawer-pie"', 'id="asesor-btn"', 'id="asesor"', 'id="asesor-form"', 'id="toast"']) {
    assert.ok(catalogo.includes(id), `falta ${id}`);
  }
  assert.ok(/<script type="module" src="\/assets\/js\/app\.js\?v=\d+"><\/script>/.test(catalogo),
    "la tienda no carga el módulo comercial");
  const vApp = leer("index.html").match(/assets\/js\/app\.js\?v=(\d+)/)[1];
  assert.ok(catalogo.includes(`app.js?v=${vApp}`), "la tienda y la portada cargan versiones distintas de app.js");
});

/* ── H1 (Fase 1.1): contrato DOM completo de app.js en la tienda ─────────── */

/* IDs que solo existen en la SPA (preloader, riel, vistas, retorno de pago). */
const SOLO_SPA = /^(pre|pre-.+|riel|riel-.+|escena|v-.+|gracias-.+|env-.+|tot-.+)$/;

function contratoDom(html) {
  const app = leer("assets/js/app.js");
  const usados = new Set([...app.matchAll(/\$\('#([A-Za-z][\w-]*)'\)|getElementById\('([A-Za-z][\w-]*)'\)/g)]
    .map(m => m[1] || m[2]).filter(id => !SOLO_SPA.test(id)));
  const ids = [...html.matchAll(/\sid="([^"]+)"/g)].map(m => m[1]);
  const faltan = [...usados].filter(id => !ids.includes(id));
  const repetidos = [...new Set(ids.filter((id, i) => ids.indexOf(id) !== i))];
  let balance = null;
  try {
    const { verificarBalance } = require("./scripts/generar-catalogo.js");
    verificarBalance(html.slice(html.indexOf("<body"), html.lastIndexOf("</body>")).replace(/^<body[^>]*>/, ""), "body");
  } catch (e) { balance = e.message; }
  return { usados, faltan, repetidos, balance };
}

test("H1: la tienda cumple el contrato DOM de app.js (IDs únicos, HTML cerrado)", () => {
  const r = contratoDom(catalogo);
  assert.ok(r.usados.has("toast-msg") && r.usados.has("cart-n") && r.usados.has("asesor-in"));
  assert.deepStrictEqual(r.faltan, [], "IDs que app.js necesita y la tienda no tiene");
  assert.deepStrictEqual(r.repetidos, [], "IDs repetidos");
  assert.strictEqual(r.balance, null, r.balance);
  assert.ok(/<div id="toast"[^>]*>\s*<div class="who">[^<]*<\/div><p id="toast-msg"><\/p>\s*<\/div>/.test(catalogo),
    "el toast debe llegar completo");
});

test("H1: la regresión falla con el HTML defectuoso de la Fase 1 original", () => {
  const defectuoso = leer("e2e/fixtures/catalogo-h1-defectuoso.html");
  const r = contratoDom(defectuoso);
  assert.ok(r.faltan.includes("toast-msg"), "debía detectar la falta de #toast-msg");
  assert.ok(r.balance, "debía detectar el <div id=toast> sin cerrar");
});

test("H1: el generador rechaza un fragmento compartido mal cerrado", () => {
  const { fragmento } = require("./scripts/generar-catalogo.js");
  const roto = "<!-- vq:compartido ASESOR --><div id=\"toast\"><div class=\"who\">x</div><!-- /vq:compartido ASESOR -->";
  assert.throws(() => fragmento(roto, "ASESOR"), /mal formado/);
  assert.throws(() => fragmento("<p>sin delimitadores</p>", "ASESOR"), /ausente/);
  const index = leer("index.html");
  for (const n of ["NAV", "MENU", "FOOTER", "CARRITO", "ASESOR"]) assert.ok(fragmento(index, n).length > 50, n);
});

/* ── 4: WebGL no es dependencia del comercio ───────────────────────────── */

test("la tienda no descarga three.js, Draco ni modelos .glb", () => {
  for (const prohibido of ["importmap", "three", "escena.js", ".glb", "draco", "wasm-unsafe-eval", "blob:"]) {
    assert.ok(!catalogo.toLowerCase().includes(prohibido.toLowerCase()), `la tienda menciona ${prohibido}`);
  }
});

test("app.js importa la escena solo de forma dinámica y con sustituto inerte", () => {
  const app = leer("assets/js/app.js");
  assert.ok(!/^\s*import\s+['"]\.\/escena\.js/m.test(app), "sigue el import estático de la escena");
  assert.ok(/import\(\s*['"]\.\/escena\.js/.test(app), "falta el import dinámico de la escena");
  assert.ok(app.includes("ESCENA_INERTE"), "falta el sustituto inerte de la escena");
});

test("un decodificador Draco que falla no deja la figura colgada", async () => {
  const modelo = leer("assets/js/modelo.js");
  assert.ok(/new DracoRecuperable\(\)/.test(modelo), "modelo.js usa el DRACOLoader sin protección");
  const { protegerWorkerDraco } = await modulo("assets/js/draco-recovery.js");
  const oyentes = {};
  let rechazos = 0, terminado = false, retirado = null, prevenido = false;
  const worker = {
    _callbacks: { a: { reject: () => rechazos++ }, b: { reject: () => rechazos++ } },
    addEventListener: (t, fn) => { oyentes[t] = fn; },
    terminate: () => { terminado = true; }
  };
  assert.strictEqual(protegerWorkerDraco(worker, w => { retirado = w; }), worker);
  oyentes.error({ preventDefault: () => { prevenido = true; } });
  assert.strictEqual(rechazos, 2, "las tareas pendientes deben rechazarse, no colgarse");
  assert.ok(terminado && retirado === worker && prevenido, "el worker fallido debe retirarse");
});

/* ── CSP de la tienda ──────────────────────────────────────────────────── */

test("la CSP de la tienda es estricta y exacta", () => {
  const csp = catalogo.match(/http-equiv="Content-Security-Policy" content="([^"]+)"/)[1];
  const directiva = n => (csp.split(";").map(s => s.trim()).find(s => s.startsWith(n + " ")) || "");
  assert.ok(!directiva("script-src").includes("unsafe-inline"), "script-src con unsafe-inline");
  assert.ok(!directiva("script-src").includes("unsafe-eval"), "script-src con eval");
  assert.strictEqual(directiva("connect-src"), `connect-src 'self' ${BACKEND}`);
  assert.ok(directiva("img-src").includes("https://res.cloudinary.com"), "las fotos quedarían bloqueadas");
  assert.ok(csp.includes("object-src 'none'") && csp.includes("base-uri 'self'"));
});

test("las tarjetas escapan texto hostil (XSS)", async () => {
  const { tarjetaProducto } = await modulo("assets/js/tarjeta-producto.js");
  const html = tarjetaProducto({ sku: 'X"><script>alert(1)</script>', nombre: "<img src=x onerror=alert(1)>",
    corto: "a&b", precio: 100, regular: 200, img: 'https://res.cloudinary.com/x" onload="alert(1)', claves: [] });
  assert.ok(!html.includes("<script>") && !html.includes("<img src=x"), "texto sin escapar");
  assert.ok(!/onload="alert/.test(html), "atributo inyectado");
});

/* ── 5: entradas históricas sin bucles ─────────────────────────────────── */

function correrRedirector(pathname, search, hash) {
  const index = leer("index.html");
  const scripts = [...index.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m => m[1]);
  const codigo = scripts.find(s => s.includes("var limpias"));
  assert.ok(codigo, "no encontré el redirector de compatibilidad");
  let destino = null;
  vm.runInNewContext(codigo, {
    URLSearchParams,
    location: { pathname, search, hash, replace: u => { destino = u; } }
  });
  return destino;
}

function correrAliasLux(search) {
  const codigo = leer("lux/index.html").match(/<script>([\s\S]*?)<\/script>/)[1];
  let destino = null;
  vm.runInNewContext(codigo, { URLSearchParams, location: { search, replace: u => { destino = u; } } });
  return destino;
}

test("toda entrada histórica a la tienda termina en /catalogo/", () => {
  assert.strictEqual(correrRedirector("/", "?ir=catalogo", ""), "/catalogo/");
  assert.strictEqual(correrRedirector("/", "", "#/catalogo"), "/catalogo/");
  assert.strictEqual(correrRedirector("/", "?ir=dental", "#/catalogo"), "/catalogo/");
  assert.strictEqual(correrRedirector("/", "", "#/catalogo?ref=wa"), "/catalogo/");
  assert.strictEqual(correrRedirector("/", "?ir=catalogo&asesor=1", ""), "/catalogo/?asesor=1");
});

test("M1: parámetros del hash y de la query se conservan con precedencia fija", () => {
  assert.strictEqual(correrRedirector("/", "", "#/catalogo?asesor=1"), "/catalogo/?asesor=1");
  assert.strictEqual(correrRedirector("/", "?ir=catalogo&utm_source=amazon", ""), "/catalogo/?utm_source=amazon");
  assert.strictEqual(correrRedirector("/", "?ir=catalogo", "#invalido"), "/catalogo/", "un hash no reconocido no gana");
  assert.strictEqual(correrRedirector("/", "?ir=catalogo&utm_campaign=q", "#/catalogo?utm_campaign=h&asesor=1"),
    "/catalogo/?asesor=1&utm_campaign=q", "la query gana; el hash completa");
  assert.strictEqual(correrRedirector("/", "", "#/dental?utm_source=wa"), "/dental/?utm_source=wa");
  assert.strictEqual(correrRedirector("/", "", "#/filosofia?utm_medium=x"), "/?utm_medium=x#filosofia");
});

test("Gate D: UTM conserva Unicode con precedencia y longitud acotadas", () => {
  const viaja = correrRedirector("/", "?ir=catalogo&utm_source=Me%CC%81xico%20Centro&utm_source=segundo",
    "#/catalogo?utm_source=hash&asesor=1");
  assert.strictEqual(viaja, "/catalogo/?asesor=1&utm_source=M%C3%A9xico%20Centro");
  assert.strictEqual(correrRedirector("/", "?ir=catalogo&utm_term=" + "ñ".repeat(110), ""),
    "/catalogo/?utm_term=" + encodeURIComponent("ñ".repeat(100)));
});

test("Gate D: paridad bloquea overrides incompatibles sin alterar artefactos", () => {
  const ruta = path.join(ROOT, "scripts/generar-catalogo.js");
  const limpia = { PATH: process.env.PATH };
  const ejecutar = env => spawnSync(process.execPath, [ruta, "--paridad"], {
    env: { ...limpia, ...env }, encoding: "utf8"
  });
  assert.strictEqual(ejecutar({}).status, 0);
  for (const [k, v] of Object.entries({ CANTIDAD_MAXIMA_POR_LINEA: "180",
    ENVIO_GRATIS_DESDE_CENTAVOS: "123456", COSTO_ENVIO_CENTAVOS: "43210",
    PRECIOS_LLEVAN_IVA: "false", IVA_TASA: "0.08" })) {
    const r = ejecutar({ [k]: v });
    assert.strictEqual(r.status, 1, k);
    assert.match(r.stderr, /configuración prevista difiere/);
  }
  assert.strictEqual(ejecutar({}).status, 0);
});

test("Gate D: las exclusiones y la verificación impiden publicar código y datos internos", () => {
  const config = leer("_config.yml");
  const archivos = fs.readdirSync(ROOT).filter(nombre => /^test-.*\.js$/.test(nombre));
  for (const nombre of [...archivos, "server.js", "verifier-asesor.js", "pedidos-retencion.js", "productos.json", "db", "docs", "e2e", "scripts"]) {
    assert.ok(config.split("\n").includes(`  - ${nombre}`), nombre);
  }
  const { verificarPublicacion } = require("./scripts/verificar-publicacion.js");
  const { paginas } = require("./scripts/valquiria-web-paginas");
  const directorio = fs.mkdtempSync(path.join(os.tmpdir(), "vq-pages-test-"));
  try {
    for (const [dir, nombres] of [["", ["index.html", "404.html", "robots.txt", "sitemap.xml", ".env", "server.js"]],
      ["catalogo", ["index.html"]], ["ia/web", ["index.html"]],
      ...paginas.map(página => [`ia/web/${página.segmento}`, ["index.html"]]),
      ["assets/js", ["catalogo-datos.js", "valquiria-web.js", "valquiria-web-oferta.js", "valquiria-web-guia.js"]],
      ["assets/css", ["valquiria-web.css"]], ["assets/vq-web", ["isotipo-90.png", "plataforma-portada-720.jpg",
        "og-lanzamiento.jpg", "og-servicio.jpg"]], ["db", ["001.sql"]]]) {
      const p = path.join(directorio, dir);
      fs.mkdirSync(p, { recursive: true });
      for (const nombre of nombres) fs.writeFileSync(path.join(p, nombre), "");
    }
    const r = verificarPublicacion(directorio);
    assert.deepStrictEqual(r.rechazados.sort(), [".env", "db", "server.js"]);
    assert.deepStrictEqual(r.faltantes, []);
  } finally { fs.rmSync(directorio, { recursive: true, force: true }); }
});

test("M1: no se propagan datos ajenos ni se tocan los retornos de pago", () => {
  const d = correrRedirector("/", "?ir=catalogo&email=a@b.c&payment_id=9&utm_source=<script>x", "");
  assert.strictEqual(d, "/catalogo/?utm_source=scriptx");
  assert.strictEqual(correrRedirector("/", "?ir=catalogo&asesor=javascript:alert(1)", ""), "/catalogo/");
  assert.strictEqual(correrRedirector("/", "", "#/gracias?collection_status=approved&payment_id=1"), null);
  assert.strictEqual(correrRedirector("/", "?ir=catalogo", "#/gracias?payment_id=1"), null, "el retorno de pago se queda");
});

test("el resto de las rutas conserva su comportamiento y no hay bucles", () => {
  assert.strictEqual(correrRedirector("/", "", "#/dental"), "/dental/");
  assert.strictEqual(correrRedirector("/", "?ir=dental", "#/dental"), null, "la SPA activa no debe salir");
  assert.strictEqual(correrRedirector("/", "", "#/gracias"), null, "el retorno de pago se queda en la SPA");
  assert.strictEqual(correrRedirector("/", "?ir=catalogo", "#/pack"), null, "un hash más reciente manda sobre el ir viejo");
  assert.strictEqual(correrRedirector("/", "", ""), null);
  assert.strictEqual(correrRedirector("/catalogo/", "?ir=catalogo", ""), null, "la tienda nunca redirige");
  const app = leer("assets/js/app.js");
  assert.ok(app.includes("location.replace('/catalogo/')"), "el router SPA no envía #/catalogo a la tienda");
  assert.ok(!leer("index.html").includes('id="v-catalogo"'), "la portada conserva una tienda duplicada");
});

/* ── 6: sitemap coherente ──────────────────────────────────────────────── */

test("el sitemap incluye /catalogo/ y solo URLs limpias, existentes e indexables", () => {
  const sitemap = leer("sitemap.xml");
  const locs = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map(m => m[1]);
  assert.ok(locs.includes("https://valquiriainc.com/catalogo/"), "falta /catalogo/");
  for (const loc of locs) {
    assert.ok(!loc.includes("?") && !loc.includes("#"), `URL no limpia: ${loc}`);
    const ruta = new URL(loc).pathname;
    const archivo = ruta === "/" ? "index.html" : ruta.slice(1) + "index.html";
    assert.ok(fs.existsSync(path.join(ROOT, archivo)), `${loc} no existe`);
    const html = leer(archivo);
    assert.ok(html.includes(`<link rel="canonical" href="${loc}">`), `${loc} no es canónica de sí misma`);
    assert.ok(!/name="robots" content="[^"]*noindex/.test(html), `${loc} tiene noindex`);
  }
});

test("todas las referencias locales de la tienda existen", () => {
  const refs = [...catalogo.matchAll(/(?:href|src)="([^"]+)"/g)].map(m => m[1]);
  const rotas = [];
  for (const ref of refs) {
    if (/^(?:https?:|mailto:|tel:|#)/.test(ref)) continue;
    const limpio = ref.split("#")[0].split("?")[0];
    if (!limpio) continue;
    let destino = limpio.startsWith("/") ? limpio.slice(1) : path.join("catalogo", limpio);
    if (!destino) destino = "index.html";
    if (destino.endsWith("/")) destino += "index.html";
    if (!fs.existsSync(path.join(ROOT, destino))) rotas.push(ref);
  }
  assert.deepStrictEqual(rotas, [], "referencias rotas");
});

test("el JSON-LD de la tienda es válido y no inventa productos ni reseñas", () => {
  const bloques = [...catalogo.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)];
  assert.strictEqual(bloques.length, 1);
  const tipos = JSON.parse(bloques[0][1])["@graph"].map(x => x["@type"]);
  for (const inventado of ["Product", "Offer", "AggregateRating", "Review"]) {
    assert.ok(!tipos.includes(inventado), `JSON-LD con ${inventado} sin fuente verificada`);
  }
});

test("los archivos generados no se publican con datos de la plantilla", () => {
  const cfg = leer("_config.yml");
  assert.ok(/^\s*-\s*scripts\s*$/m.test(cfg), "scripts/ (plantilla y generador) quedaría público");
  assert.ok(!/\{\{[A-Z_]+\}\}/.test(catalogo), "quedaron marcadores sin rellenar");
});

/* ── Cambio de marca: Valquiria Lux → Valquiria Llum ───────────────────── */

test("Llum: /llum/ es la página canónica e indexable de la división", () => {
  const llum = leer("llum/index.html");
  assert.ok(llum.includes('<link rel="canonical" href="https://valquiriainc.com/llum/">'));
  assert.ok(/name="robots" content="index,follow/.test(llum));
  assert.ok(!/\bValquiria Lux\b|>Lux</.test(llum), "la página nueva conserva el nombre anterior");
  assert.ok(leer("sitemap.xml").includes("<loc>https://valquiriainc.com/llum/</loc>"));
  assert.ok(!leer("sitemap.xml").includes("/lux/"), "el sitemap conserva la URL histórica");
});

test("Llum: /lux/ es un enlace histórico no indexable que conserva parámetros", () => {
  const lux = leer("lux/index.html");
  assert.ok(/name="robots" content="noindex,follow"/.test(lux));
  assert.ok(lux.includes('<link rel="canonical" href="https://valquiriainc.com/llum/">'));
  assert.ok(/<noscript><meta http-equiv="refresh" content="0;url=\/llum\/"><\/noscript>/.test(lux));
  assert.strictEqual(correrAliasLux(""), "/llum/");
  assert.strictEqual(correrAliasLux("?utm_source=ig&asesor=1&email=a@b.c"), "/llum/?asesor=1&utm_source=ig");
  assert.strictEqual(correrAliasLux("?next=https://evil.example"), "/llum/", "sin redirección abierta");
});

test("LLUM-01: el alias aplica la política Unicode de la portada", () => {
  const search = "?" + new URLSearchParams([
    ["utm_source", "Me\u0301xico Centro"], ["utm_source", "otro"], ["utm_content", "Il·luminacio\u0301"],
    ["utm_campaign", "ñ".repeat(110)], ["asesor", "1"], ["next", "https://externo.example"]
  ]);
  const destino = correrAliasLux(search);
  assert.strictEqual(destino, correrRedirector("/", search, "#/lux"));
  const url = new URL(destino, "https://valquiriainc.com");
  assert.strictEqual(url.origin + url.pathname, "https://valquiriainc.com/llum/");
  assert.deepStrictEqual(Object.fromEntries(url.searchParams), {
    asesor: "1", utm_source: "México Centro", utm_campaign: "ñ".repeat(100), utm_content: "Illuminació"
  });
});

test("Llum: rutas históricas por hash y navegación llevan a /llum/", () => {
  assert.strictEqual(correrRedirector("/", "", "#/lux"), "/llum/");
  assert.strictEqual(correrRedirector("/", "", "#/llum"), "/llum/");
  assert.strictEqual(correrRedirector("/", "", "#/lux?utm_source=wa"), "/llum/?utm_source=wa");
  assert.strictEqual(correrRedirector("/", "?ir=llum", "#/llum"), null, "la SPA activa conserva su vista");
  for (const f of ["index.html", "catalogo/index.html", "dental/index.html", "ia/index.html", "3d/index.html",
    "pack/index.html", "llum/index.html", "gracias/index.html"]) {
    const html = leer(f);
    assert.ok(!html.includes('href="/lux/"'), `${f} enlaza la URL histórica`);
    assert.ok(!/>(Valquiria )?Lux</.test(html), `${f} muestra Lux como nombre vigente`);
  }
});

test("Llum: el Asesor reconoce ambas denominaciones con la misma clave técnica", () => {
  const { consultarConocimiento } = silenciar(() => require("./conocimiento.js"));
  for (const t of ["Valquiria Llum", "llum", "Valquiria Lux", "lux"]) {
    const r = JSON.stringify(consultarConocimiento(t));
    assert.ok(r.includes("Valquiria Llum"), `«${t}» no lleva a Valquiria Llum`);
    assert.ok(r.includes('"clave":"lux"'), `«${t}» cambió la clave técnica`);
  }
});

test("LLUM-02: la ruta se deriva de una orden explícita y una división reconocida", () => {
  const { destinoNavegacionDivision } = silenciar(() => require("./conocimiento.js"));
  for (const orden of ["Llévame a Valquiria Llum", "Quiero visitar Valquiria Lux", "Abre la página de Llum", "Abre /lux/"]) {
    assert.deepStrictEqual(destinoNavegacionDivision(orden), { clave: "lux", ruta: "/llum" });
  }
  for (const orden of ["Cuéntame de Llum", "Quiero visitar primero Valquiria Lux", "Abre //externo.example/lux",
    "Abre /pack/../lux", "Abre /lux?ir=ia", "Abre /constructor", "Abre el catálogo", "Abre Valquiria Marte"]) {
    assert.strictEqual(destinoNavegacionDivision(orden), null, orden);
  }
});

(async () => {
  console.log("\n[WEB 2.0 · FASE 1] Catálogo canónico y navegación comercial");
  let ok = 0; const fallos = [];
  for (const { nombre, fn } of pruebas) {
    try { await fn(); ok++; console.log(`  ✓ ${nombre}`); }
    catch (e) { fallos.push(nombre); console.log(`  ✗ ${nombre}\n      ${e.message}`); }
  }
  console.log(`\n  ${ok} pasadas · ${fallos.length} fallidas`);
  if (fallos.length) process.exit(1);
})();
