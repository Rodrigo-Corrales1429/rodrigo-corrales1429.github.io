"use strict";

/* ════════════════════════════════════════════════════════════════════════
   E2E — Web 2.0 · Fase 1: tienda canónica, rutas y comercio sin WebGL
   ────────────────────────────────────────────────────────────────────────
   Chromium real contra el sitio estático local y el backend real (server.js)
   con proveedor de IA simulado (harness.js). Nunca sale a Render, Gemini ni
   Mercado Pago: /api/pago se responde aquí y jamás crea una preferencia.
   ════════════════════════════════════════════════════════════════════════ */

const { test: base, expect } = require("@playwright/test");
const { startHarness } = require("./harness");
const { calcularCotizacion, centavosAPesos } = require("../quote-engine");

const BACKEND_HOST = "rodrigo-corrales1429-github-io.onrender.com";
const SKUS = ["ValEnd", "ValPulpo", "DientesRealistas", "Endotnissin"];

const test = base.extend({
  harness: [async ({}, use) => {
    const harness = await startHarness();
    try { await use(harness); } finally { await harness.stop(); }
  }, { scope: "worker" }],
  world: async ({ page, context, harness }, use) => {
    const world = { page, errores: [], pedidas: [], navegaciones: 0, chatModo: "real", pagos: [] };
    page.on("pageerror", e => world.errores.push(e.message));
    page.on("request", r => world.pedidas.push(r.url()));
    page.on("framenavigated", f => { if (f === page.mainFrame()) world.navegaciones++; });
    await context.route("**/*", async route => {
      const req = route.request();
      const url = new URL(req.url());
      if (url.origin === harness.siteUrl) return route.continue();
      if (url.hostname !== BACKEND_HOST) return route.abort("blockedbyclient"); // fotos, fuentes
      const cors = { "Access-Control-Allow-Origin": harness.siteUrl, "Content-Type": "application/json" };
      if (url.pathname === "/api/pago") {
        const pago = req.postDataJSON();
        world.pagos.push(pago.items);
        if (world.checkoutSintetico) {
          const { _raw } = calcularCotizacion(pago.items);
          const total = _raw.total_centavos + 1;
          const costo = _raw.envio_centavos + 1;
          return route.fulfill({ headers: cors, json: {
            url: "https://www.mercadopago.com.mx/checkout/e2e-sintetico",
            folio: world.folioCheckout || "VQ-SMOKETEST-A1B2C3", total: centavosAPesos(total),
            desglose: { total_centavos: total, envio_centavos: costo,
              envio: { cp: "42000", costo_centavos: costo, gratis: false } }
          } });
        }
        return route.fulfill({ status: 503, headers: cors,
          body: JSON.stringify({ error: "Pago simulado: no se crea ningún pago.", estado_intento: "sin_operacion" }) });
      }
      if (url.pathname === "/api/evento") return route.fulfill({ status: 204, headers: cors, body: "" });
      if (url.pathname.startsWith("/api/pedido/")) {
        // Verificación autoritativa SIMULADA del pedido: nunca consulta Mercado Pago.
        if (world.pedido === 404 || !world.pedido) return route.fulfill({ status: 404, headers: cors, body: "{}" });
        return route.fulfill({ status: 200, headers: cors, body: JSON.stringify({
          ok: true, estado: world.pedido, folio: decodeURIComponent(url.pathname.split("/").pop()) }) });
      }
      if (url.pathname === "/api/chat" && world.chatModo === "red-caida") return route.abort("failed");
      if (url.pathname === "/api/chat" && world.chatModo === "503") {
        return route.fulfill({ status: 503, headers: cors,
          body: JSON.stringify({ error: "El asesor no está disponible en este momento." }) });
      }
      const response = await harness.fetchBackend(route, url);
      return route.fulfill({ response, headers: { ...response.headers(), ...cors } });
    });
    await use(world);
  }
});

async function tiendaLista(page) {
  await expect(page.locator("#grid")).toHaveAttribute("data-listo", "1", { timeout: 15_000 });
}
async function spaLista(page) {
  await expect(page.locator("#pre")).toHaveClass(/gone/, { timeout: 25_000 });
}
const carrito = page => page.evaluate(() => (JSON.parse(localStorage.getItem("vq_carrito_v2") || "{}").lineas || []).map(({ sku, cantidad }) => ({ sku, cantidad })));

test("1-3 · /catalogo/ directa vende sin pasar por la portada ni descargar 3D", async ({ world, harness }) => {
  const { page } = world;
  const r = await page.goto(`${harness.siteUrl}/catalogo/`);
  expect(r.status()).toBe(200);
  await tiendaLista(page);
  await expect(page).toHaveURL(`${harness.siteUrl}/catalogo/`);
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", "https://valquiriainc.com/catalogo/");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Modelos dentales para práctica y entrenamiento.");
  for (const sku of SKUS) {
    const card = page.locator(`#grid .card[data-sku="${sku}"]`);
    await expect(card.locator(".buy")).toBeVisible();
    await card.locator(".add").click();
  }
  await expect(page.locator("#cart-n")).toHaveText("4");
  expect((await carrito(page)).map(i => i.sku).sort()).toEqual([...SKUS].sort());
  expect(world.pedidas.filter(u => /three|\.glb|draco|escena\.js/i.test(u)), "la tienda no pide 3D").toEqual([]);
  expect(world.errores).toEqual([]);
});

test("4-5 · cantidades y eliminación desde el carrito compartido", async ({ world, harness }) => {
  const { page } = world;
  await page.goto(`${harness.siteUrl}/catalogo/`);
  await tiendaLista(page);
  const endo = page.locator('#grid .card[data-sku="ValEnd"]');
  await endo.locator('[data-d="1"]').click();
  await endo.locator('[data-d="1"]').click();
  await endo.locator(".add").click();                       // 3 piezas
  await page.locator('#grid .card[data-sku="ValPulpo"] .add').click();
  await expect(page.locator("#cart-n")).toHaveText("4");
  await page.locator("#cart-btn").click();
  await expect(page.locator("#drawer")).toHaveAttribute("aria-hidden", "false");
  await page.locator('#drawer .ci[data-sku="ValEnd"] [data-d="-1"]').click();
  await expect(page.locator("#cart-n")).toHaveText("3");
  await page.locator('#drawer .ci[data-sku="ValPulpo"] [data-quitar]').click();
  await expect(page.locator("#cart-n")).toHaveText("2");
  expect(await carrito(page)).toEqual([{ sku: "ValEnd", cantidad: 2 }]);
});

test("6-8 · el carrito sobrevive recarga, divisiones, portada y atrás/adelante", async ({ world, harness }) => {
  const { page } = world;
  await page.goto(`${harness.siteUrl}/catalogo/`);
  await tiendaLista(page);
  await page.locator('#grid .card[data-sku="Endotnissin"] .add').click();
  await expect(page.locator("#cart-n")).toHaveText("1");
  await page.reload();
  await tiendaLista(page);
  await expect(page.locator("#cart-n")).toHaveText("1");
  await page.goto(`${harness.siteUrl}/dental/`);
  await page.goto(`${harness.siteUrl}/`);
  await spaLista(page);
  await expect(page.locator("#cart-n")).toHaveText("1");
  await page.goBack();
  await expect(page).toHaveURL(`${harness.siteUrl}/dental/`);
  await page.goBack();
  await expect(page).toHaveURL(`${harness.siteUrl}/catalogo/`);
  await tiendaLista(page);
  await expect(page.locator("#cart-n")).toHaveText("1");
  await page.goForward();
  await expect(page).toHaveURL(`${harness.siteUrl}/dental/`);
});

