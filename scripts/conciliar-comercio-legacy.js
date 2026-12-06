"use strict";

const fs = require("node:fs");

const identificador = valor => {
  const texto = Number.isSafeInteger(valor) ? String(valor) : valor;
  return typeof texto === "string" && /^[A-Za-z0-9_-]{1,120}$/.test(texto) ? texto : null;
};
const estados = new Set(["approved", "pending", "in_process", "authorized", "rejected", "cancelled", "refunded", "charged_back"]);

function centavos(valor) {
  const texto = typeof valor === "number" && Number.isFinite(valor) ? String(valor) : "";
  if (!/^\d+(?:\.\d{1,2})?$/.test(texto)) return null;
  const [entero, fracción = ""] = texto.split(".");
  const n = Number(entero) * 100 + Number(fracción.padEnd(2, "0"));
  return Number.isSafeInteger(n) ? n : null;
}

function conciliar(snapshot, exportación, titular) {
  if (!snapshot?.ok || !Array.isArray(snapshot.pedidos) || !Array.isArray(exportación) || !identificador(titular)) {
    throw new Error("Entradas de conciliación inválidas");
  }
  const pedidos = new Map();
  for (const pedido of snapshot.pedidos) {
    const folio = identificador(pedido?.folio);
    if (!folio || pedidos.has(folio)) throw new Error("La evidencia de pedidos contiene folios inválidos o repetidos");
    pedidos.set(folio, pedido);
  }
  const observaciones = new Map();
  const discrepancias = new Set();
  for (const pago of exportación) {
    const id = identificador(pago?.id);
    if (!id) throw new Error("La exportación contiene un ID de pago inválido");
    const registro = { id, folio: identificador(pago.external_reference), importe: centavos(pago.transaction_amount),
      moneda: pago.currency_id === "MXN" ? "MXN" : null,
      estado: estados.has(pago.status) ? pago.status : null,
      cuentaVálida: identificador(pago.collector_id) === String(titular) && pago.live_mode === true };
    if (observaciones.has(id) && JSON.stringify(observaciones.get(id)) !== JSON.stringify(registro)) discrepancias.add(id);
    observaciones.set(id, registro);
  }

  const aprobaciones = new Map();
  const vistos = new Set();
  const pagos = [...observaciones.values()].map(({ id, folio, importe, estado, moneda, cuentaVálida }) => {
    const pedido = pedidos.get(folio);
    let hallazgo;
    if (!cuentaVálida || discrepancias.has(id) || !estado || !moneda || importe === null) hallazgo = "requiere_evidencia";
    else if (!pedido) hallazgo = "sin_pedido_recuperado";
    else {
      vistos.add(folio);
      if (estado === "approved") aprobaciones.set(folio, (aprobaciones.get(folio) || 0) + 1);
      hallazgo = pedido.total_centavos !== importe ? "importe_distinto_o_desconocido" :
        estado === "approved" ? "aprobado_coincidente" :
          ["pending", "in_process", "authorized"].includes(estado) ? "pendiente" : "revisar_estado_proveedor";
    }
    return { pago: id, folio, estado, importe_centavos: importe, hallazgo };
  });
  for (const pago of pagos) {
    if (pago.estado === "approved" && (aprobaciones.get(pago.folio) || 0) > 1 && pago.hallazgo !== "requiere_evidencia") {
      pago.hallazgo = "multiples_aprobaciones";
    }
  }
  const pedidosSinPagoObservado = [...pedidos.keys()].filter(folio => !vistos.has(folio));
  const conteo = Object.create(null);
  for (const pago of pagos) conteo[pago.hallazgo] = (conteo[pago.hallazgo] || 0) + 1;
  return { conteo, pagos, pedidosSinPagoObservado };
}

if (require.main === module) {
  try {
    if (process.argv.length !== 6) throw new Error("Argumentos inválidos");
    const [, , resumen, pagos, titular, destino] = process.argv;
    const leer = ruta => JSON.parse(fs.readFileSync(ruta, "utf8"));
    const salida = conciliar(leer(resumen), leer(pagos), titular);
    fs.writeFileSync(destino, JSON.stringify(salida, null, 2) + "\n", { flag: "wx", mode: 0o600 });
    console.log(JSON.stringify({ pagos: salida.conteo, pedidosSinPagoObservado: salida.pedidosSinPagoObservado.length }));
  } catch {
    console.error("Conciliación incompleta. Uso: node scripts/conciliar-comercio-legacy.js resumen.json pagos.json id-cuenta salida-nueva.json");
    process.exitCode = 1;
  }
}

module.exports = { conciliar };
