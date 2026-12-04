"use strict";

const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const { oferta, pesos, ruta, campaña, condiciones, preguntas, enlaceWhatsApp } = require("./valquiria-web");

const url = "https://valquiriainc.com" + ruta;
const backend = "https://rodrigo-corrales1429-github-io.onrender.com";
const title = "Diseño Web Profesional | Valquiria IA México";
const description = "Diseñamos páginas web profesionales para emprendedores y empresas en México. Dominio incluido por un año, catálogos digitales y asistentes IA.";
const escape = text => String(text).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const oculto = visible => visible ? "" : " hidden";
const schema = JSON.stringify({
  "@context": "https://schema.org", "@graph": [
    { "@type": "Service", "@id": url + "#servicio", url, name: "Valquiria Web",
      serviceType: "Diseño web, catálogos digitales e integración de asistentes IA",
      description, areaServed: { "@type": "Country", name: "México" },
      provider: { "@type": "Organization", "@id": "https://valquiriainc.com/#organization", name: "Valquiria Inc." } },
    { "@type": "BreadcrumbList", itemListElement: [
      { "@type": "ListItem", position: 1, name: "Valquiria Inc.", item: "https://valquiriainc.com/" },
      { "@type": "ListItem", position: 2, name: "Valquiria IA", item: "https://valquiriainc.com/ia/" },
      { "@type": "ListItem", position: 3, name: "Valquiria Web", item: url }
    ] }
  ]
});
const hash = crypto.createHash("sha256").update(schema).digest("base64");
const csp = `default-src 'self'; base-uri 'none'; object-src 'none'; form-action 'self'; script-src 'self' 'sha256-${hash}'; style-src 'self'; img-src 'self'; connect-src 'self' ${backend}`;
const plantilla = fs.readFileSync(path.join(__dirname, "../scripts/plantillas/valquiria-web.html"), "utf8");

function presentarOferta(actual, formulario = false) {
  const desde = `Desde ${pesos(actual.desde)}`;
  return {
    activa: actual.activa, formulario, desde, expiraEnMs: actual.expiraEnMs,
    etiqueta: actual.activa ? "Lanzamiento exclusivo · diciembre 2026" : "Desarrollo web y soluciones digitales",
    concepto: actual.activa ? campaña.concepto : "Presencia digital para tu negocio.",
    title: actual.activa ? `Diseño Web Profesional desde ${pesos(actual.desde).replace(" MXN", "")} | Valquiria IA México` : title,
    promoción: actual.activa ? `Hasta ${actual.descuentoMáximo}% de descuento sobre nuestras tarifas regulares de 2027.` : "",
    vigencia: actual.activa ? `Tarifas especiales hasta el ${actual.fechaVisible}. Cupos limitados, sujetos a disponibilidad.` : "",
    reserva: actual.activa ? condiciones.reserva : "",
    planes: actual.planes.map(plan => ({
      id: plan.id, promocional: plan.precioPromocional ? pesos(plan.precioPromocional) : "",
      ahorro: plan.ahorro ? `Ahorras ${pesos(plan.ahorro)} · ${plan.descuento}%` : "",
      enlace: enlaceWhatsApp(plan, actual.activa)
    }))
  };
}

