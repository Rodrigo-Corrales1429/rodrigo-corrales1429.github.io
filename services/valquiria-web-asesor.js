"use strict";

const { normalizar, separar, esOtroDominio, solicitaListado } = require("../assets/js/valquiria-web-contexto");
const { oferta, pesos, ruta, condiciones, extras, mensajeWhatsApp } = require("./valquiria-web");

const PLAN = /\b(express|professional|business|corporate|enterprise)\b/g;
const PRESUPUESTO = /\b(?:presupuesto|tengo|dispongo de|cuento con|tope|hasta|puedo (?:gastar|pagar|invertir)|invertir|para gastar|me alcanza)\b/;
const NUEVO_PROYECTO = /\b(?:otro (?:sitio|proyecto|negocio)|(?:nuevo|otro) presupuesto para otro|nueva pagina para otro)\b/;
const MONTO = /(?:(usd|eur|us\$|mxn|€|\$)\s*)?(\d{1,3}(?:[., ]\d{3})+(?:[.,]\d{1,2})?|\d+(?:[.,]\d{1,2})?)\s*(k\b|mil\b)?\s*(mxn\b|usd\b|eur\b|pesos(?: mexicanos)?\b|dolares\b|euros\b)?/g;
const DISTINTA_MONEDA = /(?:usd|us\$|eur|€|dolares|euros)/;
const monedaExacta = new Intl.NumberFormat("es-MX", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const presupuestoFormato = centavos => centavos % 100 ? `$${monedaExacta.format(centavos / 100)} MXN` : pesos(centavos);

const giros = [
  [/\b(?:clinica dental|consultorio dental|dentista|odontolog\w*)\b/, "clínica dental", "professional", "presentar tratamientos, ubicación y solicitudes de cita"],
  [/\b(?:clinica|consultorio|medic[oa]s?|fisioterapeuta\w*)\b/, "consultorio", "professional", "presentar tus servicios y recibir solicitudes de cita"],
  [/\b(?:abogad[oa]s?|despacho(?: juridico)?|bufete)\b/, "despacho", "professional", "explicar tus áreas de práctica y recibir consultas"],
  [/\b(?:restaurante\w*|cafeteria\w*|fondita\w*|taqueria\w*)\b/, "restaurante", "express", "mostrar menú, horario, ubicación y contacto"],
  [/\b(?:reposteria|pasteleria|reposter[ao]s?|panaderia)\b/, "repostería", "express", "mostrar tus productos y facilitar los pedidos por contacto directo"],
  [/\b(?:industria\w*|fabricante\w*|distribuidor\w*|mayorista\w*)\b/, "empresa industrial", "business", "organizar tus productos o líneas en fichas consultables"],
  [/\b(?:emprended\w*|negocio local|tienda fisica|pequeno comercio|comercio pequeno|profesionista\w*)\b/, "negocio local", "express", "publicar tus servicios, ubicación y contacto"]
];

const alcances = [
  [/\b(?:tienda en linea|e-?commerce|pagos? en linea|pasarela|inventario|crm|software a medida|backend propio|agente autonomo|ejecutar acciones|sistemas? administrativ\w*|automatizacion compleja)\b/, "enterprise", "integrar la operación a medida"],
  [/\b(?:asistente|chatbot|inteligencia artificial|multidivision|varias divisiones|respuestas automatizadas|con ia)\b/, "corporate", "integrar un asistente de IA"],
  [/\b(?:catalogo digital|fichas de producto|hasta 30 productos)\b/, "business", "organizar tus productos en un catálogo digital"],
  [/\b(?:galeria|formulario|seo|cinco paginas|5 paginas)\b/, "professional", "presentar tus servicios en varias páginas y recibir consultas"],
  [/\b(?:una sola pagina|una pagina sencilla|tarjeta digital|solo (?:horario|ubicacion)|economica|basica)\b/, "express", "publicar una página sencilla para que te encuentren y contacten"]
];

function extraerPresupuesto(q) {
  for (const coincidencia of q.matchAll(MONTO)) {
    const [completo, prefijo, valor, miles, sufijo] = coincidencia;
    const inicio = coincidencia.index;
    const antes = q.slice(Math.max(0, inicio - 38), inicio);
    const después = q.slice(inicio + completo.length, inicio + completo.length + 28);
    if (/-\s*$/.test(antes)) continue;
    if (!PRESUPUESTO.test(antes) && !/^(?:\s|,)*(?:para (?:invertir|gastar)|(?:es )?mi presupuesto)\b/.test(después)) continue;
    if (!prefijo && !sufijo && !miles && !/^\s*(?:[.!?,;]|$|para (?:invertir|gastar)\b|de presupuesto\b)/.test(después)) continue;
    if (DISTINTA_MONEDA.test(`${prefijo || ""} ${sufijo || ""}`)) return { moneda: "otra" };
    const compacto = valor.replaceAll(" ", "");
    const decimal = /[.,](\d{1,2})$/.exec(compacto);
    const entero = (decimal ? compacto.slice(0, decimal.index) : compacto).replace(/[.,]/g, "");
    const centavos = (Number(entero) * 100 + Number((decimal?.[1] || "").padEnd(2, "0"))) * (miles ? 1000 : 1);
    if (Number.isSafeInteger(centavos)) return { moneda: "MXN", centavos };
  }
  return null;
}

function clasificar(q) {
  const nombrados = [...new Set(Array.from(q.matchAll(PLAN), coincidencia => coincidencia[1]))];
  const condicionesRecurrentes = /\b(?:mantener|renov\w*|mensual\w*|mantenimiento|recurrent\w*|alojamiento|dominio|consumo)\b/.test(q);
  const funciones = /\b(?:incluy\w*|trae|funciones|caracteristicas|que (?:tiene|ofrece|hace))\b/.test(q);
  const recomendar = /\b(?:recomiend\w*|conviene|mejor opcion|que (?:puedo hacer|me sugieres)|alcanza)\b/.test(q);
  const alcance = funciones && !recomendar ? null : alcances.find(([regla]) => {
    const mención = regla.exec(q);
    return mención && !/\b(?:sin|no (?:necesito|quiero)|nada de)\s+(?:\w+\s+){0,2}$/.test(q.slice(0, mención.index));
  });
  const giro = giros.find(([regla]) => regla.test(q));
  return {
    nombrados, recomendar, funciones, condicionesRecurrentes,
    presupuesto: extraerPresupuesto(q),
    giro: giro && { nombre: giro[1], paquete: giro[2], motivo: giro[3] },
    alcance: alcance && { paquete: alcance[1], motivo: alcance[2] },
    listar: solicitaListado(q) || /\b(?:paquetes? (?:hay|tienen|tienes|ofrecen|manejan)|todos los paquetes|(?:que|cuales) opciones)\b/.test(q),
    filtrar: /\b(?:alcanz\w*|dentro de|se ajust\w*|no super\w*|por debajo de)\b/.test(q),
    comparar: /\b(?:compara\w*|diferencia\w*|versus|vs)\b/.test(q),
    saldo: /\b(?:sobr\w*|remanente|saldo|cuanto (?:dinero )?me queda|cuanto queda de)\b/.test(q),
    precio: /\b(?:cuanto|cuesta|cuestan|costaria|precio|tarifa|pagar)\b/.test(q) && !condicionesRecurrentes,
    ia: funciones && /\b(?:ia|inteligencia artificial|chatbot|asistente)\b/.test(q),
    fecha: /\b(?:vigencia|hasta cuando|cuando termina|diciembre|enero|promoci\w*|descuento)\b/.test(q),
    entrega: /\b(?:entrega\w*|plazo|cuando (?:queda|terminan|estaria)|para (?:hoy|manana))\b/.test(q),
    contratación: /\b(?:contrat\w*|anticipo|reserv\w*|propuesta|whatsapp|contact\w*|como empiezo)\b/.test(q)
  };
}

function actualizarEstado(estado, texto, turno = clasificar(normalizar(texto))) {
  const previo = NUEVO_PROYECTO.test(normalizar(texto)) ? {} : estado;
  return {
    presupuesto: turno.presupuesto || previo.presupuesto,
    giro: turno.giro || previo.giro,
    alcance: turno.alcance || previo.alcance,
    paquete: turno.nombrados.length === 1 ? turno.nombrados[0] : previo.paquete,
    consultóIA: turno.ia
  };
}

function separarTurno(historial, entrada) {
  const usuarios = historial.filter(m => m.role === "user").slice(-16);
  const actual = usuarios.pop();
  if (!actual) return null;
  const texto = turno => turno.parts.map(p => p.text).join(" ");
  let contexto = entrada === "valquiria-web";
  let dominioAjeno = false;
  let estado = {};
  let presupuestoPendiente;
  const anteriores = [];
  for (const usuario of usuarios) {
    const q = texto(usuario);
    const partes = separar(q, contexto || !dominioAjeno && solicitaListado(q));
    if (partes) {
      anteriores.push(partes.web);
      if (!contexto && presupuestoPendiente) estado.presupuesto = presupuestoPendiente;
      estado = actualizarEstado(estado, partes.web);
      contexto = true;
      dominioAjeno = false;
      presupuestoPendiente = undefined;
    } else if (esOtroDominio(q)) {
      anteriores.length = 0;
      estado = {};
      contexto = false;
      dominioAjeno = true;
      presupuestoPendiente = undefined;
    } else if (!contexto) {
      presupuestoPendiente = extraerPresupuesto(normalizar(q)) || undefined;
    }
  }
  const q = texto(actual);
  const consulta = separar(q, contexto || !dominioAjeno && solicitaListado(q));
  if (consulta && !contexto && presupuestoPendiente) estado.presupuesto = presupuestoPendiente;
  return consulta && { ...consulta, actual, estado, anterior: anteriores.join("\n") };
}

function precioPlan(plan) {
  return plan.precioPromocional ?? plan.regular;
}

function etiquetaPlan(plan) {
  return `${plan.id === "enterprise" ? "desde " : ""}${pesos(precioPlan(plan))}`;
}

function listaPlanes(planes, presupuesto) {
  return planes.map(plan => {
    const excede = presupuesto !== undefined && precioPlan(plan) > presupuesto ? " · supera tu presupuesto" : "";
    return `- **${plan.nombre}** · ${etiquetaPlan(plan)} · ${plan.páginas}${excede}`;
  }).join("\n");
}

function saldoDelPlan(plan, presupuesto) {
  const diferencia = presupuesto - precioPlan(plan);
  const saldo = diferencia >= 0 ? `te quedarían **${presupuestoFormato(diferencia)}**` : `te faltarían **${presupuestoFormato(-diferencia)}**`;
  const referencia = plan.id === "enterprise" ? " tomando como referencia el precio base" : "";
  return `Con **${plan.nombre}** (${etiquetaPlan(plan)}), ${saldo}${referencia}.`;
}

function respuestaWeb(consulta, historia = "", actual = oferta()) {
  const q = normalizar(consulta);
  const turno = clasificar(q);
  // El historial de compatibilidad sólo contiene turnos del cliente. La API usa
  // directamente el estado derivado, sin leer presupuestos ni precios del modelo.
  const previo = typeof historia === "string" ? historia.split("\n").reduce(actualizarEstadoTexto, {}) : historia;
  const estado = actualizarEstado(previo, consulta, turno);
  const presupuesto = estado.presupuesto?.centavos;
  const asequibles = actual.planes.filter(plan => presupuesto === undefined || precioPlan(plan) <= presupuesto);
  const objetivo = estado.alcance || estado.giro;
  const nombrados = actual.planes.filter(plan => turno.nombrados.includes(plan.id));
  const referenciaPrevia = previo.paquete || (previo.alcance || previo.giro)?.paquete;
  const referencias = turno.comparar && nombrados.length < 2 && referenciaPrevia
    ? actual.planes.filter(plan => plan.id === referenciaPrevia || plan.id === (nombrados[0]?.id || objetivo?.paquete))
    : nombrados;
  const elegido = nombrados.length === 1 ? nombrados[0] :
    actual.planes.find(plan => plan.id === (turno.recomendar ? objetivo?.paquete || estado.paquete : estado.paquete || objetivo?.paquete));
  const corporate = actual.planes.find(plan => plan.id === "corporate");
  const párrafos = [];

  if (estado.presupuesto?.moneda === "otra" && (turno.presupuesto || turno.saldo || turno.recomendar)) {
    párrafos.push("Los paquetes se cotizan en MXN. Necesito el presupuesto en pesos mexicanos para comparar importes con la misma moneda.");
  }
  if (turno.listar || turno.comparar) {
    const lista = referencias.length > 1 ? referencias : turno.filtrar ? asequibles : actual.planes;
    párrafos.push(lista.length ? listaPlanes(lista, presupuesto) : `No hay paquetes dentro de ese presupuesto. **Express** empieza en **${pesos(actual.desde)}**.`);
    if (turno.comparar && referencias.some(plan => plan.id === "corporate") && referencias.some(plan => plan.id === "enterprise")) {
      párrafos.push(`Corporate incluye un asistente integrado. Estas funciones se cotizan por separado o se diseñan a medida en Enterprise: ${extras.join(", ")}.`);
    } else if (turno.comparar && referencias.length > 1) {
      párrafos.push(referencias.map(plan => `**${plan.nombre}** · ${plan.ideal}`).join("\n"));
    }
  } else if (turno.saldo) {
    if (!elegido || presupuesto === undefined) {
      párrafos.push(!elegido ? "¿Con qué paquete quieres que calcule lo que te quedaría del presupuesto?" : "¿Cuál es tu presupuesto en MXN para calcular lo que te quedaría?");
    } else {
      const opciones = !nombrados.length && previo.consultóIA && ![corporate.id, "enterprise"].includes(elegido.id)
        ? [elegido, corporate] : [elegido];
      párrafos.push(`De tu presupuesto de **${presupuestoFormato(presupuesto)}**:\n${opciones.map(plan => saldoDelPlan(plan, presupuesto)).join("\n")}`);
    }
  } else if (turno.ia) {
    if (elegido) {
      párrafos.push(elegido.id === "corporate" || elegido.id === "enterprise"
        ? `**${elegido.nombre}** ${elegido.id === "corporate" ? "incluye un asistente inteligente integrado" : "puede integrar IA según el alcance del proyecto"}. ${condiciones.externos}`
        : `**${elegido.nombre}** no incluye un asistente inteligente. **Corporate** sí lo incluye y cuesta **${etiquetaPlan(corporate)}**. ${condiciones.externos}`);
    } else {
      párrafos.push(`**Corporate** incluye un asistente inteligente integrado y cuesta **${etiquetaPlan(corporate)}**. ${condiciones.externos}`);
    }
  } else if (elegido && (!turno.condicionesRecurrentes || nombrados.length || turno.recomendar)) {
    const alcance = elegido.id === objetivo?.paquete ? objetivo.motivo : null;
    const supera = presupuesto !== undefined && precioPlan(elegido) > presupuesto;
    if (supera) {
      párrafos.push(`**${elegido.nombre}** ${alcance ? `encaja para ${alcance} y ` : ""}cuesta **${etiquetaPlan(elegido)}**. Supera tu presupuesto de **${presupuestoFormato(presupuesto)}**.`);
      if (asequibles.length) párrafos.push(`Con ese presupuesto puedes considerar:\n${listaPlanes(asequibles)}\nAl elegir una de estas opciones, habría que reducir el alcance${alcance ? ` previsto para ${alcance}` : ""}.`);
    } else {
      const esRecomendación = !nombrados.length && elegido.id === objetivo?.paquete && !turno.precio && !turno.funciones;
      const introducción = esRecomendación ? `Para lo que describes, te recomiendo **${elegido.nombre}**${alcance ? ` para ${alcance}` : ""}. ` : `**${elegido.nombre}.** `;
      párrafos.push(`${introducción}${elegido.id === "enterprise" ? "Proyecto a medida " : ""}**${etiquetaPlan(elegido)}** · ${elegido.páginas}.`);
      if (turno.funciones || nombrados.length && !turno.precio || esRecomendación && turno.recomendar) {
        párrafos.push((turno.funciones ? elegido.incluye : elegido.incluye.slice(0, 3)).map(incluido => `- ${incluido}`).join("\n"));
      }
      if (elegido.id === "corporate") párrafos.push(condiciones.externos);
    }
    if (elegido.id === "enterprise") párrafos.push(`Estas funciones se cotizan por separado o se diseñan a medida en Enterprise: ${extras.join(", ")}.`);
  } else if (presupuesto !== undefined && !turno.condicionesRecurrentes && !turno.contratación) {
    párrafos.push(asequibles.length
      ? `Con **${presupuestoFormato(presupuesto)}** puedes considerar:\n${listaPlanes(asequibles)}`
      : `Con **${presupuestoFormato(presupuesto)}** no alcanza para los paquetes vigentes. **Express** es la opción inicial por **${pesos(actual.desde)}**.`);
  } else if (turno.precio) {
    párrafos.push(`**Express** es la opción inicial por **${pesos(actual.desde)}**. ${actual.planes[0].páginas}.`);
  }

  if (turno.condicionesRecurrentes) párrafos.push(condiciones.recurrentes, condiciones.externos);
  if (turno.entrega) párrafos.push(elegido
    ? `Para **${elegido.nombre}**: ${elegido.entrega} La fecha se confirma cuando se acuerde el alcance.`
    : "La fecha se confirma cuando acordemos alcance, materiales y disponibilidad. ¿Qué paquete o tipo de sitio estás considerando?");
  if (turno.fecha || actual.activa && (turno.listar || turno.comparar || turno.precio || turno.presupuesto)) {
    párrafos.push(actual.activa
      ? `Promoción hasta el **${actual.fechaVisible}** en Ciudad de México. Cupos sujetos a disponibilidad.`
      : "La promoción de diciembre de 2026 terminó o está inactiva. Aplican las tarifas regulares publicadas.");
  }
  if (turno.contratación) {
    párrafos.push(condiciones.contratación);
    if (actual.activa) párrafos.push(condiciones.reserva);
    párrafos.push(condiciones.propuesta);
  }
  if (!párrafos.length) {
    párrafos.push(`Para presentar servicios puedes empezar con **Express** (${pesos(actual.desde)}). Para comparar catálogos, formularios o IA revisamos el alcance de cada paquete.`);
  }
  if (!objetivo && !elegido && !turno.listar && !turno.saldo && !turno.contratación && !turno.condicionesRecurrentes && !turno.entrega && !turno.ia && !turno.fecha) {
    párrafos.push("¿A qué se dedica tu negocio y qué debe poder hacer la página?");
  }

  return {
    reply: párrafos.join("\n\n"), products: [], cotizacion: null, lead: null,
    acciones: [
      { tipo: "ir", ruta, texto: "Ver paquetes de Valquiria Web" },
      { tipo: "whatsapp", rotulo: "Hablar con un especialista por WhatsApp", texto: mensajeWhatsApp(elegido, actual.activa) }
    ],
    meta: { herramientas: ["oferta_valquiria_web"], fuente: "politica_comercial_valquiria_web" }
  };
}

function actualizarEstadoTexto(estado, texto) {
  return actualizarEstado(estado, texto);
}

module.exports = { separarTurno, respuestaWeb };
