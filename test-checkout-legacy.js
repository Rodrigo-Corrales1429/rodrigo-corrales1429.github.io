"use strict";

const assert = require("node:assert/strict");
const http = require("node:http");
const fs = require("node:fs/promises");
const path = require("node:path");
const os = require("node:os");
const { once } = require("node:events");
const { fork } = require("node:child_process");
const { randomUUID } = require("node:crypto");

function listen(server) {
  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => resolve(`http://127.0.0.1:${server.address().port}`));
  });
}
async function close(server) {
  if (!server.listening) return;
  const done = new Promise(resolve => server.close(resolve));
  server.closeAllConnections();
  await done;
}
async function json(req) {
  const b = [];
  for await (const chunk of req) b.push(chunk);
  return JSON.parse(Buffer.concat(b).toString());
}
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));

async function main() {
  const preferences = [];
  let responseMode;
  let allowProvider;
  const provider = http.createServer(async (req, res) => {
    if (req.method !== "POST" || req.url !== "/checkout/preferences") {
      res.writeHead(404).end();
      return;
    }
    const payload = await json(req);
    preferences.push({ folio: payload.external_reference, key: req.headers["x-idempotency-key"] });
    const mode = responseMode;
    if (mode === "drop") { req.socket.destroy(); return; }
    if (mode === "hold") await new Promise(resolve => { allowProvider = resolve; });
    if (mode === "reject") {
      res.writeHead(400, { "Content-Type": "application/json" }).end("{}");
      return;
    }
    res.writeHead(201, { "Content-Type": "application/json" }).end(JSON.stringify({
      id: "synthetic-" + preferences.length,
      init_point: "https://www.mercadopago.com.mx/checkout/fixture-" + preferences.length
    }));
  });
  const stub = await listen(provider);
  const temp = await fs.mkdtemp(path.join(os.tmpdir(), "vq-legacy-checkout-"));
  const almacen = path.join(temp, "pedidos-sinteticos.json");
  const env = {
    NODE_ENV: "test", PERSISTENCIA: "legacy", PORT: "0",
    MP_ACCESS_TOKEN: "fixture-only", MP_API_URL: stub, BACKEND_URL: stub, AVISOS_SILENCIO: "1",
    ENVIOS_PROVEEDOR: "tabla", RATE_LIMIT_PAGO_POR_MINUTO: "100", RATE_LIMIT_PULSO_POR_MINUTO: "100",
    ALMACEN_RUTA: almacen
  };
  const backend = fork(path.join(__dirname, "e2e/fixtures/backend-configurable.cjs"), {
    env, cwd: temp, stdio: ["ignore", "pipe", "ignore", "ipc"]
  });
  let inicio = "", base;
  backend.stdout.on("data", b => { inicio += b; });
  async function configurar(habilitado) {
    const ack = once(backend, "message");
    backend.send(habilitado);
    assert.deepEqual((await ack)[0], { habilitado });
  }
  const buyer = { nombre: "Cliente Test", whatsapp: "7710000000", email: "fixture@example.test",
    cp: "42000", direccion: "Calle Prueba 1, Centro, Pachuca" };
  const body = { items: [{ sku: "ValEnd", cantidad: 1 }], comprador: buyer, visitante: randomUUID() };
  const cliente = (destino, key, datos = body) => fetch(destino + "/api/pago", {
    method: "POST", headers: { "Content-Type": "application/json", "Idempotency-Key": key },
    body: JSON.stringify(datos), signal: AbortSignal.timeout(10_000)
  });
  const post = async (key, datos) => {
    const r = await cliente(base, key, datos);
    return { status: r.status, body: await r.json() };
  };
  let registrada;
  const proxy = http.createServer(async (req, res) => {
    registrada = await post(req.headers["idempotency-key"], await json(req));
    res.destroy();
  });

  try {
    let ready = false;
    for (let i = 0; i < 100 && !ready; i++) {
      const puerto = inicio.match(/Activo en puerto (\d+)/)?.[1];
      if (puerto) base = "http://127.0.0.1:" + puerto;
      try { ready = !!base && (await fetch(base + "/health")).ok; } catch { /* Arranque local. */ }
      if (!ready) await delay(20);
    }
    assert(ready, "el servidor sintético debe responder");

    const firstKey = randomUUID();
    const reversedInput = await listen(proxy);
    await assert.rejects(() => cliente(reversedInput, firstKey));
    assert.equal(registrada.status, 200);
    await configurar(false);
    assert.deepEqual(await post(firstKey), registrada);
    const sinRegistro = await post(randomUUID(), { ...body, recuperar_intento: true });
    assert.equal(sinRegistro.status, 503);
    assert.equal(sinRegistro.body.estado_intento, "incierto");
    const invalidos = await post(firstKey, { ...body, comprador: {} });
    assert.equal(invalidos.status, 400);
    assert.equal(invalidos.body.intento_confirmado, undefined);
    assert.equal((await post(firstKey, { ...body, items: [{ sku: "ValEnd", cantidad: 2 }] })).status, 409);
    await configurar(true);
    const repetida = await post(firstKey);
    assert.deepEqual(repetida, registrada);
    const pedido = await (await fetch(base + "/api/pedido/" + repetida.body.folio)).json();
    assert.equal(pedido.estado, "pendiente");
    assert.equal(preferences.length, 1);
    assert.equal(preferences[0].folio, repetida.body.folio);
    const guardados = JSON.parse(await fs.readFile(almacen, "utf8")).pedidos;
    assert.deepEqual(guardados.map(p => p.folio), [repetida.body.folio]);
    assert.equal(guardados.filter(p => p.pago_aprobado_id).length, 0);
    console.log("  ✓ Gate C legacy: respuesta perdida tras registro y preferencia, mismo pedido y una preferencia");
    console.log("  ✓ F2 legacy sin reinicio: ausencia de token, 400 y ausencia de clave recuperable nunca cierran el intento (1 orden, 1 preferencia, 0 pagos)");

    const changed = await post(firstKey, { ...body, items: [{ sku: "ValEnd", cantidad: 2 }] });
    assert.equal(changed.status, 409);
    assert.equal(changed.body.estado_intento, "conflicto");
    assert.equal(preferences.length, 1);
    console.log("  ✓ Gate C legacy: misma clave con payload incompatible se rechaza");

    const concurrentKey = randomUUID();
    responseMode = "hold";
    const enCurso = post(concurrentKey);
    for (let i = 0; !allowProvider && i < 200; i++) await delay(10);
    assert.equal(typeof allowProvider, "function");
    const concurrente = await post(concurrentKey);
    assert.equal(concurrente.status, 503);
    assert.equal(concurrente.body.estado_intento, "en_curso");
    allowProvider();
    const completado = await enCurso;
    assert.equal(completado.status, 200);
    assert.deepEqual(await post(concurrentKey), completado);
    assert.equal(preferences.length, 2);
    console.log("  ✓ Gate C legacy: solicitudes concurrentes comparten una sola creación");

    responseMode = "drop";
    const uncertainKey = randomUUID();
    const incierto = await post(uncertainKey);
    assert.equal(incierto.status, 503);
    assert.equal(incierto.body.estado_intento, "incierto");
    responseMode = undefined;
    assert.deepEqual(await post(uncertainKey), incierto);
    assert.equal(preferences.length, 3);
    console.log("  ✓ Gate C legacy: proveedor ambiguo no dispara otro POST");

    responseMode = "reject";
    const nuevaCompra = { ...body, visitante: randomUUID() };
    const claveCerrada = randomUUID();
    const cerrado = await post(claveCerrada, nuevaCompra);
    assert.equal(cerrado.status, 502);
    assert.equal(cerrado.body.estado_intento, "terminal");
    assert.equal(cerrado.body.intento_confirmado, claveCerrada);
    responseMode = undefined;
    const repeticionCerrada = await post(claveCerrada, nuevaCompra);
    assert.equal(repeticionCerrada.status, 409);
    assert.equal(repeticionCerrada.body.estado_intento, "terminal");
    assert.equal(repeticionCerrada.body.intento_confirmado, claveCerrada);
    assert.equal(preferences.length, 4);
    const nueva = await post(randomUUID(), nuevaCompra);
    assert.equal(nueva.status, 200);
    assert.equal(preferences.length, 5);
    assert.equal(new Set(preferences.map(p => p.key)).size, 5);
    console.log("  ✓ Gate C legacy: una compra explícita posterior a un rechazo definitivo usa otra identidad");
  } finally {
    allowProvider?.();
    if (backend.exitCode === null && backend.signalCode === null) {
      const exited = once(backend, "exit");
      backend.kill("SIGTERM");
      await exited;
    }
    await Promise.all([close(proxy), close(provider)]);
    await fs.rm(temp, { recursive: true, force: true });
  }
}
main().catch(error => { console.error(error.message); process.exitCode = 1; });