function ficha(plan, público) {
  const vigente = Boolean(plan.precioPromocional);
  return `<article class="plan${plan.id === "corporate" ? " corporate" : ""}" id="${plan.id}">
    <div class="plan-name"><h3>${plan.nombre}</h3>${plan.id === "corporate" ? '<span>Incluye asistente inteligente</span>' : ""}</div>
    <p class="plan-tagline">${escape(plan.lema)}</p>
    <p class="list-price" data-regular="${plan.id}"${vigente ? ' data-rebajado="true"' : ""}><span>Tarifa regular 2027</span><strong>${pesos(plan.regular)}</strong></p>
    <div class="special-price" data-precio="${plan.id}"${oculto(vigente)}><span>Precio especial de lanzamiento</span><strong>${público.promocional}</strong><span data-ahorro>${público.ahorro}</span></div>
    <ul class="features"><li><strong>${escape(plan.páginas)}</strong></li>${plan.incluye.map(i => `<li>${escape(i)}</li>`).join("")}<li>${escape(plan.ajustes)}</li></ul>
    <p class="delivery"><strong>Entrega objetivo</strong> · ${escape(plan.entrega)}</p>
    <p class="ideal"><strong>Ideal para</strong> · ${escape(plan.ideal)}</p>
    <a class="btn ${plan.id === "corporate" ? "primary" : "outline"}" href="${escape(público.enlace)}" data-wa="${plan.id}" data-wa-regular="${escape(enlaceWhatsApp({ ...plan, precioPromocional: null }, false))}">${plan.cta}</a>
  </article>`;
}

function enterprise(plan, público) {
  return `<article class="enterprise" id="enterprise"><div>
    <p class="kicker">Proyectos a medida</p><h3>${plan.nombre}</h3><p>${escape(plan.lema)}</p>
    <p class="enterprise-price"><strong>Desde ${pesos(plan.regular)}</strong></p>
    <a class="btn primary" href="${escape(público.enlace)}">${plan.cta}</a></div>
    <div><p>Funcionalidades según cotización</p><ul class="features">${plan.incluye.map(i => `<li>${escape(i)}</li>`).join("")}</ul></div>
  </article>`;
}

function comparación(planes, público) {
  const aMedida = "Según cotización";
  const todos = texto => [texto, texto, texto, texto, aMedida];
  const filas = [
    ["Tarifa regular 2027", planes.map(p => (p.id === "enterprise" ? "Desde " : "") + pesos(p.regular))],
    ["Precio especial de lanzamiento", público.planes.map(p => p.promocional || (p.id === "enterprise" ? "Sin promoción" : "Sin promoción vigente"))],
    ["Páginas", planes.map(p => p.páginas)],
    ["Personalización", ["Identidad del negocio", "Diseño profesional", "Acabados premium", "Arquitectura multidivisión", "Arquitectura a medida"]],
    ["Adaptación móvil", ["Incluida", "Incluida", "Incluida", "Incluida", "Incluida"]],
    ["Dominio estándar", todos("1 año")], ["Alojamiento básico", todos("1 año")], ["WhatsApp", todos("Incluido")],
    ["Formulario", ["Por cotizar", "Básico", "Básico", "Básico", aMedida]],
    ["SEO", ["Por cotizar", "Inicial", "Técnico inicial", "Técnico inicial", aMedida]],
    ["Catálogo digital", ["Por cotizar", "Por cotizar", "Hasta 30 fichas", "Incluido", aMedida]],
    ["Analítica", ["Por cotizar", "Por cotizar", "Integración básica", "Integración básica", aMedida]],
    ["Asistente IA", ["Por cotizar", "Por cotizar", "Por cotizar", "Integración incluida", aMedida]],
    ["Ajustes y soporte", [...planes.slice(0, 3).map(p => p.ajustes), "2 rondas y 30 días de soporte correctivo", aMedida]],
    ["Funciones avanzadas", ["Adicionales", "Adicionales", "Adicionales", "Adicionales", aMedida]]
  ];
  return `<table role="table"><caption>Alcance y tarifas de los cinco paquetes.</caption><thead><tr><th scope="col">Característica</th>${planes.map(p => `<th scope="col">${p.nombre}</th>`).join("")}</tr></thead><tbody>
    ${filas.map(([nombre, valores], fila) => `<tr role="row"><th scope="row" role="rowheader">${nombre}</th>${valores.map((valor, i) =>
      `<td role="cell"><span class="mobile-label" aria-hidden="true">${planes[i].nombre}</span><span${fila === 1 ? ` data-comparar="${planes[i].id}"` : ""}>${escape(valor)}</span></td>`).join("")}</tr>`).join("\n")}
  </tbody></table>`;
}