const HISTORICAS = [
  ["/#/catalogo", "/catalogo/"],
  ["/?ir=catalogo", "/catalogo/"],
  ["/?ir=catalogo&asesor=1", "/catalogo/?asesor=1"],
  ["/?ir=dental#/catalogo", "/catalogo/"],
  ["/catalogo", "/catalogo/"],
  ["/#/dental", "/dental/"]
];
for (const [entrada, destino] of HISTORICAS) {
  test(`9-11 · entrada histórica ${entrada} → ${destino} sin bucles`, async ({ world, harness }) => {
    const { page } = world;
    await page.goto(`${harness.siteUrl}${entrada}`);
    await expect(page).toHaveURL(`${harness.siteUrl}${destino}`);
    await page.waitForTimeout(1_500);                       // un bucle seguiría navegando
    await expect(page).toHaveURL(`${harness.siteUrl}${destino}`);
    expect(world.navegaciones, "sin cadena de redirecciones").toBeLessThanOrEqual(3);
    if (destino.startsWith("/catalogo/")) await tiendaLista(page);
    if (destino.endsWith("asesor=1")) await expect(page.locator("#asesor")).toHaveAttribute("aria-hidden", "false");
  });
}

test("11 · la SPA con un hash más reciente que el ir viejo conserva su vista", async ({ world, harness }) => {
  const { page } = world;
  await page.goto(`${harness.siteUrl}/?ir=catalogo#/pack`);
  await spaLista(page);
  await expect(page.locator("#v-pack")).toHaveClass(/on/);
  await expect(page).toHaveURL(`${harness.siteUrl}/?ir=pack#/pack`);
});

test("12 y 30 · menú móvil y tienda usable a 375 px", async ({ world, harness }) => {
  const { page } = world;
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto(`${harness.siteUrl}/catalogo/`);
  await tiendaLista(page);
  const desborda = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth);
  expect(desborda, "sin desbordamiento horizontal").toBe(false);
  for (const sel of ['#grid .card .add', '#grid .card [data-d="1"]']) {
    const caja = await page.locator(sel).first().boundingBox();
    expect(caja.height, `${sel} cumple 44 px`).toBeGreaterThanOrEqual(44);
  }
  await page.locator("#burger").click();
  await expect(page.locator("#menu")).toHaveClass(/on/);
  await page.locator("#menu").getByRole("link", { name: "Valquiria Dental" }).click();
  await expect(page).toHaveURL(`${harness.siteUrl}/dental/`);
});

test("17-19 · con el Asesor caído (503 o red) el carrito no se pierde", async ({ world, harness }) => {
  const { page } = world;
  await page.goto(`${harness.siteUrl}/catalogo/`);
  await tiendaLista(page);
  await page.locator('#grid .card[data-sku="ValEnd"] .add').click();
  await expect(page.locator("#cart-n")).toHaveText("1");
  for (const modo of ["503", "red-caida"]) {
    world.chatModo = modo;
    await page.locator("#asesor-btn").click();
    await expect(page.locator("#asesor")).toHaveAttribute("aria-hidden", "false");
    const resumenes = page.locator("#asesor-log .msj.bot").filter({ hasText: "Tu pedido, punto por punto" });
    const antes = await resumenes.count();
    await page.locator("#asesor-in").fill("¿cuánto es mi pedido?");
    await page.locator("#asesor-form").evaluate(f => f.requestSubmit());
    await expect(resumenes).toHaveCount(antes + 1, { timeout: 15_000 });
    await expect(resumenes.last()).toContainText("$401.83");
    await expect(page.locator("#cart-n")).toHaveText("1");
    expect(await carrito(page)).toEqual([{ sku: "ValEnd", cantidad: 1 }]);
    await page.locator("#asesor-x").click();
  }
  expect(world.errores).toEqual([]);
});

test("20 · sin WebGL la portada abre y la tienda vende", async ({ world, harness }) => {
  const { page } = world;
  await page.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (tipo, ...r) {
      return /webgl/i.test(tipo) ? null : original.call(this, tipo, ...r);
    };
  });
  await page.goto(`${harness.siteUrl}/`);
  await spaLista(page);
  await page.goto(`${harness.siteUrl}/catalogo/`);
  await tiendaLista(page);
  await page.locator('#grid .card[data-sku="ValPulpo"] .add').click();
  await expect(page.locator("#cart-n")).toHaveText("1");
});

for (const [nombre, patron, respuesta] of [
  ["21 · three.js no carga", "**/three.module.js", "abort"],
  ["22 · los modelos .glb no existen", "**/*.glb", 404]
]) {
  test(`${nombre}: el sitio entra sin figura y el comercio sigue`, async ({ world, harness, context }) => {
    const { page } = world;
    await context.route(patron, r => respuesta === "abort" ? r.abort("failed") : r.fulfill({ status: 404, body: "" }));
    await page.goto(`${harness.siteUrl}/`);
    await spaLista(page);
    await page.locator("#cart-btn").click();
    await expect(page.locator("#drawer")).toHaveAttribute("aria-hidden", "false");
    await page.goto(`${harness.siteUrl}/catalogo/`);
    await tiendaLista(page);
    await page.locator('#grid .card[data-sku="DientesRealistas"] .add').click();
    await expect(page.locator("#cart-n")).toHaveText("1");
  });
}

test("23 · /catalogo/ es útil sin JavaScript", async ({ browser, harness }) => {
  const ctx = await browser.newContext({ javaScriptEnabled: false });
  const page = await ctx.newPage();
  await ctx.route("**/*", r => new URL(r.request().url()).origin === harness.siteUrl ? r.continue() : r.abort());
  await page.goto(`${harness.siteUrl}/catalogo/`);
  await expect(page.locator("#grid .card")).toHaveCount(4);
  await expect(page.locator("#grid .card .price .now").first()).toContainText("$");
  await expect(page.locator('noscript, .cat-sinjs').first()).toBeAttached();
  await expect(page.locator("#grid .card .buy").first()).toBeHidden();
  await ctx.close();
});

test("24-25 · cada URL del sitemap responde 200 y es canónica de sí misma", async ({ world, harness }) => {
  const { page } = world;
  const xml = await (await page.request.get(`${harness.siteUrl}/sitemap.xml`)).text();
  const locs = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map(m => m[1]);
  expect(locs).toContain("https://valquiriainc.com/catalogo/");
  for (const loc of locs) {
    const ruta = new URL(loc).pathname;
    const r = await page.goto(`${harness.siteUrl}${ruta}`);
    expect(r.status(), loc).toBe(200);
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", loc);
  }
});

/* ════════════════════════ FASE 1.1 — remediación ════════════════════════ */

test("H1 · agregar no lanza pageerror, avisa y la cantidad vuelve a 1", async ({ world, harness }) => {
  const { page } = world;
  await page.goto(`${harness.siteUrl}/catalogo/`);
  await tiendaLista(page);
  const card = page.locator('#grid .card[data-sku="ValEnd"]');
  await card.getByRole("spinbutton").fill("3");
  await card.locator(".add").click();
  await expect(page.locator("#toast-msg")).toContainText("Agregué 3");
  await expect(card.getByRole("spinbutton")).toHaveValue("1");
  await expect(page.locator("#cart-n")).toHaveText("3");
  expect(world.errores).toEqual([]);
});

