/**
 * ============================================================================
 *  PRUEBAS — CARRITO COMPARTIDO ENTRE DOCUMENTOS Y LÍMITES (Fase 1.1: H2, M2)
 * ============================================================================
 *  Ejecuta el núcleo REAL del carrito (assets/js/carrito-nucleo.js) en varios
 *  "documentos" que comparten un mismo almacenamiento, como dos pestañas o dos
 *  páginas del sitio. Reproduce el hallazgo H2 de la auditoría independiente:
 *  A agrega, B agrega, A (con memoria vieja) agrega → lo de B no puede perderse.
 * ============================================================================
 */
"use strict";

const assert = require("assert");
const path = require("path");
const { pathToFileURL } = require("url");

const SKUS = new Set(["ValEnd", "ValPulpo", "DientesRealistas", "Endotnissin"]);
const TOPE = 200;

function almacenCompartido() {
  const datos = new Map();
  return {
    getItem: k => (datos.has(k) ? datos.get(k) : null),
    setItem: (k, v) => { datos.set(k, String(v)); },
    removeItem: k => { datos.delete(k); },
    crudo: k => datos.get(k)
  };
}

async function cargar() {
  const emitir = process.emitWarning;
  process.emitWarning = (w, ...r) => String(w && w.message || w).includes("Module type of")
    ? undefined : emitir.call(process, w, ...r);
  try { return await import(pathToFileURL(path.join(__dirname, "assets/js/carrito-nucleo.js")).href); }
  finally { process.emitWarning = emitir; }
}

const pruebas = [];
const test = (n, fn) => pruebas.push({ n, fn });

