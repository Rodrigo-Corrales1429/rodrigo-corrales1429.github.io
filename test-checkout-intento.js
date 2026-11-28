"use strict";

const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");

async function main() {
  const { crearIntentosCheckout, LLAVE_INTENTOS } = await import("./assets/js/checkout-intento.js");
  const comprador = { nombre: "Cliente Test", cp: "42000" };
  const visita = randomUUID();
  const hora = 3600000;
  const snapshot = n => ({ revision: "r" + n, items: [{ sku: "ValEnd", cantidad: n }] });
  function fixture() {
    const d = new Map();
    let cola = Promise.resolve(), t = 10 * hora;
    const almacen = { getItem: k => d.get(k) ?? null, setItem: (k, v) => d.set(k, v) };
    const bloquear = fn => {
      const r = cola.then(fn);
      cola = r.catch(() => {});
      return r;
    };
    const doc = () => crearIntentosCheckout({ almacen, bloquear, ahora: () => t });
    const registro = () => JSON.parse(d.get(LLAVE_INTENTOS));
    return { doc, registro, bloquear, avanzar: h => { t += h * hora; },
      crudo: () => d.get(LLAVE_INTENTOS), escribir: crudo => d.set(LLAVE_INTENTOS, crudo) };
  }
  async function prueba(nombre, fn) {
    await fn();
    console.log("  ✓ " + nombre);
  }

  await prueba("F1: preparación cancelada antes de la red libera el carrito nuevo, incluso después de 26 h", async () => {
    const f = fixture(), A = f.doc();
    const a = await A.preparar(snapshot(1), comprador, visita);
    assert.equal(f.registro().intentos[0].estado, "preparado");
    assert.equal(await A.iniciar(a.id, () => false), null);
    const b = await A.preparar(snapshot(2), comprador, visita);
    f.avanzar(26);
    const c = await A.preparar(snapshot(3), comprador, visita);
    assert.notEqual(a.id, b.id);
    assert.notEqual(b.id, c.id);
    assert.deepEqual(f.registro().intentos.map(i => i.id), [c.id]);
  });

  await prueba("F1: una pestaña no cancela la identidad que otra ya marcó como posiblemente enviada", async () => {
    const f = fixture(), A = f.doc(), B = f.doc();
    const a = await A.preparar(snapshot(1), comprador, visita);
    assert.equal((await B.preparar(snapshot(1), comprador, randomUUID())).id, a.id);
    let liberar;
    const barrera = f.bloquear(() => new Promise(r => { liberar = r; }));
    await Promise.resolve();
    const inicia = B.iniciar(a.id, () => true);
    const cancela = A.iniciar(a.id, () => false);
    liberar();
    await barrera;
    assert.equal((await inicia).soloConsulta, false);
    assert.equal(await cancela, null);
    assert.equal(f.registro().intentos[0].estado, "posible");
    const recupera = await A.preparar(snapshot(2), comprador, visita);
    assert.equal(recupera.id, a.id);
    assert.deepEqual(recupera.snapshot, snapshot(1));
    assert.equal((await A.iniciar(a.id, () => true, true)).soloConsulta, true);
  });

  await prueba("F1/F2: cierre en la ventana persistencia-red conserva la clave y la edad sólo impide crear", async () => {
    const f = fixture(), A = f.doc();
    const a = await A.preparar(snapshot(1), comprador, visita);
    await A.iniciar(a.id, () => true);
    const B = f.doc();
    let b = await B.preparar(snapshot(1), comprador, randomUUID());
    assert.equal(b.id, a.id);
    assert.equal((await B.iniciar(b.id, () => true)).soloConsulta, false);
    f.avanzar(23.999);
    assert.equal((await B.iniciar(b.id, () => true)).soloConsulta, false);
    f.avanzar(0.001);
    assert.equal((await B.iniciar(b.id, () => true)).soloConsulta, true);
    f.avanzar(26);
    b = await B.preparar(snapshot(1), comprador, visita);
    assert.equal(b.id, a.id);
    assert.equal((await B.iniciar(b.id, () => true)).soloConsulta, true);
  });

  await prueba("F2: 400, sin_operacion y terminal sin enlace a la clave preservan el intento", async () => {
    const f = fixture(), A = f.doc();
    const a = await A.preparar(snapshot(1), comprador, visita);
    await A.iniciar(a.id, () => true);
    for (const data of [null, { status: 400 }, { estado_intento: "sin_operacion" },
      { estado_intento: "terminal" }, { estado_intento: "terminal", intento_confirmado: randomUUID() }]) {
      await A.registrarRespuesta(a.id, data, false);
      assert.equal(f.registro().intentos[0].estado, "incierto");
      assert.equal((await A.preparar(snapshot(1), comprador, visita)).id, a.id);
    }
    await A.registrarRespuesta(a.id, { estado_intento: "terminal", intento_confirmado: a.id }, false);
    assert.equal(f.registro().intentos[0].estado, "terminal");
    const b = await A.preparar(snapshot(1), comprador, visita);
    assert.notEqual(b.id, a.id);
    assert.equal(await A.registrarRespuesta(a.id, { folio: "VQ-DELAYED-000001" }, true), false);
  });

  await prueba("F2: enlace pendiente envejecido se consulta, y un error tardío no pierde folio ni snapshot", async () => {
    const f = fixture(), A = f.doc();
    const a = await A.preparar(snapshot(1), comprador, visita);
    await A.iniciar(a.id, () => true);
    const folio = "VQ-EXAMPLE-000001";
    await A.registrarRespuesta(a.id, { folio }, true);
    f.avanzar(26);
    const b = await f.doc().preparar({ ...snapshot(1), revision: "equivalente" }, comprador, visita);
    assert.equal(b.id, a.id);
    assert.equal((await A.iniciar(b.id, () => true)).soloConsulta, true);
    await A.registrarRespuesta(b.id, { estado_intento: "incierto" }, false);
    assert.equal(A.porFolio(folio).estado, "listo");
    assert.deepEqual(A.porFolio(folio).snapshot, snapshot(1));
  });

  await prueba("F2: corregir datos tras una respuesta ambigua no permite generar otra clave", async () => {
    const f = fixture(), A = f.doc();
    const a = await A.preparar(snapshot(1), comprador, visita);
    await A.iniciar(a.id, () => true);
    await A.registrarRespuesta(a.id, { status: 400 }, false);
    const corregido = { ...comprador, cp: "42001" };
    assert.equal(await f.doc().preparar(snapshot(1), corregido, visita), null);
    assert.deepEqual(f.registro().intentos.map(i => i.id), [a.id]);
    await A.registrarRespuesta(a.id, { folio: "VQ-EXAMPLE-000002" }, true);
    assert.equal(await A.preparar(snapshot(1), corregido, visita), null);
    await A.cerrarPorFolio(a.id, "VQ-EXAMPLE-000002");
    assert.notEqual((await A.preparar(snapshot(1), corregido, visita)).id, a.id);
  });

  await prueba("F2: registros históricos enviado o terminal sin prueba se consultan con su clave anterior", async () => {
    const f = fixture(), A = f.doc();
    const a = await A.preparar(snapshot(1), comprador, visita);
    for (const estado of ["enviado", "terminal"]) {
      const d = f.registro();
      d.intentos[0].estado = estado;
      f.escribir(JSON.stringify(d));
      f.avanzar(26);
      const b = await A.preparar(snapshot(1), comprador, visita);
      assert.equal(b.id, a.id);
      assert.equal((await A.iniciar(b.id, () => true)).soloConsulta, true);
    }
  });

  await prueba("F5: JSON o forma inválidos conservan los bytes y devuelven un diagnóstico seguro", async () => {
    for (const malo of ["{roto", JSON.stringify({ sal: visita, intentos: [{ id: visita }] })]) {
      const f = fixture();
      f.escribir(malo);
      const A = f.doc();
      await assert.rejects(() => A.preparar(snapshot(1), comprador, visita), { message: "intentos_por_revisar" });
      assert.equal(A.porFolio("VQ-EXAMPLE-000001"), null);
      assert.equal(f.crudo(), malo);
    }
  });
}

main().catch(error => { console.error(error); process.exitCode = 1; });