test("Gate A · catálogo original, drawer, Asesor y checkout sintético", async ({ world, harness }) => {
  const { page } = world;
  world.checkoutSintetico = true;
  await page.goto(`${harness.siteUrl}/catalogo/`);
  await tiendaLista(page);
  const card = page.locator('#grid .card[data-sku="ValEnd"]');
  await card.getByRole("spinbutton").fill("2");
  await card.getByRole("button", { name: "Agregar", exact: true }).click();
  await expect(page.locator("#toast")).toHaveClass(/on/);
  await expect(page.locator("#toast-msg")).toContainText("Agregué 2");
  await expect(card.getByRole("spinbutton")).toHaveValue("1");
  await expect(page.locator("#cart-n")).toHaveText("2");
  await page.reload();
  await tiendaLista(page);
  await expect(page.locator("#cart-n")).toHaveText("2");
  await page.locator("#cart-btn").click();
  await expect(page.locator('#drawer .ci[data-sku="ValEnd"]')).toBeVisible();
  await page.locator("#ir-pagar").click();
  await expect(page.locator("#asesor")).toHaveAttribute("aria-hidden", "false");
  const form = page.locator(".chat-datos:not(.listo)");
  await form.getByRole("textbox", { name: "Nombre completo", exact: true }).fill("Cliente sintético");
  await form.getByRole("textbox", { name: "WhatsApp", exact: true }).fill("7710000000");
  await form.getByRole("textbox", { name: "Correo", exact: true }).fill("gate-a@example.test");
  await form.getByRole("textbox", { name: "Código postal", exact: true }).fill("42000");
  await form.getByRole("textbox", { name: "Calle y número, colonia y ciudad", exact: true }).fill("Calle Prueba 1, Centro, Pachuca");
  await form.getByRole("button", { name: "Continuar", exact: true }).click();
  await page.locator('.chat-act[data-acc="pago"]').last().click();
  await expect(page.getByRole("button", { name: /Confirmar y pagar/ })).toBeVisible();
  expect(world.pagos).toEqual([[{ sku: "ValEnd", cantidad: 2 }]]);
  expect(world.errores).toEqual([]);
});

test("Gate B · 50 intercalaciones con Web Locks conservan altas y eliminaciones", async ({ world, harness, context }) => {
  test.setTimeout(120_000);
  const a = world.page;
  const b = await context.newPage();
  const destino = `${harness.siteUrl}/catalogo/`;
  await Promise.all([a.goto(destino), b.goto(destino)]);
  await Promise.all([tiendaLista(a), tiendaLista(b)]);
  const endo = { sku: "ValEnd", cantidad: 1 };
  const pulpo = { sku: "ValPulpo", cantidad: 1 };

  async function barrera(primera, segunda) {
    await a.evaluate(() => new Promise(resolve => {
      window.auditBloqueo = navigator.locks.request("vq_carrito_v2", () => new Promise(soltar => {
        window.auditSoltar = soltar;
        resolve();
      }));
    }));
    const esperarCola = n => a.waitForFunction(async cantidad => {
      const locks = await navigator.locks.query();
      return locks.pending.filter(lock => lock.name === "vq_carrito_v2").length === cantidad;
    }, n);
    try {
      await primera();
      await esperarCola(1);
      await segunda();
      await esperarCola(2);
    } finally {
      await a.evaluate(() => { window.auditSoltar(); return window.auditBloqueo; });
    }
  }

  for (let i = 0; i < 50; i++) {
    await a.evaluate(() => VQ.acciones.ejecutar([{ tipo: "carrito_set", items: [] }]));
    await barrera(
      () => a.locator('.card[data-sku="ValEnd"] .add').evaluate(el => el.click()),
      () => b.locator('.card[data-sku="ValPulpo"] .add').evaluate(el => el.click()));
    for (const p of [a, b]) await expect(p.locator("#cart-n")).toHaveText("2");
    expect(await carrito(a), `altas ${i + 1}`).toEqual([endo, pulpo]);
    await barrera(
      () => a.locator('#drawer .ci[data-sku="ValEnd"] [data-quitar]').evaluate(el => el.click()),
      () => b.locator('#drawer .ci[data-sku="ValEnd"] [data-d="-1"]').evaluate(el => el.click()));
    for (const p of [a, b]) await expect(p.locator("#cart-n")).toHaveText("1");
    expect(await carrito(b), `eliminación ${i + 1}`).toEqual([pulpo]);
  }
  await b.close();
  expect(world.errores).toEqual([]);
});

test("Gate B · cantidades inválidas conservan el carrito y el fallback informa el efecto real", async ({ world, harness }) => {
  const { page } = world;
  world.chatModo = "503";
  await page.goto(`${harness.siteUrl}/catalogo/`);
  await tiendaLista(page);
  const card = page.locator('.card[data-sku="ValEnd"]');
  for (const n of ["0", "-1", "2.5", "100", "1e300"]) {
    await card.getByRole("spinbutton").fill(n);
    await card.locator(".add").click();
    await expect(page.locator("#toast-msg")).toContainText("de 1 a 99 piezas enteras");
    await expect(page.locator("#cart-n")).toHaveText("0");
  }
  await page.evaluate(() => VQ.acciones.ejecutar([{ tipo: "carrito_set", items: [{ sku: "ValEnd", cantidad: 200 }] }]));
  const r = await page.evaluate(() => VQ.acciones.ejecutar([{ tipo: "carrito_set", items: [{ sku: "ValPulpo", cantidad: 201 }] }]));
  expect(r.motivo).toBe("cantidad_o_sku");
  await page.locator("#asesor-btn").click();
  await page.locator("#asesor-in").fill("agrega 2 Endo");
  await page.locator("#asesor-send").click();
  await expect(page.locator("#asesor-log .msj.bot").last()).toContainText("No agregué unidades");
  expect(await carrito(page)).toEqual([{ sku: "ValEnd", cantidad: 200 }]);
  expect(world.errores).toEqual([]);
});

test("Gate B · un envío tardío no aplica una tarifa al carrito cambiado", async ({ world, harness, context }) => {
  const { page } = world;
  let recibido, soltar;
  const solicitado = new Promise(resolve => { recibido = resolve; });
  const barrera = new Promise(resolve => { soltar = resolve; });
  await page.route(`https://${BACKEND_HOST}/api/envio`, async route => {
    recibido(route.request().postDataJSON().items);
    await barrera;
    await route.fulfill({ headers: { "access-control-allow-origin": harness.siteUrl }, json: {
      ok: true, destino: { cp: "42000" }, opciones: [{ costo_centavos: 22222, recomendada: true, costo: "$222.22" }]
    } });
  });
  const b = await context.newPage();
  try {
    await Promise.all([page.goto(`${harness.siteUrl}/catalogo/`), b.goto(`${harness.siteUrl}/catalogo/`)]);
    await Promise.all([tiendaLista(page), tiendaLista(b)]);
    await page.locator('.card[data-sku="ValEnd"] .add').click();
    await page.locator("#cart-btn").click();
    await page.locator("#env-cp").fill("42000");
    await page.locator("#env-calc").click();
    expect(await solicitado).toEqual([{ sku: "ValEnd", cantidad: 1 }]);
    await b.locator('.card[data-sku="ValPulpo"] .add').click();
    await expect(page.locator("#cart-n")).toHaveText("2");
    const respuesta = page.waitForResponse(`https://${BACKEND_HOST}/api/envio`);
    soltar();
    await respuesta;
    await expect(page.locator("#env-total")).toHaveText("$995.84");
    await expect(page.locator("#env-res")).not.toContainText("$222.22");
  } finally { soltar(); await b.close(); }
});

