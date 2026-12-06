"use strict";

const { normalizar, separar, esConsulta } = require("../assets/js/valquiria-web-contexto");
const { oferta, pesos, ruta, condiciones, extras, mensajeWhatsApp } = require("./valquiria-web");

function textoTurno(turno) {
  return turno.parts.map(p => p.text).join(" ");
}

function separarTurno(historial, entrada) {
  const usuarios = historial.filter(m => m.role === "user");
  const actual = usuarios.at(-1);
  if (!actual) return null;
  const previos = usuarios.slice(-5, -1).map(textoTurno);
  const inicioWeb = previos.findLastIndex(texto => esConsulta(texto));
  const contexto = entrada === "valquiria-web" || inicioWeb >= 0;
  const consulta = separar(textoTurno(actual), contexto);
  if (!consulta) return null;
  const anterioresWeb = contexto ? previos.slice(Math.max(inicioWeb, 0))
    .map(texto => separar(texto, true)?.web).filter(Boolean).reverse() : [];
  return { ...consulta, actual, anterior: anterioresWeb.join("\n") };
}

function recomendación(q, contexto) {
  if (/\b(?:tienda en linea|e-?commerce|pagos? en linea|pasarela|inventario|crm|software a medida|backend propio|agente autonomo|ejecutar acciones|sistemas? administrativ\w*|automatizacion compleja)\b/.test(q)) return "enterprise";
  if (/\b(?:asistente|chatbot|inteligencia artificial|multidivision|varias divisiones|respuestas automatizadas|con ia)\b/.test(q)) return "corporate";
  if (/\b(?:catalogo digital|fichas de producto|distribuidor|fabricante|hasta 30 productos)\b/.test(q)) return "business";
  if (/\b(?:consultorio|despacho|galeria|formulario|seo|cinco paginas|5 paginas)\b/.test(q)) return "professional";
  if (/\b(?:emprendedor|comercio pequeno|presupuesto ajustado|una sola pagina|una pagina sencilla|tarjeta digital|pequeno comercio|solo (?:horario|ubicacion)|economica|basica)\b/.test(q)) return "express";
  for (const anterior of contexto.split("\n").filter(Boolean)) {
    const paquete = recomendación(anterior, "");
    if (paquete) return paquete;
  }
  return null;
}

function describir(plan) {
  const precio = plan.precioPromocional
    ? `Precio especial: **${pesos(plan.precioPromocional)}**. Tarifa regular 2027: ${pesos(plan.regular)}. Ahorro: ${pesos(plan.ahorro)} (${plan.descuento}%).`
    : `${plan.id === "enterprise" ? "Tarifa base desde" : "Tarifa regular 2027:"} **${pesos(plan.regular)}**.`;
  return `**${plan.nombre}.** ${precio} ${plan.lema} ${plan.páginas}. ${plan.incluye.join("; ")}. Entrega objetivo: ${plan.entrega}`;
}

function respuestaWeb(consulta, anterior = "", actual = oferta()) {
  const q = normalizar(consulta);
  const contexto = normalizar(anterior);
  const nombrados = actual.planes.filter(p => new RegExp(`\\b${p.id}\\b`).test(q));
  const previo = actual.planes.find(p => new RegExp(`\\b${p.id}\\b`).test(contexto));
  const compara = /\b(?:compara|comparar|comparacion|diferencia|paquetes? (?:hay|tienen)|todos los paquetes)\b/.test(q);
  const contacto = /\b(?:contrat\w*|anticipo|reserv\w*|propuesta|whatsapp|contact\w*|como empiezo)\b/.test(q);
  const recurrente = /\b(?:mantener|renov\w*|mensual\w*|mantenimiento|recurrent\w*|alojamiento|dominio|consumo)\b/.test(q);
  const fecha = /\b(?:vigencia|hasta cuando|cuando termina|fechas? (?:de la )?promocion|diciembre|enero|promocion|descuento)\b/.test(q);
  const límite = /\b(?:alcance|exclusiones|carrito|pasarela|pagos en linea|crm|tienda en linea|inventario|autonom\w*)\b/.test(q);
  const interésGeneral = /\b(?:recomiend\w*|necesito|quiero|cuanto|precio|tarifa|paquete|para mi|consultorio)\b/.test(q);
  const recomendado = recomendación(q, contexto);
  const seleccionado = nombrados.length === 1 ? nombrados[0] :
    !nombrados.length ? actual.planes.find(p => p.id === recomendado) || previo : null;
  const precioGeneral = /\b(?:cuanto cuesta|precio|tarifa|cuanto cobran)\b/.test(q) && !recurrente;
  const párrafos = [];

  if (compara && !nombrados.length) {
    párrafos.push(actual.planes.map(p => `- **${p.nombre}** · ${p.id === "enterprise" ? "Desde " : ""}${pesos(p.precioPromocional ?? p.regular)} · ${p.páginas}`).join("\n"));
  } else if (nombrados.length > 1) {
    párrafos.push(...nombrados.map(describir));
  } else if (seleccionado && (!recurrente || nombrados.length || límite)) {
    if (!nombrados.length) párrafos.push(`Para lo que describes, te recomiendo **${seleccionado.nombre}**. ${seleccionado.ideal}`);
    párrafos.push(describir(seleccionado));
    if (seleccionado.id === "corporate") párrafos.push(condiciones.externos);
  } else if (precioGeneral) {
    párrafos.push(`Diseñamos páginas para negocios desde **${pesos(actual.desde)}** con Express. ¿A qué se dedica tu negocio y necesitas presentar tus servicios, mostrar un catálogo o atender consultas con IA?`);
  } else if (interésGeneral && !recurrente && !contacto && !fecha) {
    párrafos.push("¿A qué se dedica tu negocio y qué debe poder hacer la página? Si me cuentas si necesitas presentar servicios, mostrar un catálogo, atender consultas con IA o integrar pagos, puedo recomendarte el alcance adecuado.");
  }

  if (recurrente) párrafos.push(condiciones.recurrentes, condiciones.externos);
  if (límite || nombrados.length > 1 && nombrados.some(p => p.id === "corporate")) {
    párrafos.push(`Estas funciones se cotizan por separado o se diseñan a medida en Enterprise: ${extras.join(", ")}.`);
  }
  if (fecha || actual.activa && (precioGeneral || seleccionado || compara)) {
    párrafos.push(actual.activa
      ? `Promoción hasta el **${actual.fechaVisible}** en Ciudad de México. Cupos limitados, sujetos a disponibilidad.`
      : "La promoción de diciembre de 2026 está inactiva. Aplican las tarifas regulares publicadas.");
  }
  if (contacto) {
    párrafos.push(condiciones.contratación);
    if (actual.activa) párrafos.push(condiciones.reserva);
  }
  if (!párrafos.length) párrafos.push("Valquiria Web diseña páginas, catálogos digitales y soluciones con IA. Cuéntame tu giro, el objetivo de tu sitio y las funciones que necesitas para orientarte.");
  párrafos.push(condiciones.propuesta);

  return {
    reply: párrafos.join("\n\n"), products: [], cotizacion: null, lead: null,
    acciones: [
      { tipo: "ir", ruta, texto: "Ver paquetes de Valquiria Web" },
      { tipo: "whatsapp", rotulo: "Hablar con un especialista por WhatsApp", texto: mensajeWhatsApp(seleccionado, actual.activa) }
    ],
    meta: { herramientas: ["oferta_valquiria_web"], fuente: "politica_comercial_valquiria_web" }
  };
}

module.exports = { separarTurno, respuestaWeb };
