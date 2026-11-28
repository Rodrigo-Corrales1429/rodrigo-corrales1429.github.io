#!/usr/bin/env node
/**
 * ============================================================================
 *  GENERADOR DEL CATÁLOGO PÚBLICO — Valquiria Web 2.0, Fase 1
 * ============================================================================
 *  Una sola fuente comercial: productos.json, leída por catalog.js (que valida
 *  y convierte a centavos). De ahí salen, de forma determinista:
 *
 *    assets/js/catalogo-datos.js   datos públicos que usa el carrito
 *    catalogo/index.html           la tienda canónica e indexable
 *
 *  Nadie edita esos dos archivos a mano. `--check` los regenera en memoria y
 *  falla si el disco no coincide: así un precio no puede divergir entre el
 *  backend, la tienda y la página que indexa Google.
 *
 *  Sólo se publican los campos de CAMPOS_PUBLICOS. Nunca stock, costos,
 *  descripciones internas ni el flag `activo` (los inactivos no se publican).
 *
 *  Uso:
 *    node scripts/generar-catalogo.js           escribe los archivos
 *    node scripts/generar-catalogo.js --check   sólo verifica (exit 1 si difiere)
 * ============================================================================
 */
"use strict";

const fs = require("fs");
const path = require("path");
const { pathToFileURL } = require("url");

const ROOT = path.resolve(__dirname, "..");

/* La salida no puede depender del entorno de quien la genera: un
   CANTIDAD_MAXIMA_POR_LINEA o un umbral de envío exportados en la terminal
   producirían archivos distintos en cada máquina. Se generan siempre con los
   valores por defecto del código, que son los que fijan las pruebas. */
const VARIABLES_COMERCIALES = [
  "CANTIDAD_MAXIMA_POR_LINEA", "ENVIO_GRATIS_DESDE_CENTAVOS", "COSTO_ENVIO_CENTAVOS",
  "PRECIOS_LLEVAN_IVA", "IVA_TASA"
];
const PARIDAD = process.argv.includes("--paridad");
const overrides = VARIABLES_COMERCIALES.filter(k => process.env[k] !== undefined);
if (!PARIDAD) for (const k of VARIABLES_COMERCIALES) delete process.env[k];

const SALIDA_DATOS = path.join(ROOT, "assets/js/catalogo-datos.js");
const SALIDA_HTML = path.join(ROOT, "catalogo/index.html");
const PLANTILLA = path.join(__dirname, "plantillas/catalogo.html");
const INDEX = path.join(ROOT, "index.html");

const CAMPOS_PUBLICOS = Object.freeze(["sku", "nombre", "corto", "precio", "regular", "img", "claves"]);

function silenciar(fn) {
  const log = console.log;
  console.log = () => {};
  try { return fn(); } finally { console.log = log; }
}