function faq(activa) {
  const filas = [
    ["¿Por qué los precios son tan bajos durante diciembre?", "Son tarifas extraordinarias de lanzamiento para acercar la tecnología profesional a emprendedores y empresas que desean comenzar 2027 con presencia digital.", true],
    ["¿Cuándo termina la promoción?", `El ${campaña.fechaVisible} en horario de Ciudad de México, o antes si se agota la capacidad de producción disponible.`, true],
    ["¿Qué pasa después de diciembre?", "A partir de enero de 2027 aplican las tarifas regulares anunciadas. Las cotizaciones aceptadas con anticipo conservan lo acordado.", true],
    ["¿Tengo que pagar mensualidades?", condiciones.recurrentes],
    ["¿Qué sucede después del primer año?", "El dominio y el alojamiento se renuevan según las condiciones y tarifas informadas al cliente."],
    ["¿La inteligencia artificial está incluida?", `Corporate incluye la integración de un asistente personalizado dentro del alcance acordado. ${condiciones.externos}`],
    ["¿Puedo tener una plataforma como Valquiria Inc.?", "Sí. Las funcionalidades avanzadas corresponden a desarrollos Enterprise o a módulos cotizados adicionalmente."],
    ["¿Puedo vender productos y recibir pagos en línea?", "Sí. El comercio electrónico y la integración de pagos requieren cotización adicional."],
    ["¿Necesito conocimientos técnicos?", "Valquiria se encarga del desarrollo y la implementación."],
    ["¿Puedo ver cómo quedaría mi página antes de contratar?", condiciones.propuesta],
    ["¿La página será mía?", condiciones.alcance]
  ];
  return filas.map(([q, a, campaña]) => `<details${campaña ? " data-faq-campana" : ""}${oculto(!campaña || activa)}><summary>${escape(q)}</summary><p>${escape(a)}</p></details>`).join("\n");
}

function render(actual = oferta(), formulario = false, mismoOrigen = false) {
  const público = presentarOferta(actual, formulario);
  const valores = {
    SAME_ORIGIN: mismoOrigen ? ' data-web-api="mismo-origen"' : "",
    CSP: csp, TITLE: escape(público.title), DESCRIPTION: escape(description),
    IMAGE: `https://valquiriainc.com/assets/vq-web/og-${actual.activa ? "lanzamiento" : "servicio"}.jpg`,
    IMAGE_ALT: escape(`Valquiria Web. ${público.concepto}${actual.activa ? " " + público.desde + "." : ""}`),
    SCHEMA: schema, EYEBROW: escape(público.etiqueta), HERO: escape(público.concepto), FROM: escape(público.desde),
    HIDDEN: oculto(actual.activa), PROMO: escape(público.promoción), URGENCY: escape(público.vigencia),
    PLANS: actual.planes.slice(0, 4).map((p, i) => ficha(p, público.planes[i])).join("\n"),
    ENTERPRISE: enterprise(actual.planes.at(-1), público.planes.at(-1)),
    COMPARISON: comparación(actual.planes, público),
    QUESTIONS: preguntas.map(([id, texto]) => `<li><a href="/?asesor=1&amp;web=${id}">${escape(texto)}</a></li>`).join("\n"),
    OPTIONS: actual.planes.map(p => `<option value="${p.id}">${p.nombre}</option>`).join(""),
    FAQ: faq(actual.activa), EXTERNAL: escape(condiciones.externos),
    PROPOSAL: escape(condiciones.propuesta), CONTRACT: escape(condiciones.contratación), RESERVA: escape(público.reserva),
    WHATSAPP: escape(enlaceWhatsApp())
  };
  return plantilla.replace(/{{([A-Z_]+)}}/g, (_, clave) => valores[clave]);
}

module.exports = { csp, presentarOferta, render };