for (const [entrada, destino] of [
  ["/#/catalogo?asesor=1", "/catalogo/?asesor=1"],
  ["/?ir=catalogo&utm_source=amazon", "/catalogo/?utm_source=amazon"],
  ["/?ir=catalogo&utm_source=M%C3%A9xico%20Centro#/catalogo?utm_source=otro", "/catalogo/?utm_source=M%C3%A9xico%20Centro"],
  ["/?ir=catalogo#invalido", "/catalogo/"]
]) {
  test(`M1 · ${entrada} → ${destino}, con atrás y adelante`, async ({ world, harness }) => {
    const { page } = world;
    await page.goto(`${harness.siteUrl}/dental/`);
    await page.goto(`${harness.siteUrl}${entrada}`);
    await expect(page).toHaveURL(`${harness.siteUrl}${destino}`);
    await tiendaLista(page);
    await page.goBack();
    await expect(page).toHaveURL(`${harness.siteUrl}/dental/`);
    await page.goForward();
    await expect(page).toHaveURL(`${harness.siteUrl}${destino}`);
  });
}

/* Retorno de Mercado Pago: el carrito solo se vacía con verificación
   autoritativa (simulada) de /api/pedido, nunca por lo que diga la URL. */
const compradorFixture = { nombre: "Cliente sintético", whatsapp: "7710000000",
  email: "fixture@example.test", cp: "42000", direccion: "Calle Prueba 1, Centro, Pachuca" };

async function prepararRetorno(world, harness) {
  const { page } = world;
  world.checkoutSintetico = true;
  await page.addInitScript(comprador => {
    if (location.hostname === "127.0.0.1") sessionStorage.setItem("vq_comprador_v1", JSON.stringify(comprador));
  }, compradorFixture);
  await page.goto(`${harness.siteUrl}/catalogo/`);
  await tiendaLista(page);
  await page.locator('#grid .card[data-sku="ValEnd"] .add').click();
  await expect(page.locator("#cart-n")).toHaveText("1");
  await page.locator("#cart-btn").click();
  await page.locator("#ir-pagar").click();
  await expect(page.getByRole("button", { name: /Confirmar y pagar/ })).toBeVisible();
  return world.folioCheckout || "VQ-SMOKETEST-A1B2C3";
}