function datosPublicos() {
  const { getCatalogoActivo } = silenciar(() => require("../catalog.js"));
  const crudo = JSON.parse(fs.readFileSync(path.join(ROOT, "productos.json"), "utf8"));
  const publicacion = new Map(crudo.map(p => [p.sku, p.publicacion || {}]));

  const productos = getCatalogoActivo().map(p => {
    const pub = publicacion.get(p.sku) || {};
    const claves = Array.isArray(pub.claves) ? pub.claves : p.keywords;
    const fila = {
      sku: p.sku,
      nombre: typeof pub.nombre === "string" && pub.nombre.trim() ? pub.nombre : p.nombre,
      corto: typeof pub.corto === "string" && pub.corto.trim() ? pub.corto : p.descripcion_corta,
      precio: p.precio_centavos,
      regular: p.precio_regular_centavos,
      img: p.imagen,
      claves: claves.map(String)
    };
    if (!Number.isInteger(fila.precio) || fila.precio <= 0) throw new Error(`Precio inválido ${p.sku}`);
    if (!Number.isInteger(fila.regular) || fila.regular < fila.precio) throw new Error(`Precio regular inválido ${p.sku}`);
    if (!/^https:\/\/res\.cloudinary\.com\//.test(fila.img)) throw new Error(`Imagen fuera de la CSP ${p.sku}`);
    return { orden: Number.isInteger(pub.orden) ? pub.orden : 999, fila };
  });

  productos.sort((a, b) => a.orden - b.orden || a.fila.sku.localeCompare(b.fila.sku));
  return productos.map(x => {
    const limpio = {};
    for (const k of CAMPOS_PUBLICOS) limpio[k] = x.fila[k];
    return limpio;
  });
}

function moduloDatos(productos, topePorLinea, envioGratisDesde, costoEnvio, ivaIncluido, ivaTasa) {
  return [
    "/* GENERADO por scripts/generar-catalogo.js a partir de productos.json.",
    "   NO EDITAR A MANO: `npm run catalogo:generar` lo reescribe y",
    "   `npm run catalogo:check` falla si alguien lo cambia.",
    "   Sólo datos públicos: el stock real lo decide el servidor al pagar. */",
    "",
    `export const PRODUCTOS = Object.freeze(${JSON.stringify(productos, null, 2)}.map(Object.freeze));`,
    "",
    "/* Tope de protección por línea: el mismo que aplica quote-engine.js. No es",
    "   inventario; el servidor sigue siendo la autoridad final. */",
    `export const TOPE_POR_LINEA = ${topePorLinea};`,
    "/* Valores POR DEFECTO del código (quote-engine.js). La configuración",
    "   efectiva de Render puede sobrescribirlos: ver docs/WEB_2_0_FASE_1.md. */",
    `export const ENVIO_GRATIS_DESDE = ${envioGratisDesde};`,
    `export const COSTO_ENVIO = ${costoEnvio};`,
    `export const IVA_INCLUIDO = ${ivaIncluido};`,
    `export const IVA_TASA_PORCENTAJE = ${ivaTasa * 100};`,
    ""
  ].join("\n");
}

/* ── Fragmentos compartidos con la portada ─────────────────────────────────
   index.html marca cada fragmento con delimitadores explícitos
     <!-- vq:compartido NOMBRE --> … <!-- /vq:compartido NOMBRE -->
   Antes se buscaba "el primer </div> después de id=toast", que era el cierre
   del <div class="who"> interno: la tienda perdía #toast-msg y el cierre de
   #toast, y app.js fallaba al agregar productos (Fase 1.1, H1). Ahora cada
   fragmento se extrae completo y se rechaza si sus etiquetas no cuadran. */
const VACIAS = new Set(["area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "source", "track", "wbr", "path"]);

function verificarBalance(html, nombre) {
  const limpio = html.replace(/<!--[\s\S]*?-->/g, "").replace(/<(script|style)[\s\S]*?<\/\1>/g, "");
  const pila = [];
  for (const m of limpio.matchAll(/<(\/?)([a-zA-Z][a-zA-Z0-9-]*)\b[^>]*?(\/?)>/g)) {
    const [, cierre, etiqueta, autocierre] = m;
    const t = etiqueta.toLowerCase();
    if (VACIAS.has(t) || autocierre) continue;
    if (!cierre) { pila.push(t); continue; }
    const abierta = pila.pop();
    if (abierta !== t) throw new Error(`Fragmento ${nombre} mal formado: </${t}> cierra <${abierta || "nada"}>`);
  }
  if (pila.length) throw new Error(`Fragmento ${nombre} mal formado: quedan abiertas <${pila.join(">, <")}>`);
}

function fragmento(index, nombre) {
  const inicio = `<!-- vq:compartido ${nombre} -->`, fin = `<!-- /vq:compartido ${nombre} -->`;
  const i = index.indexOf(inicio);
  if (i < 0 || index.indexOf(inicio, i + 1) >= 0) throw new Error(`Delimitador ${nombre} ausente o repetido en index.html`);
  const j = index.indexOf(fin, i);
  if (j < 0) throw new Error(`Falta el cierre del delimitador ${nombre}`);
  if (index.indexOf(fin, j + fin.length) >= 0) throw new Error(`Cierre del delimitador ${nombre} repetido`);
  const html = index.slice(i + inicio.length, j).trim();
  verificarBalance(html, nombre);
  return html;
}

const absolutos = s => s.replace(/(src|href)="assets\//g, '$1="/assets/');

function fragmentos(index) {
  const nav = fragmento(index, "NAV")
    .replace('<li><a href="/catalogo/">Catálogo</a></li>',
             '<li><a href="/catalogo/" aria-current="page">Catálogo</a></li>');
  const fuentes = index.match(/<link href="https:\/\/fonts\.googleapis\.com\/css2[^>]*>/);
  if (!fuentes) throw new Error("No encontré las fuentes en index.html");
  const version = (re, nombre) => {
    const m = index.match(re);
    if (!m) throw new Error(`No encontré la versión de ${nombre} en index.html`);
    return m[1];
  };
  return {
    NAV: absolutos(nav),
    MENU: absolutos(fragmento(index, "MENU")),
    FOOTER: absolutos(fragmento(index, "FOOTER")),
    CARRITO: absolutos(fragmento(index, "CARRITO")),
    ASESOR: absolutos(fragmento(index, "ASESOR")),
    FUENTES: fuentes[0],
    VERSION_APP: version(/assets\/js\/app\.js\?v=(\d+)/, "app.js"),
    VERSION_CSS: version(/assets\/css\/valquiria\.css\?v=(\d+)/, "valquiria.css"),
    VERSION_PULSO: version(/assets\/js\/pulso\.js\?v=(\d+)/, "pulso.js")
  };
}

/* Hash CSP de cada <script> en línea, igual que scripts/csp-hashes.js: el
   contenido exacto entre etiquetas, SHA-256 en base64. */
function hashesEnLinea(html) {
  const crypto = require("crypto");
  return [...html.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g)]
    .map(m => `'sha256-${crypto.createHash("sha256").update(m[1], "utf8").digest("base64")}'`)
    .join(" ");
}

function rellenar(plantilla, valores) {
  const salida = plantilla.replace(/\{\{([A-Z_]+)\}\}/g, (m, k) => {
    if (!(k in valores)) throw new Error(`Marcador sin valor: ${m}`);
    return valores[k];
  });
  if (/\{\{(?!HASHES_SCRIPT\}\})[A-Z_]+\}\}/.test(salida)) throw new Error("Quedaron marcadores sin rellenar");
  return salida;
}

async function generar() {
  /* tarjeta-producto.js es un módulo ES del navegador; Node lo detecta solo y
     emite un aviso que no aporta nada aquí y ensucia la salida de npm test. */
  const emitir = process.emitWarning;
  process.emitWarning = function (w, ...resto) {
    if (String(w && w.message || w).includes("Module type of")) return;
    return emitir.call(process, w, ...resto);
  };
  const { tarjetaProducto, mxnTarjeta } = await import(
    pathToFileURL(path.join(ROOT, "assets/js/tarjeta-producto.js")).href);
  const { CANTIDAD_MAXIMA_POR_LINEA, ENVIO_GRATIS_DESDE_CENTAVOS, COSTO_ENVIO_CENTAVOS,
    PRECIOS_LLEVAN_IVA, IVA_TASA } =
    silenciar(() => require("../quote-engine.js"));
  process.emitWarning = emitir;

  const productos = datosPublicos();
  const index = fs.readFileSync(INDEX, "utf8");
  const html = rellenar(fs.readFileSync(PLANTILLA, "utf8"), {
    ...fragmentos(index),
    AVISO_GENERADO: "GENERADO por scripts/generar-catalogo.js desde productos.json y la plantilla " +
      "scripts/plantillas/catalogo.html. NO EDITAR A MANO.",
    TARJETAS: productos.map(tarjetaProducto).join(""),
    UMBRAL_ENVIO: mxnTarjeta(ENVIO_GRATIS_DESDE_CENTAVOS),
    HASHES_SCRIPT: "{{HASHES_SCRIPT}}"
  });
  /* El hash depende del HTML ya rellenado, así que se calcula al final. */
  const htmlFinal = html.replace("{{HASHES_SCRIPT}}", hashesEnLinea(html));
  return {
    [SALIDA_DATOS]: moduloDatos(productos, CANTIDAD_MAXIMA_POR_LINEA, ENVIO_GRATIS_DESDE_CENTAVOS,
      COSTO_ENVIO_CENTAVOS, PRECIOS_LLEVAN_IVA, IVA_TASA),
    [SALIDA_HTML]: htmlFinal
  };
}

async function main() {
  const soloRevisar = PARIDAD || process.argv.includes("--check");
  if (PARIDAD) {
    console.log("Paridad con la configuración prevista de esta ejecución. Sin acceso a producción.");
    if (!overrides.length) console.log("Se usan los valores predeterminados del motor.");
  } else if (overrides.length) {
    console.warn("Variables ignoradas al generar:", overrides.join(", "), "Ejecuta catalogo:paridad para verificarlas.");
  }
  const salidas = await generar();
  let divergentes = 0;
  for (const [archivo, contenido] of Object.entries(salidas)) {
    const rel = path.relative(ROOT, archivo);
    const actual = fs.existsSync(archivo) ? fs.readFileSync(archivo, "utf8") : null;
    if (actual === contenido) { console.log(`  ✓ ${rel} al día`); continue; }
    if (soloRevisar) { divergentes++; console.error(`  ✗ ${rel} difiere de productos.json/plantilla`); continue; }
    fs.writeFileSync(archivo, contenido);
    console.log(`  ↻ ${rel} regenerado`);
  }
  if (divergentes) {
    console.error(PARIDAD
      ? "La configuración prevista difiere de los datos públicos. Corrige la paridad antes de publicar."
      : "\nEjecuta npm run catalogo:generar y revisa el diff.");
    process.exit(1);
  }
}

if (require.main === module) {
  main().catch(e => { console.error(e.message); process.exit(1); });
}

module.exports = { generar, datosPublicos, CAMPOS_PUBLICOS, verificarBalance, fragmento };