(async () => {
  const { crearNucleoCarrito, cantidadValida, LLAVE_CARRITO, MARCA_CARRITO } = await cargar();
  let cola = Promise.resolve();
  const bloquear = fn => {
    const siguiente = cola.then(fn);
    cola = siguiente.catch(() => {});
    return siguiente;
  };
  const doc = (almacen, lock = bloquear) => {
    const c = crearNucleoCarrito({ almacen, bloquear: lock, esSku: s => SKUS.has(s), tope: TOPE });
    const linea = async (tipo, sku, cantidad) => {
      const r = await c.aplicar([{ tipo, sku, cantidad }]);
      return { ...r, ...r.detalles[0] };
    };
    c.agregar = (s, n) => linea('agregar', s, n);
    c.fijar = (s, n) => linea('fijar', s, n);
    c.quitar = s => linea('quitar', s);
    c.reemplazar = items => c.aplicar([{ tipo: 'reemplazar', items }]);
    c.vaciar = () => c.reemplazar([]);
    return c;
  };
  const contenido = c => Object.fromEntries(c.lista().map(i => [i.sku, i.cantidad]));

  test("H2: A agrega, B agrega, A con memoria vieja agrega → nada se pierde", async () => {
    const s = almacenCompartido();
    const A = doc(s); A.sincronizar(); await A.agregar("ValEnd", 1);
    const B = doc(s); B.sincronizar(); await B.agregar("ValPulpo", 1);
    await A.agregar("Endotnissin", 1);                       // A no se enteró de B
    assert.deepStrictEqual(contenido(A), { ValEnd: 1, ValPulpo: 1, Endotnissin: 1 });
    const fresco = doc(s); fresco.sincronizar();
    assert.deepStrictEqual(contenido(fresco), { ValEnd: 1, ValPulpo: 1, Endotnissin: 1 });
  });

  test("H2: vaciar desde otro documento no resucita productos en el primero", async () => {
    const s = almacenCompartido();
    const A = doc(s); await A.agregar("ValEnd", 2); await A.agregar("ValPulpo", 1);
    const B = doc(s); B.sincronizar(); B.vaciar();
    await A.agregar("DientesRealistas", 1);
    assert.deepStrictEqual(contenido(A), { DientesRealistas: 1 });
    await A.quitar("ValEnd");                                 // ya no estaba: sin efecto
    assert.strictEqual(JSON.parse(s.crudo(LLAVE_CARRITO)).lineas.length, 1);
  });

  test("H2: reemplazar desde otro documento se adopta completo al sincronizar", async () => {
    const s = almacenCompartido();
    const A = doc(s); await A.agregar("ValEnd", 3);
    const B = doc(s); await B.reemplazar([{ sku: "Endotnissin", cantidad: 2 }]);
    assert.strictEqual(A.sincronizar(), true, "debe reportar el cambio para repintar");
    assert.deepStrictEqual(contenido(A), { Endotnissin: 2 });
    assert.strictEqual(A.sincronizar(), false, "sin cambios no hay repintado (ni eco)");
  });

  test("H2: cargar un carrito vacío sustituye el mapa, no lo mezcla", async () => {
    const s = almacenCompartido();
    const A = doc(s); await A.agregar("ValPulpo", 4);
    await doc(s).vaciar();                            // vaciado comercial confirmado
    A.sincronizar();
    assert.deepStrictEqual(contenido(A), {});
  });

  test("H2: almacenamiento bloqueado → la tienda sigue en memoria", async () => {
    const bloqueado = { getItem() { throw new Error("SecurityError"); }, setItem() { throw new Error("QuotaExceeded"); } };
    const A = doc(bloqueado);
    assert.strictEqual((await A.agregar("ValEnd", 2)).aplicada, 2);
    assert.strictEqual((await A.agregar("ValEnd", 1)).total, 3);
    const sinAlmacen = doc(null);
    assert.strictEqual((await sinAlmacen.agregar("ValPulpo", 1)).ok, true);
  });

  test("F4: corrupción entre pestañas conserva evidencia y no resucita una línea eliminada", async () => {
    const s = almacenCompartido();
    const A = doc(s); await A.agregar("ValEnd", 1);
    const B = doc(s); B.sincronizar();
    await A.quitar("ValEnd");
    s.setItem(LLAVE_CARRITO, "{no-es-json");
    assert.strictEqual(B.sincronizar(), true);
    assert.strictEqual(B.snapshot().disponibilidad, "corrupto");
    assert.deepStrictEqual(contenido(B), { ValEnd: 1 }, "última copia, sólo para revisión");
    assert.strictEqual((await B.agregar("ValPulpo", 1)).motivo, "carrito_por_revisar");
    assert.strictEqual(s.crudo(LLAVE_CARRITO), "{no-es-json");
    const C = doc(s);
    assert.strictEqual((await C.prepararSnapshot()).persistente, false);
    assert.strictEqual(await C.reiniciar(), true);
    assert.deepStrictEqual((await B.agregar("ValPulpo", 1)).despues.items, [{ sku: "ValPulpo", cantidad: 1 }]);
    assert.strictEqual(await C.reiniciar(), false, "no borra la recuperación de otra pestaña");
    s.setItem(LLAVE_CARRITO, JSON.stringify([{ sku: "Inventado", cantidad: 9 }, { sku: "ValPulpo", cantidad: 3 }]));
    assert.strictEqual((await C.prepararSnapshot()).disponibilidad, "corrupto", "un array no es un registro v2 válido");
  });

  test("M2: frontera 98, 99, 100, 199, 200, 201 por línea", async () => {
    for (const [n, total, ok] of [[98, 98, true], [99, 99, true], [100, 100, true],
      [199, 199, true], [200, 200, true], [201, undefined, false]]) {
      const A = doc(almacenCompartido());
      const r = await A.agregar("ValEnd", n);
      assert.strictEqual(r.total, total, `agregar ${n}`);
      assert.strictEqual(r.ok, ok, `ok de agregar ${n}`);
      assert.strictEqual(r.aplicada, total, `aplicada ${n}`);
      if (!ok) assert.deepStrictEqual(r.despues.items, r.antes.items);
      const f = await doc(almacenCompartido()).fijar("ValEnd", n);
      assert.strictEqual(f.total, total, `fijar ${n}`);
      assert.strictEqual(f.ok, ok, `ok de fijar ${n}`);
    }
  });

  test("M2: lo recortado por el tope se informa, nunca se presenta como agregado", async () => {
    const A = doc(almacenCompartido());
    await A.agregar("ValEnd", 150);
    const r = await A.agregar("ValEnd", 60);
    assert.deepStrictEqual([r.ok, r.aplicada, r.solicitada, r.total], [false, 50, 60, 200]);
  });

  test("M2: un reemplazo con una línea fuera del tope se rechaza entero", async () => {
    const A = doc(almacenCompartido());
    await A.agregar("ValPulpo", 2);
    const r = await A.reemplazar([{ sku: "ValEnd", cantidad: 201 }]);
    assert.strictEqual(r.ok, false);
    assert.deepStrictEqual(contenido(A), { ValPulpo: 2 }, "el carrito no cambia");
    assert.strictEqual((await A.reemplazar([{ sku: "ValEnd", cantidad: 200 }])).ok, true);
  });

  test("M2: cantidades no enteras o no positivas se rechazan", async () => {
    for (const malo of [0, -1, 2.5, "2.5", "1e3", "abc", null, undefined, NaN, 1e300, Infinity, Number.MAX_SAFE_INTEGER + 1]) {
      assert.strictEqual(cantidadValida(malo), null, String(malo));
    }
    assert.strictEqual(cantidadValida("7"), 7);
  });

  test("M2: el tope del frontend es el del servidor; el Asesor no recorta a 99", async () => {
    const log = console.log; console.log = () => {};
    let qe;
    try { qe = require("./quote-engine.js"); } finally { console.log = log; }
    assert.strictEqual(TOPE, qe.CANTIDAD_MAXIMA_POR_LINEA);
    const fuera = qe.calcularCotizacion([{ sku: "ValEnd", cantidad: TOPE + 1 }]);
    assert.strictEqual(fuera.ok, false, "el servidor debe rechazar 201");
    assert.ok(/m[aá]xim/i.test(fuera.error), "el rechazo de 201 debe ser por el tope, no por otra causa");
    const enTope = qe.calcularCotizacion([{ sku: "ValEnd", cantidad: TOPE }]);
    assert.ok(enTope.ok || !/m[aá]xim/i.test(enTope.error), "200 no viola el tope (sí puede faltar stock)");
    const aceptado = await doc(almacenCompartido()).reemplazar([{ sku: "ValEnd", cantidad: 150 }]);
    assert.strictEqual(aceptado.despues.items[0].cantidad, 150);
    const duplicado = qe.calcularCotizacion([{ sku: "ValEnd", cantidad: 150 }, { sku: "ValEnd", cantidad: 51 }]);
    assert.match(duplicado.error, /m[aá]xim/i, "el tope se aplica también a líneas consolidadas");
  });

  test("Gate B: una escritura fallida no vuelve a adoptar el snapshot persistido", async () => {
    const s = almacenCompartido();
    const A = doc(s);
    await A.agregar("ValEnd", 1);
    s.setItem = () => { throw new Error("QuotaExceeded"); };
    assert.strictEqual((await A.agregar("ValEnd", 1)).despues.persistente, false);
    assert.strictEqual((await A.agregar("ValEnd", 1)).total, 3);
    assert.strictEqual(A.sincronizar(), false);
    assert.strictEqual(JSON.parse(s.crudo(LLAVE_CARRITO)).lineas[0].cantidad, 1);
  });

  test("Gate B: sin Web Locks se lee el carrito histórico una vez y se trabaja en memoria", async () => {
    const s = almacenCompartido();
    s.setItem("vq_carrito_v1", '[{"sku":"ValEnd","cantidad":2}]');
    const A = doc(s, null);
    const r = await A.agregar("ValEnd", 1);
    assert.strictEqual(r.total, 3);
    assert.strictEqual(r.despues.persistente, false);
    assert.strictEqual(s.crudo(LLAVE_CARRITO), undefined);
    assert.deepStrictEqual(JSON.parse(s.crudo("vq_carrito_v1")), [{ sku: "ValEnd", cantidad: 2 }]);
  });

  test("Gate B: lee v1 y las pestañas antiguas no pueden sobrescribir v2", async () => {
    const s = almacenCompartido();
    s.setItem("vq_carrito_v1", '[{"sku":"ValEnd","cantidad":2}]');
    const A = doc(s);
    await A.agregar("ValPulpo", 1);
    s.setItem("vq_carrito_v1", "[]");
    const B = doc(s);
    B.sincronizar();
    assert.deepStrictEqual(contenido(B), { ValEnd: 2, ValPulpo: 1 });
    assert.strictEqual(A.snapshot().revision, B.snapshot().revision);
  });

  test("F3: dos migraciones simultáneas producen una sola revisión con identidad real", async () => {
    const s = almacenCompartido();
    s.setItem("vq_carrito_v1", '[{"sku":"ValEnd","cantidad":1}]');
    const A = doc(s), B = doc(s);
    const [a, b] = await Promise.all([A.prepararSnapshot(), B.prepararSnapshot()]);
    assert.deepStrictEqual(a, b);
    assert.match(a.lineas[0].origen, /^[0-9a-f-]{36}$/);
    assert.strictEqual(s.crudo(MARCA_CARRITO), "1");
    await B.quitar("ValEnd");
    await B.agregar("ValEnd", 1);
    assert.notStrictEqual(B.snapshot().lineas[0].origen, a.lineas[0].origen);
    assert.deepStrictEqual(await A.conciliar("VQ-HISTORY-000001", a), { aplicada: false, revisar: true });
    assert.deepStrictEqual(contenido(A), { ValEnd: 1 });
  });

  test("F3: foto de pago histórica anterior a la migración queda por revisar", async () => {
    const s = almacenCompartido();
    const lineas = [{ sku: "ValEnd", cantidad: 1 }];
    s.setItem("vq_carrito_v1", JSON.stringify(lineas));
    const A = doc(s);
    A.sincronizar();
    assert.strictEqual(A.snapshot().persistente, false);
    const compraHistorica = { persistente: true, revision: "historico:valend",
      lineas: [{ ...lineas[0], origen: "historico:ValEnd" }] };
    s.setItem("vq_carrito_v1", "[]");
    s.setItem("vq_carrito_v1", JSON.stringify(lineas));
    const B = doc(s);
    await B.prepararSnapshot();
    for (const compra of [compraHistorica, A.snapshot(), null]) {
      assert.deepStrictEqual(await B.conciliar("VQ-HISTORY-000002", compra), { aplicada: false, revisar: true });
      assert.deepStrictEqual(B.lista(), lineas);
    }
  });

  test("F3: v2 heredado cambia sólo la procedencia derivada de v1 antes de comprar", async () => {
    const s = almacenCompartido();
    const viejo = { revision: "v2-anterior", lineas: [
      { sku: "ValEnd", cantidad: 1, origen: "historico:ValEnd" },
      { sku: "ValPulpo", cantidad: 1, origen: "origen-confirmado" }
    ], conciliaciones: [] };
    s.setItem(LLAVE_CARRITO, JSON.stringify(viejo));
    const A = doc(s);
    const actual = await A.prepararSnapshot();
    assert.notStrictEqual(actual.revision, viejo.revision);
    assert.notStrictEqual(actual.lineas[0].origen, viejo.lineas[0].origen);
    assert.strictEqual(actual.lineas[1].origen, viejo.lineas[1].origen);
    assert.deepStrictEqual(await A.conciliar("VQ-HISTORY-000004", { persistente: true, ...viejo }),
      { aplicada: false, revisar: true });
    assert.deepStrictEqual(await A.conciliar("VQ-HISTORY-000005", actual), { aplicada: true, revisar: false });
  });

  test("F4: al faltar v2, el marcador evita reimportar v1 tras recargar", async () => {
    const s = almacenCompartido();
    s.setItem("vq_carrito_v1", '[{"sku":"ValEnd","cantidad":3}]');
    const A = doc(s);
    await A.prepararSnapshot();
    await A.quitar("ValEnd");
    s.removeItem(LLAVE_CARRITO);
    const B = doc(s);
    assert.strictEqual((await B.prepararSnapshot()).disponibilidad, "eliminado");
    assert.deepStrictEqual(B.lista(), []);
    assert.strictEqual((await B.agregar("ValPulpo", 1)).motivo, "carrito_por_revisar");
    assert.strictEqual(s.crudo(LLAVE_CARRITO), undefined);
  });

  test("F4: marcador escrito y fallo parcial de cuota dejan el documento siguiente por revisar", async () => {
    const s = almacenCompartido();
    s.setItem("vq_carrito_v1", '[{"sku":"ValEnd","cantidad":1}]');
    const set = s.setItem;
    s.setItem = (k, v) => {
      if (k === LLAVE_CARRITO) throw new Error("QuotaExceededError");
      set(k, v);
    };
    const A = doc(s);
    assert.strictEqual((await A.prepararSnapshot()).persistente, false);
    assert.strictEqual(s.crudo(MARCA_CARRITO), "1");
    s.setItem = set;
    const B = doc(s);
    assert.strictEqual((await B.prepararSnapshot()).disponibilidad, "eliminado");
    assert.deepStrictEqual(await B.conciliar("VQ-HISTORY-000003", A.snapshot()), { aplicada: false, revisar: true });
    assert.strictEqual(await B.reiniciar(), true);
    assert.deepStrictEqual((await doc(s).prepararSnapshot()).items, []);
  });

  test("F4: un documento que no observa la última revisión nunca escribe desde su caché", async () => {
    const s = almacenCompartido();
    await doc(s).agregar("ValEnd", 1);
    const anterior = s.crudo(LLAVE_CARRITO);
    const B = crearNucleoCarrito({ almacen: s, bloquear, esSku: sku => SKUS.has(sku), tope: TOPE,
      revisiones: { leerVigente: async () => null, guardar: async () => assert.fail("escritura sin revisión") } });
    const r = await B.aplicar([{ tipo: "agregar", sku: "ValPulpo", cantidad: 1 }]);
    assert.strictEqual(r.motivo, "carrito_por_revisar");
    assert.strictEqual(r.despues.disponibilidad, "desfasado");
    assert.strictEqual(s.crudo(LLAVE_CARRITO), anterior);
  });

  test("Gate B: la revisión rechaza A → B → A aunque los SKU y cantidades coincidan", async () => {
    const s = almacenCompartido();
    const A = doc(s), B = doc(s);
    const inicio = await A.agregar("ValEnd", 1);
    await B.quitar("ValEnd");
    const recreado = await B.agregar("ValEnd", 1);
    assert.deepStrictEqual(recreado.despues.items, inicio.despues.items);
    assert.notStrictEqual(recreado.despues.revision, inicio.despues.revision);
    const r = await A.aplicar([{ tipo: "reemplazar", items: [] }], inicio.despues.revision);
    assert.strictEqual(r.motivo, "revision");
    assert.deepStrictEqual(A.lista(), inicio.despues.items);
  });

  console.log("\n[WEB 2.0 · FASE 1.1] Carrito compartido y límites");
  let ok = 0; const fallos = [];
  for (const { n, fn } of pruebas) {
    try { await fn(); ok++; console.log(`  ✓ ${n}`); }
    catch (e) { fallos.push(n); console.log(`  ✗ ${n}\n      ${e.message}`); }
  }
  console.log(`\n  ${ok} pasadas · ${fallos.length} fallidas`);
  if (fallos.length) process.exit(1);
})();