async function volverDePago(world, harness, estadoServidor, estadoUrl = "approved") {
  world.pedido = estadoServidor;
  const folio = await prepararRetorno(world, harness);
  const { page } = world;
  await page.goto(`${harness.siteUrl}/gracias/?collection_status=${estadoUrl}&external_reference=${folio}`);
  await expect(page).toHaveURL(/\/#\/gracias/);
  await spaLista(page);
}

for (const [nombre, servidor, url, rotulo, piezas] of [
  ["aprobado con verificación", "approved", "approved", "Pago confirmado", "0"],
  ["rechazado", "rejected", "rejected", "El pago no se completó", "1"],
  ["no verificable (404)", 404, "approved", "No pudimos verificar el pago", "1"],
  ["URL manipulada: dice aprobado, el servidor rechaza", "rejected", "approved", "El pago no se completó", "1"]
]) {
  test(`8 · retorno de pago ${nombre}`, async ({ world, harness }) => {
    test.setTimeout(60_000);
    await volverDePago(world, harness, servidor, url);
    await expect(world.page.locator("#gracias-estado")).toContainText(rotulo, { timeout: 30_000 });
    await expect(world.page.locator("#cart-n")).toHaveText(piezas);
  });
}

test("8 · retorno de pago pendiente no vacía el carrito", async ({ world, harness }) => {
  test.setTimeout(60_000);
  await volverDePago(world, harness, "pending", "pending");
  await expect(world.page.locator("#gracias-estado")).toContainText(/Confirmando el pago|No pudimos verificar/, { timeout: 30_000 });
  await expect(world.page.locator("#cart-n")).toHaveText("1");
});

for (const escenario of [
  { nombre: "SKU adicional", despues: [{ sku: "ValEnd", cantidad: 1 }, { sku: "ValPulpo", cantidad: 1 }], espera: [{ sku: "ValPulpo", cantidad: 1 }] },
  { nombre: "alta del mismo SKU", despues: [{ sku: "ValEnd", cantidad: 3 }], espera: [{ sku: "ValEnd", cantidad: 2 }] },
  { nombre: "eliminar y volver a agregar el mismo SKU", borrar: true, despues: [{ sku: "ValEnd", cantidad: 1 }], espera: [{ sku: "ValEnd", cantidad: 1 }], revisar: true },
  { nombre: "vaciar y recrear el carrito", borrar: true, despues: [{ sku: "ValEnd", cantidad: 2 }, { sku: "ValPulpo", cantidad: 1 }],
    espera: [{ sku: "ValEnd", cantidad: 2 }, { sku: "ValPulpo", cantidad: 1 }], revisar: true }
]) {
  test(`Gate C · retorno aprobado y duplicado con ${escenario.nombre}`, async ({ world, harness, context }) => {
    world.folioCheckout = "VQ-SMOKETEST-A1B2C3D4E5F6";
    world.pedido = "approved";
    const folio = await prepararRetorno(world, harness);
    if (escenario.borrar) await world.page.evaluate(() => VQ.acciones.ejecutar([{ tipo: "carrito_set", items: [] }]));
    await world.page.evaluate(items => VQ.acciones.ejecutar([{ tipo: "carrito_set", items }]), escenario.despues);
    const b = await context.newPage();
    try {
      const retorno = `${harness.siteUrl}/gracias/?collection_status=pending&external_reference=${folio}`;
      await b.goto(retorno);
      await expect(b.locator("#gracias-estado")).toContainText("Pago confirmado");
      if (escenario.revisar) await expect(b.locator("#asesor-log")).toContainText("necesitan revisión");
      await expect.poll(() => carrito(b)).toEqual(escenario.espera);
      await b.reload();
      await expect(b.locator("#gracias-estado")).toContainText("Pago confirmado");
      await expect.poll(() => carrito(b)).toEqual(escenario.espera);
    } finally { await b.close(); }
  });
}

test("Gate C · retorno sin vínculo de compra conserva el carrito aunque el servidor confirme", async ({ world, harness }) => {
  world.pedido = "approved";
  await world.page.goto(`${harness.siteUrl}/catalogo/`);
  await tiendaLista(world.page);
  await world.page.locator('#grid .card[data-sku="ValEnd"] .add').click();
  await expect(world.page.locator("#cart-n")).toHaveText("1");
  await world.page.goto(`${harness.siteUrl}/gracias/?collection_status=approved&external_reference=VQ-EXTERNO-A1B2C3D4E5F6`);
  await expect(world.page.locator("#gracias-estado")).toContainText("Pago confirmado");
  await expect(world.page.locator("#asesor-log")).toContainText("necesitan revisión");
  expect(await carrito(world.page)).toEqual([{ sku: "ValEnd", cantidad: 1 }]);
});

test("Gate C · fallo de red, recarga y otra pestaña reintentan con la misma clave", async ({ world, harness, context }) => {
  const claves = [];
  await context.route(`https://${BACKEND_HOST}/api/pago`, async route => {
    const req = route.request();
    claves.push({ key: await req.headerValue("idempotency-key"), visitante: req.postDataJSON().visitante });
    if (claves.length === 1) return route.abort("failed");
    return route.fulfill({ status: 503, headers: { "access-control-allow-origin": harness.siteUrl },
      json: { error: "Respuesta sintética transitoria" } });
  });
  await context.addInitScript(comprador => {
    if (location.hostname === "127.0.0.1") sessionStorage.setItem("vq_comprador_v1", JSON.stringify(comprador));
  }, compradorFixture);
  const { page } = world;
  await page.goto(`${harness.siteUrl}/catalogo/`);
  await tiendaLista(page);
  await page.locator('#grid .card[data-sku="ValEnd"] .add').click();
  await expect(page.locator("#cart-n")).toHaveText("1");
  const intentar = async p => {
    await p.locator("#cart-btn").click();
    await p.locator("#ir-pagar").click();
    await expect(p.locator("#asesor-log .msj.bot").last()).toContainText("No pude generar el link");
  };
  await intentar(page);
  await page.reload();
  await tiendaLista(page);
  await intentar(page);
  const b = await context.newPage();
  try {
    await b.goto(`${harness.siteUrl}/catalogo/`);
    await tiendaLista(b);
    await intentar(b);
  } finally { await b.close(); }
  expect(claves).toHaveLength(3);
  expect(claves[0].key).toMatch(/^[0-9a-f-]{36}$/);
  expect(claves).toEqual([claves[0], claves[0], claves[0]]);
});

test("Gate C · timeout del cliente conserva la identidad y la reusa", async ({ world, harness }) => {
  const { page } = world;
  const claves = [];
  let liberar;
  const espera = new Promise(resolve => { liberar = resolve; });
  await page.route(`https://${BACKEND_HOST}/api/pago`, async route => {
    claves.push(await route.request().headerValue("idempotency-key"));
    if (claves.length === 1) {
      await espera;
      await route.abort("timedout").catch(() => {});
      return;
    }
    await route.fulfill({ status: 503, headers: { "access-control-allow-origin": harness.siteUrl },
      json: { error: "Respuesta de prueba" } });
  });
  await page.addInitScript(comprador => {
    if (location.hostname === "127.0.0.1") sessionStorage.setItem("vq_comprador_v1", JSON.stringify(comprador));
  }, compradorFixture);
  try {
    await page.goto(`${harness.siteUrl}/catalogo/`);
    await tiendaLista(page);
    await page.locator('.card[data-sku="ValEnd"] .add').click();
    await expect(page.locator("#cart-n")).toHaveText("1");
    await page.locator("#cart-btn").click();
    await page.clock.install();
    await page.locator("#ir-pagar").click();
    await expect.poll(() => claves.length).toBe(1);
    await page.clock.fastForward(43_000);
    await expect(page.locator("#asesor-log .msj.bot").last()).toContainText("No pude generar el link");
    liberar();
    await page.locator('.chat-act[data-acc="pago"]').last().click();
    await expect.poll(() => claves.length).toBe(2);
    expect(claves[0]).toMatch(/^[0-9a-f-]{36}$/);
    expect(claves[1]).toBe(claves[0]);
  } finally { liberar(); }
});

test("F1 · una revisión obsoleta antes de enviar cancela sólo la preparación", async ({ world, harness }) => {
  const { page } = world;
  await page.addInitScript(comprador => {
    if (location.hostname !== "127.0.0.1") return;
    sessionStorage.setItem("vq_comprador_v1", JSON.stringify(comprador));
    const guardar = Storage.prototype.setItem;
    let retenido = false;
    Storage.prototype.setItem = function (clave, valor) {
      guardar.call(this, clave, valor);
      if (retenido || clave !== "vq_checkout_v1" || !JSON.parse(valor).intentos.some(i => i.estado === "preparado")) return;
      retenido = true;
      // El lock de preparar sigue ocupado. La barrera entra en la cola antes de que iniciar pueda pedirlo.
      window.barreraCheckout = navigator.locks.request(clave, () => new Promise(resolve => {
        window.permitirEnvio = resolve;
      }));
    };
  }, compradorFixture);
  world.checkoutSintetico = true;
  await page.goto(`${harness.siteUrl}/catalogo/`);
  await tiendaLista(page);
  await page.locator('.card[data-sku="ValEnd"] .add').click();
  await expect(page.locator("#cart-n")).toHaveText("1");
  await page.locator("#cart-btn").click();
  await page.locator("#ir-pagar").click();
  await expect.poll(() => page.evaluate(() => typeof window.permitirEnvio)).toBe("function");
  const antes = await page.evaluate(() => JSON.parse(localStorage.getItem("vq_checkout_v1")).intentos[0]);
  expect(antes.estado).toBe("preparado");
  await page.evaluate(() => VQ.acciones.ejecutar([{ tipo: "carrito_add", sku: "ValPulpo", cantidad: 1 }]));
  await expect(page.locator("#cart-n")).toHaveText("2");
  await page.evaluate(() => { window.permitirEnvio(); return window.barreraCheckout; });
  await expect(page.locator("#asesor-log .msj.bot").last()).toContainText("Tu carrito cambió");
  expect(world.pagos).toEqual([]);
  await page.locator('.chat-act[data-acc="pago"]').last().click();
  await expect(page.getByRole("button", { name: /Confirmar y pagar/ })).toBeVisible();
  expect(world.pagos).toEqual([[{ sku: "ValEnd", cantidad: 1 }, { sku: "ValPulpo", cantidad: 1 }]]);
  const despues = await page.evaluate(() => JSON.parse(localStorage.getItem("vq_checkout_v1")).intentos);
  expect(despues).toHaveLength(1);
  expect(despues[0].id).not.toBe(antes.id);
  expect(despues[0].estado).toBe("listo");
});

test("F2 · 400 y 503 de una operación incierta conservan la misma identidad tras recargar", async ({ world, harness }) => {
  const { page } = world;
  await page.addInitScript(comprador => {
    if (location.hostname === "127.0.0.1") sessionStorage.setItem("vq_comprador_v1", JSON.stringify(comprador));
  }, compradorFixture);
  const solicitudes = [];
  await page.route(`https://${BACKEND_HOST}/api/pago`, async route => {
    const req = route.request();
    solicitudes.push({ clave: await req.headerValue("idempotency-key"), visitante: req.postDataJSON().visitante });
    if (solicitudes.length === 1) return route.abort("failed");
    return route.fulfill({ status: solicitudes.length === 2 ? 400 : 503,
      headers: { "access-control-allow-origin": harness.siteUrl },
      json: { estado_intento: "sin_operacion", error: "Resultado de la solicitud actual" } });
  });
  await page.goto(`${harness.siteUrl}/catalogo/`);
  await tiendaLista(page);
  await page.locator('.card[data-sku="ValEnd"] .add').click();
  await expect(page.locator("#cart-n")).toHaveText("1");
  for (let n = 1; n <= 4; n++) {
    if (n > 1) { await page.reload(); await tiendaLista(page); }
    await page.locator("#cart-btn").click();
    await page.locator("#ir-pagar").click();
    await expect(page.locator("#asesor-log .msj.bot").last()).toContainText("No pude generar el link");
    await expect.poll(() => solicitudes.length).toBe(n);
    expect(await page.evaluate(() => JSON.parse(localStorage.getItem("vq_checkout_v1")).intentos[0].estado)).toBe("incierto");
  }
  expect(solicitudes).toEqual(Array(4).fill(solicitudes[0]));
});

test("F4 · corrupción con un intento listo exige recuperación visible y conserva el intento", async ({ world, harness, context }) => {
  await prepararRetorno(world, harness);
  const { page } = world;
  const original = await page.evaluate(() => localStorage.getItem("vq_checkout_v1"));
  const b = await context.newPage();
  try {
    await b.goto(`${harness.siteUrl}/catalogo/`);
    await tiendaLista(b);
    await b.evaluate(() => localStorage.setItem("vq_carrito_v2", "{roto"));
    await expect(page.locator("#cart-n")).toHaveText("!");
    await page.locator("#cart-btn").click();
    await expect(page.getByRole("status").filter({ hasText: "No pudimos leer el carrito guardado" })).toBeVisible();
    await expect(page.locator("#ir-pagar")).toHaveCount(0);
    expect(await page.evaluate(() => localStorage.getItem("vq_carrito_v2"))).toBe("{roto");
    await page.getByRole("button", { name: "Empezar un carrito nuevo" }).click();
    await expect(page.locator("#drawer-items")).toContainText("Tu carrito está vacío");
    await page.reload();
    await tiendaLista(page);
    expect(await carrito(page)).toEqual([]);
    expect(await page.evaluate(() => localStorage.getItem("vq_checkout_v1"))).toBe(original);
    expect(world.pagos).toHaveLength(1);
  } finally { await b.close(); }
});

test("F4 · Web Locks espera la revisión confirmada si localStorage aún entrega la copia anterior", async ({ world, harness, context }) => {
  const a = world.page, b = await context.newPage();
  const destino = `${harness.siteUrl}/catalogo/`;
  try {
    await Promise.all([a.goto(destino), b.goto(destino)]);
    await Promise.all([tiendaLista(a), tiendaLista(b)]);
    await a.locator('.card[data-sku="ValEnd"] .add').click();
    await expect(b.locator("#cart-n")).toHaveText("1");
    const vieja = await b.evaluate(() => localStorage.getItem("vq_carrito_v2"));
    await a.locator('.card[data-sku="ValPulpo"] .add').click();
    await expect(a.locator("#cart-n")).toHaveText("2");
    const simulacion = await b.evaluate(async anterior => {
      const leer = Storage.prototype.getItem;
      let atrasadas = 0;
      Storage.prototype.getItem = function (clave) {
        if (clave === "vq_carrito_v2" && atrasadas < 2) { atrasadas++; return anterior; }
        return leer.call(this, clave);
      };
      try {
        const resultado = await VQ.acciones.ejecutar([{ tipo: "carrito_add", sku: "ValEnd", cantidad: 1 }]);
        return { atrasadas, items: resultado.despues.items };
      } finally { Storage.prototype.getItem = leer; }
    }, vieja);
    const esperado = [{ sku: "ValEnd", cantidad: 2 }, { sku: "ValPulpo", cantidad: 1 }];
    expect(simulacion).toEqual({ atrasadas: 2, items: esperado });
    for (const p of [a, b]) await expect(p.locator("#cart-n")).toHaveText("3");
    expect(await carrito(b)).toEqual(esperado);
  } finally { await b.close(); }
});

test("F5 · registro corrupto conserva carrito, bloquea el POST y ofrece revisión por WhatsApp", async ({ world, harness }) => {
  const { page } = world;
  await page.addInitScript(comprador => {
    if (location.hostname === "127.0.0.1") sessionStorage.setItem("vq_comprador_v1", JSON.stringify(comprador));
  }, compradorFixture);
  await page.goto(`${harness.siteUrl}/catalogo/`);
  await tiendaLista(page);
  await page.locator('.card[data-sku="ValEnd"] .add').click();
  await expect(page.locator("#cart-n")).toHaveText("1");
  await page.evaluate(() => localStorage.setItem("vq_checkout_v1", "{roto"));
  await page.locator("#cart-btn").click();
  await page.locator("#ir-pagar").click();
  await expect(page.locator("#asesor-log .msj.bot").last()).toContainText("No pudimos comprobar si ya se inició un pago");
  await expect(page.getByRole("button", { name: "Revisar por WhatsApp" })).toBeVisible();
  expect(await carrito(page)).toEqual([{ sku: "ValEnd", cantidad: 1 }]);
  expect(await page.evaluate(() => localStorage.getItem("vq_checkout_v1"))).toBe("{roto");
  expect(world.pagos).toEqual([]);
});

/* Gate E mide un clic real antes de liberar el recurso 3D. */
for (const nombre of ["three.js lento", "three.js pendiente"]) {
  test(`Gate E · ${nombre} no intercepta el carrito ni el acceso comercial`, async ({ world, harness, context }, info) => {
    const { page } = world;
    let pedido, liberar;
    const solicitado = new Promise(resolve => { pedido = resolve; });
    const espera = new Promise(resolve => { liberar = resolve; });
    await context.route("**/three.module.js", async route => {
      pedido();
      await espera;
      if (nombre.endsWith("lento")) await route.continue().catch(() => {});
      else await route.abort("failed").catch(() => {});
    });
    try {
      const t0 = Date.now();
      await page.goto(`${harness.siteUrl}/`, { waitUntil: "domcontentloaded" });
      await solicitado;
      await expect(page.locator("#v-hub .acts")).toHaveClass(/built/);
      await page.locator("#cart-btn").click({ timeout: 3000 });
      await expect(page.locator("#drawer")).toHaveAttribute("aria-hidden", "false");
      const ms = Date.now() - t0;
      expect(ms).toBeLessThan(3000);
      await info.attach("interaccion-comercial.json", { body: JSON.stringify({ ms }), contentType: "application/json" });
      console.log(`  Comercio ${info.project.name}, ${nombre}: ${ms} ms`);
      await page.locator("#drawer-x").click();
      await page.locator('#nav a[href="/catalogo/"]').click();
      await tiendaLista(page);
      expect(world.errores).toEqual([]);
    } finally { liberar(); }
  });
}

test("Gate E · cambio de ruta mientras se solicita un GLB", async ({ world, harness, context }) => {
  const { page } = world;
  let liberar, solicitado;
  const pedido = new Promise(resolve => { solicitado = resolve; });
  const espera = new Promise(resolve => { liberar = resolve; });
  await context.route("**/*.glb", async route => {
    solicitado();
    await espera;
    await route.continue().catch(() => {});
  });
  try {
    await page.goto(`${harness.siteUrl}/?ir=pack#/pack`, { waitUntil: "domcontentloaded" });
    await pedido;
    await expect(page.locator("#v-pack")).toHaveClass(/on/);
    await page.evaluate(() => { location.hash = "#/contacto"; });
    await expect(page.locator("#v-contacto")).toHaveClass(/on/);
    const retorno = page.waitForResponse("**/*.glb").catch(() => null);
    liberar();
    await Promise.race([retorno, page.waitForTimeout(1500)]);
    await expect(page.locator("#v-contacto")).toHaveClass(/on/);
    expect(world.errores).toEqual([]);
  } finally { liberar(); }
});

test("Gate E · Draco fallido y movimiento reducido mantienen el comercio", async ({ world, harness, context }) => {
  const { page } = world;
  await page.setViewportSize({ width: 820, height: 720 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  const respuesta = page.waitForResponse(r => r.url().includes("/draco/") && r.status() === 503);
  await context.route("**/draco/**", route => route.fulfill({ status: 503, body: "" }));
  await page.goto(`${harness.siteUrl}/`, { waitUntil: "domcontentloaded" });
  await page.locator("#cart-btn").click();
  await expect(page.locator("#drawer")).toHaveAttribute("aria-hidden", "false");
  await respuesta;
  await expect.poll(() => page.evaluate(() => !VQ.escena.inerte && VQ.escena.reducido)).toBe(true);
  await page.goto(`${harness.siteUrl}/catalogo/`, { waitUntil: "domcontentloaded" });
  await tiendaLista(page);
  await page.locator('.card[data-sku="ValEnd"] .add').click();
  await expect(page.locator("#cart-n")).toHaveText("1");
  expect(world.errores).toEqual([]);
});

test("Gate E · excepción al iniciar WebGL mantiene activo el carrito", async ({ world, harness }) => {
  const { page } = world;
  await page.addInitScript(() => {
    const get = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (tipo, ...args) {
      if (/webgl/i.test(tipo)) throw new Error("Fallo sintético de WebGL");
      return get.call(this, tipo, ...args);
    };
  });
  await page.goto(`${harness.siteUrl}/`, { waitUntil: "domcontentloaded" });
  await page.locator("#cart-btn").click();
  await expect(page.locator("#drawer")).toHaveAttribute("aria-hidden", "false");
  expect(world.errores).toEqual([]);
});

test("Gate E · drawer móvil retiene y restaura foco y precios secundarios alcanzan contraste AA", async ({ world, harness }) => {
  const { page } = world;
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto(`${harness.siteUrl}/catalogo/`);
  await tiendaLista(page);
  await page.locator('.card[data-sku="ValEnd"] .add').click();
  await expect(page.locator("#cart-n")).toHaveText("1");
  await page.locator("#cart-btn").focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("dialog", { name: "Tu carrito" })).toBeVisible();
  await expect(page.locator("#drawer-x")).toBeFocused();
  await page.keyboard.press("Shift+Tab");
  for (let i = 0; i < 12; i++) {
    expect(await page.evaluate(() => !!document.activeElement.closest("#drawer"))).toBe(true);
    await page.keyboard.press("Tab");
  }
  await page.keyboard.press("Escape");
  await expect(page.locator("#cart-btn")).toBeFocused();
  const ratios = await page.locator(".price .was, .price .now small").evaluateAll(nodes => {
    const luminancia = color => {
      const rgb = color.match(/\d+(?:\.\d+)?/g).slice(0, 3).map(Number).map(x => x / 255);
      const pesos = [0.2126, 0.7152, 0.0722];
      return rgb.reduce((sum, x, i) => sum + pesos[i] * (x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4), 0);
    };
    return nodes.map(n => {
      let fondo = n.parentElement;
      while (getComputedStyle(fondo).backgroundColor === "rgba(0, 0, 0, 0)") fondo = fondo.parentElement;
      const puntos = [luminancia(getComputedStyle(n).color), luminancia(getComputedStyle(fondo).backgroundColor)];
      return (Math.max(...puntos) + .05) / (Math.min(...puntos) + .05);
    });
  });
  expect(ratios.length).toBeGreaterThan(0);
  for (const r of ratios) expect(r).toBeGreaterThanOrEqual(4.5);
  expect(world.errores).toEqual([]);
});

/* ═══════════════ Valquiria Llum (antes Lux) — cambio oficial de marca ═══════════════ */

test("Llum · /llum/ directa: canónica, indexable, CSP sin violaciones", async ({ world, harness }) => {
  const { page } = world; const csp = [];
  page.on("console", m => { if (/Content Security Policy/i.test(m.text())) csp.push(m.text()); });
  const r = await page.goto(`${harness.siteUrl}/llum/`);
  expect(r.status()).toBe(200);
  await expect(page).toHaveURL(`${harness.siteUrl}/llum/`);
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", "https://valquiriainc.com/llum/");
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /^index,follow/);
  await expect(page.locator("body")).toHaveAttribute("data-division", "lux");   // clave técnica conservada
  await expect(page.locator("text=Valquiria Lux")).toHaveCount(0);
  expect(csp, "sin violaciones de CSP").toEqual([]);
  expect(world.errores).toEqual([]);
});

for (const [entrada, destino] of [
  ["/lux/", "/llum/"],
  ["/lux/?utm_source=ig&asesor=1&email=a@b.c", "/llum/?asesor=1&utm_source=ig"],
  ["/lux/?next=https://evil.example", "/llum/"],
  ["/#/lux", "/llum/"],
  ["/#/llum", "/llum/"],
  ["/#/lux?utm_campaign=x", "/llum/?utm_campaign=x"]
]) {
  test(`Llum · histórico ${entrada} → ${destino} sin bucles`, async ({ world, harness }) => {
    const { page } = world;
    await page.goto(`${harness.siteUrl}/dental/`);
    await page.goto(`${harness.siteUrl}${entrada}`);
    await expect(page).toHaveURL(`${harness.siteUrl}${destino}`);
    await page.waitForTimeout(1_200);
    await expect(page).toHaveURL(`${harness.siteUrl}${destino}`);
    expect(world.navegaciones).toBeLessThanOrEqual(4);
    await page.goBack();
    await expect(page).toHaveURL(`${harness.siteUrl}/dental/`);
  });
}

test("Llum · /lux/ sin JavaScript llega a /llum/ y no es indexable", async ({ browser, harness }) => {
  const ctx = await browser.newContext({ javaScriptEnabled: false });
  const page = await ctx.newPage();
  await ctx.route("**/*", r => new URL(r.request().url()).origin === harness.siteUrl ? r.continue() : r.abort());
  await page.goto(`${harness.siteUrl}/lux/`);
  await expect(page).toHaveURL(`${harness.siteUrl}/llum/`, { timeout: 10_000 });
  const html = await (await page.request.get(`${harness.siteUrl}/lux/`)).text();
  expect(html).toContain('content="noindex,follow"');
  expect(html).toContain('<link rel="canonical" href="https://valquiriainc.com/llum/">');
  await ctx.close();
});

for (const [nombre, query, esperado] of [
  ["Unicode compuesto", { utm_source: "México Centro", utm_medium: "Cataluña", utm_campaign: "Barcelona", asesor: "1" },
    { asesor: "1", utm_source: "México Centro", utm_medium: "Cataluña", utm_campaign: "Barcelona" }],
  ["Unicode descompuesto", { utm_source: "Me\u0301xico Centro", utm_medium: "Catalun\u0303a", utm_content: "Il·luminacio\u0301" },
    { utm_source: "México Centro", utm_medium: "Cataluña", utm_content: "Illuminació" }],
  ["marcas, números y límite de puntos de código", { utm_term: "q\u0301٢" + "𐐀".repeat(105) },
    { utm_term: "q\u0301٢" + "𐐀".repeat(97) }],
  ["duplicados y parámetros ajenos", [["utm_source", "México Centro"], ["utm_source", "externo"], ["asesor", "0"],
    ["asesor", "1"], ["email", "fixture@example.test"], ["payment_id", "42"], ["next", "https://externo.example"]],
    { utm_source: "México Centro" }]
]) {
  test(`LLUM-01 · ${nombre} coincide con el redirector de portada`, async ({ world, harness }) => {
    const { page } = world;
    await page.addInitScript(() => {
      window.violacionesCsp = [];
      addEventListener("securitypolicyviolation", e => { window.violacionesCsp.push(e.effectiveDirective); });
    });
    const qs = new URLSearchParams(query);
    for (const entrada of [`/lux/?${qs}`, `/#/lux?${qs}`]) {
      const destino = new URL("/llum/", harness.siteUrl);
      destino.search = Object.entries(esperado).map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join("&");
      await page.goto(`${harness.siteUrl}${entrada}`);
      await expect(page).toHaveURL(destino.href);
      expect(Object.fromEntries(new URL(page.url()).searchParams)).toEqual(esperado);
      expect(await page.evaluate(() => window.violacionesCsp)).toEqual([]);
    }
  });
}

test("LLUM-01 · sin JavaScript el destino fijo funciona sin reenviar la query", async ({ browser, harness }) => {
  const ctx = await browser.newContext({ javaScriptEnabled: false, ignoreHTTPSErrors: true });
  try {
    await ctx.route("**/*", r => new URL(r.request().url()).origin === harness.siteUrl ? r.continue() : r.abort());
    const page = await ctx.newPage();
    await page.goto(`${harness.siteUrl}/lux/?utm_source=Catalu%C3%B1a&asesor=1&next=https://externo.example`);
    await expect(page).toHaveURL(`${harness.siteUrl}/llum/`);
    await expect(page.getByRole("heading", { level: 1 })).toContainText("Iluminación y Lámparas");
  } finally {
    await ctx.close();
  }
});

for (const [prompt, clave, ruta, titulo, consulta] of [
  ["Llévame a la página de Valquiria Llum, antes Valquiria Lux.", "lux", "/llum", "Llum", "lux"],
  ["Llévame a Valquiria Llum", "lux", "/llum", "Llum", "lux"],
  ["Quiero visitar Valquiria Lux", "lux", "/llum", "Llum", "lux"],
  ["Abre la página de Llum", "lux", "/llum", "Llum", "lux"],
  ["Abre lux", "lux", "/llum", "Llum", "lux"],
  ["Abre /lux", "lux", "/llum", "Llum", "lux"],
  ["¿Puedes abrir la página de Llum?", "lux", "/llum", "Llum", null],
  ["Cuéntame sobre Llum", null, null, null, "lux"],
  ["Abre Valquiria Marte", null, null, null, null],
  ["Abre https://externo.example/lux", null, null, null, "lux"],
  ["Abre /lux/?next=https://externo.example", null, null, null, "lux"],
  ["Abre Valquiria Dental", "dental", "/dental", "Dental", "dental"],
  ["Abre Valquiria 3D", "3d", "/3d", "3D", "3d"],
  ["Abre Valquiria Pack", "pack", "/pack", "Pack", "pack"],
  ["Abre Valquiria IA", "ia", "/ia", "IA", "ia"]
]) {
  test(`LLUM-02 · Asesor y backend reales: ${prompt}`, async ({ world, harness }) => {
    const { page } = world;
    await page.goto(`${harness.siteUrl}/catalogo/`);
    await tiendaLista(page);
    await page.locator("#asesor-btn").click();
    await page.locator("#asesor-in").fill(prompt);
    const chat = page.waitForResponse(r => new URL(r.url()).pathname === "/api/chat");
    await page.locator("#asesor-send").click();
    const respuesta = await chat;
    expect(respuesta.status()).toBe(200);
    const json = await respuesta.json();
    const acciones = ruta ? [{ tipo: "ir", ruta, texto: `Abrir Valquiria ${titulo}` }] : [];
    expect(json.acciones).toEqual(acciones);
    expect(json.meta.herramientas).toEqual(["consultar_division"]);
    const consultas = harness.providerCalls.filter(c => c.prompt === prompt).flatMap(c => c.functionResponses);
    if (consulta) {
      expect(consultas).toHaveLength(1);
      expect(consultas[0]).toMatchObject({ name: "consultar_division", response: { tipo: "division", contenido: { clave: consulta } } });
    } else if (prompt === "Abre Valquiria Marte") {
      expect(consultas).toHaveLength(1);
      expect(consultas[0].response.tipo).not.toBe("division");
    } else {
      expect(consultas).toEqual([]);
    }
    await expect(page.locator("#asesor-log .msj.bot").last()).toContainText("Respondí a tu consulta.");
    const enlaces = page.locator("#asesor-log a");
    await expect(enlaces).toHaveCount(acciones.length);
    await expect(page).toHaveURL(`${harness.siteUrl}/catalogo/`);
    if (ruta) {
      await expect(enlaces).toHaveAttribute("href", `${ruta}/`);
      await enlaces.click();
      await expect(page).toHaveURL(`${harness.siteUrl}${ruta}/`);
      await expect(page.locator("body")).toHaveAttribute("data-division", clave);
      if (prompt === "Llévame a Valquiria Llum") {
        await page.goto(`${harness.siteUrl}/catalogo/?asesor=1`);
        await expect(page.locator("#asesor-log .msj.yo").last()).toHaveText(prompt);
      }
    }
  });
}

for (const [nombre, ancho] of [["desktop", 1280], ["móvil", 375]]) {
  test(`Llum · navegación ${nombre} muestra Llum y lleva a /llum/`, async ({ world, harness }) => {
    const { page } = world;
    await page.setViewportSize({ width: ancho, height: 800 });
    await page.goto(`${harness.siteUrl}/catalogo/`);
    await tiendaLista(page);
    if (ancho < 900) {
      await page.locator("#burger").click();
      await page.locator("#menu").getByRole("link", { name: "Valquiria Llum" }).click();
    } else {
      await page.locator("#nav").getByRole("link", { name: "Llum", exact: true }).click();
    }
    await expect(page).toHaveURL(`${harness.siteUrl}/llum/`);
    await page.screenshot({ path: test.info().outputPath(`llum-${nombre}.png`), fullPage: false });
  });
}

test("Llum · sitemap y enlaces internos apuntan a /llum/, nunca a /lux/", async ({ world, harness }) => {
  const { page } = world;
  const xml = await (await page.request.get(`${harness.siteUrl}/sitemap.xml`)).text();
  expect(xml).toContain("<loc>https://valquiriainc.com/llum/</loc>");
  expect(xml).not.toContain("/lux/");
  for (const ruta of ["/", "/catalogo/", "/dental/", "/llum/"]) {
    await page.goto(`${harness.siteUrl}${ruta}`);
    expect(await page.locator('a[href="/lux/"]').count(), `${ruta} enlaza /lux/`).toBe(0);
  }
});
