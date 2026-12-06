"use strict";

const assert = require("node:assert/strict");
const { test } = require("node:test");
const net = require("node:net");
const { randomUUID } = require("node:crypto");
const { once } = require("node:events");
const { startHarness } = require("./e2e/harness");
const { createPool } = require("./db/pool");
const { testDatabaseUrl, assertDisposableTestDatabase } = require("./db/test-target");

const admin = { "X-Leads-Token": "e2e-admin-sintetico-para-pruebas" };
const origen = "https://valquiriainc.com";

async function petición(h, path, datos, headers = {}) {
  const r = await fetch(h.backendUrl + path, { method: datos ? "POST" : "GET",
    headers: { "Content-Type": "application/json", ...headers },
    body: datos ? JSON.stringify(datos) : undefined, signal: AbortSignal.timeout(10_000) });
  return { status: r.status, json: await r.json() };
}

async function proxyDesechable(url) {
  const destino = new URL(url);
  const puertoDestino = Number(destino.port) || 5432;
  const hostDestino = destino.hostname.replace(/^\[|\]$/g, "");
  let disponible = true;
  const sockets = new Set();
  const servidor = net.createServer(entrada => {
    if (!disponible) return entrada.destroy();
    const salida = net.connect(puertoDestino, hostDestino);
    sockets.add(entrada);
    sockets.add(salida);
    for (const [a, b] of [[entrada, salida], [salida, entrada]]) {
      a.on("error", () => b.destroy());
      a.on("close", () => { sockets.delete(a); b.destroy(); });
    }
    entrada.pipe(salida).pipe(entrada);
  });
  servidor.listen(0, "127.0.0.1");
  await once(servidor, "listening");
  destino.hostname = "127.0.0.1";
  destino.port = servidor.address().port;
  return {
    url: destino.href,
    cortar() { disponible = false; for (const socket of sockets) socket.destroy(); },
    restaurar() { disponible = true; },
    async cerrar() { this.cortar(); servidor.close(); await once(servidor, "close"); }
  };
}

test("Campaña y Asesor sobreviven reinicio; caída SQL bloquea escrituras y oculta formulario", async () => {
  const url = testDatabaseUrl();
  const pool = createPool({ url, tls: "disable" });
  let proxy, h;
  const registro = { clave: randomUUID(), nombre: "Prospecto Sintético", negocio: "Negocio de prueba", giro: "Diseño",
    contacto: "prueba@example.invalid", paquete: "express", descripcion: "Prueba de reinicio y confirmación persistente.",
    consentimiento: true, sitio: "" };
  const datosIA = { visitante: randomUUID(), messages: [
    { role: "user", parts: [{ text: `Proyecto sintético de Valquiria 3D ${registro.clave}. Pueden contactarme al proyecto@example.invalid` }] }
  ] };
  try {
    await assertDisposableTestDatabase(pool);
    proxy = await proxyDesechable(url);
    const iniciar = () => startHarness({ postgres: proxy.url, comercio: true, probarIntereses: true });
    h = await iniciar();
    assert.deepEqual(await petición(h, "/ready"), { status: 200, json: { ok: true } });
    assert.equal((await petición(h, "/api/valquiria-web/oferta")).json.formulario, true);
    const alta = await petición(h, "/api/valquiria-web/prospectos", registro, { Origin: origen });
    assert.equal(alta.status, 201);
    const resultados = await Promise.all([1, 2].map(() => petición(h, "/api/chat", datosIA)));
    assert.equal(resultados[0].status, 200);
    const folio = resultados[0].json.lead?.folio;
    assert.match(folio, /^VQ-/);
    assert.equal(resultados[1].json.lead?.folio, folio);
    assert.doesNotMatch(JSON.stringify(resultados), /proyecto@example/);

    await h.stop();
    h = await iniciar();
    const prospectos = (await petición(h, "/api/admin/prospectos-web", null, admin)).json.prospectos;
    assert.equal(prospectos.filter(p => p.id === registro.clave).length, 1);
    const intereses = (await petición(h, "/api/leads", null, admin)).json.leads;
    assert.equal(intereses.filter(p => p.id === folio && p.contacto === "proyecto@example.invalid").length, 1);
    assert.equal((await petición(h, "/api/chat", datosIA)).json.lead?.folio, folio);
    const datosSinCorreo = { visitante: randomUUID(), messages: [
      { role: "user", parts: [{ text: "Correo para otra consulta previo@example.invalid" }] },
      { role: "user", parts: [{ text: "Proyecto sintético de Valquiria 3D. Pueden llamarme sólo por teléfono al 5550000123" }] }
    ] };
    const folioSinCorreo = (await petición(h, "/api/chat", datosSinCorreo)).json.lead?.folio;
    assert.match(folioSinCorreo, /^VQ-/);
    const canal = (await petición(h, "/api/leads", null, admin)).json.leads.find(p => p.id === folioSinCorreo);
    assert.equal(canal.contacto, "5550000123");
    const auditados = await pool.query(`SELECT count(*)::int AS total FROM audit_events a JOIN leads l
      ON a.entity_id=l.id::text WHERE l.id=$1 OR l.public_folio=$2`, [registro.clave, folio]);
    assert.equal(auditados.rows[0].total, 2);

    proxy.cortar();
    assert.equal((await petición(h, "/health")).status, 200);
    assert.equal((await petición(h, "/ready")).status, 503);
    assert.equal((await petición(h, "/api/valquiria-web/oferta")).json.formulario, false);
    assert.equal((await petición(h, "/api/valquiria-web/prospectos", registro, { Origin: origen })).status, 503);
    const sinRegistro = (await petición(h, "/api/chat", datosIA)).json;
    assert.equal(sinRegistro.lead, null);
    assert.match(sinRegistro.reply, /No pude confirmar el registro/);

    proxy.restaurar();
    assert.equal((await petición(h, "/ready")).status, 200);
    assert.equal((await petición(h, "/api/valquiria-web/oferta")).json.formulario, true);
    assert.equal((await petición(h, "/api/valquiria-web/prospectos", registro, { Origin: origen })).status, 200);
  } finally {
    await h?.stop();
    await proxy?.cerrar();
    await pool.end();
  }
});

test("El tope de Gemini se aplica entre rondas y conserva el carrito ya verificado", async () => {
  const h = await startHarness({ topeGemini: 1 });
  const datos = { messages: [{ role: "user", parts: [{ text: "agrégame 2 Endo" }] }] };
  try {
    const primero = await petición(h, "/api/chat", datos);
    assert.equal(primero.status, 200);
    const mutación = primero.json.acciones.find(a => a.tipo === "carrito_set");
    assert.deepEqual(mutación.items, [{ sku: "ValEnd", cantidad: 2 }]);
    assert.equal(h.providerCalls.length, 1);
    assert.equal((await petición(h, "/api/chat", datos)).status, 429);
    assert.equal(h.providerCalls.length, 1);
  } finally { await h.stop(); }
});
