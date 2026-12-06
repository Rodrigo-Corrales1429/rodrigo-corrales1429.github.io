"use strict";

const { consultarConocimiento } = require("../conocimiento");
const { resolverSku } = require("../resolver-productos");
const { getProductoPorSku } = require("../catalog");
const { normalizar } = require("../assets/js/valquiria-web-contexto");

const consultas = {
  pack: /\b(?:empaques?|termoform\w*|minibundts?|blisters?|valquiria pack)\b/,
  dental: /\b(?:endodoncia|endodonzia|endo|pulpotomi\w*|tipodonto|nissin|valend|dientes para practica)\b/,
  ia: /\b(?:automatiz\w*|automatizacion|inteligencia artificial|valquiria ia)\b/,
  otro: /\b(?:impresion 3d|valquiria 3d|valquiria (?:llum|lux)|dental os|pagina web|mi pedido|mi carrito)\b/
};
const transacción = /\b(?:cotiza\w*|precio|cuesta|presupuesto|env[ií]o|llega|fecha|agrega\w*|quita\w*|vacia\w*|compra\w*|pagar|registr\w*|contactame|contrat\w*)\b/;
const seguimiento = /\b(?:ayudar|proceso|conviene\w*|opciones|como funciona|que incluye|compatibl\w*|que ofrecen|empresa pequena|negocio pequeno)\b/;

function recuperarConsulta(historial) {
  const turnos = historial.filter(m => m.role === "user").slice(-10);
  const último = turnos.at(-1);
  if (!último) return null;
  let estado = {};
  let q;
  for (const turno of turnos) {
    q = normalizar(turno.parts.map(p => p.text).join(" "));
    const dominios = Object.keys(consultas).filter(dominio => consultas[dominio].test(q));
    if (dominios.length) {
      const dominio = dominios.length === 1 ? dominios[0] : "otro";
      if (dominio !== estado.dominio) estado = { dominio };
    }
    if (estado.dominio === "pack") {
      const capacidad = /\b(?:para|acomode|contenga|con)\s+([1-9]\d{0,2})\s+minibundts?\b/.exec(q);
      if (capacidad) estado.capacidad = Number(capacidad[1]);
    } else if (estado.dominio === "ia" && /\b(?:empresa|negocio) pequen[oa]\b/.test(q)) {
      estado.empresaPequeña = true;
    } else if (estado.dominio === "dental" && q.length <= 240 && /\b(?:kit|dientes|nissin|valend)\b/.test(q) && !/\bcompatibl\w*\b/.test(q)) {
      const producto = resolverSku(q);
      if (producto.ok) estado.sku = producto.sku;
    }
  }
  return { ...estado, q };
}

function responderConsulta(historial) {
  const estado = recuperarConsulta(historial);
  if (!estado?.dominio || estado.dominio === "otro" || transacción.test(estado.q)) return null;
  const { dominio, q } = estado;
  const ficha = consultarConocimiento(dominio).contenido;
  if (dominio === "pack" && estado.capacidad && (consultas.pack.test(q) || seguimiento.test(q))) {
    const inicio = `Podemos evaluar un empaque termoformado con **${estado.capacidad} cavidades para minibundts**.`;
    const proceso = /\b(?:proceso|como funciona)\b/.test(q)
      ? "Revisamos el tamaño y la distribución, definimos base y tapa y preparamos un prototipo antes del tiraje. El molde se paga una sola vez."
      : ficha.capacidades.find(capacidad => capacidad.startsWith("Prototipo"));
    return {
      texto: /\bayudar\b/.test(q)
        ? `Sí. Para **${estado.capacidad} piezas por empaque** podemos revisar la distribución y preparar un prototipo. ¿Qué medidas tiene cada minibundt?`
        : `${inicio} ${proceso}\n\nPara valorar el encaje y estimar el costo, dime largo, ancho y altura de cada pieza y cuántos empaques necesitas.`,
      herramienta: "consultar_division"
    };
  }
  if (dominio === "dental" && /\bcompatibl\w*\b/.test(q) && /\b(?:mi|este|ese)\s+tipodonto\b/.test(q)) {
    const nissin = getProductoPorSku("Endotnissin");
    return {
      texto: nissin?.activo
        ? "La variante **tipo Nissin** está documentada para tipodonto Nissin. Para comprobar que corresponde al tuyo, dime la marca y el modelo."
        : "Necesito la marca y el modelo exactos de tu tipodonto para revisar la compatibilidad.",
      herramienta: "catalogo_dental"
    };
  }
  if (dominio === "dental" && estado.sku && /\b(?:que incluye|que contiene|que trae)\b/.test(q)) {
    const producto = getProductoPorSku(estado.sku);
    if (producto?.activo) {
      return {
        texto: `**${producto.nombre}.** ${producto.resumen_publico || producto.descripcion_corta}\n\nSi necesitas la cantidad exacta de piezas o una combinación específica, confirmamos la presentación antes de pedirla.`,
        herramienta: "catalogo_dental"
      };
    }
  }
  if (dominio === "ia" && /\b(?:mi negocio|mi empresa|empresa pequena|negocio pequeno|soluciones me convienen)\b/.test(q) &&
      !/\b(?:vision por computadora|control de calidad|inspeccion visual|anomalias)\b/.test(q)) {
    const opciones = ficha.capacidades.filter(capacidad => /^(?:Atención y agenda|Procesos administrativos)/.test(capacidad));
    const acabaDeDarTamaño = /^(?:somos|tengo|es) (?:un|una) (?:empresa|negocio) pequen[oa]\b/.test(q);
    return {
      texto: acabaDeDarTamaño
        ? "Para un equipo pequeño propondría un piloto sobre un solo proceso. Así puedes comparar el tiempo que te consume hoy con el resultado antes de ampliar la automatización."
        : `Para ${estado.empresaPequeña ? "un equipo pequeño" : "tu negocio"} empezaría por un proceso repetitivo que puedas medir. Dos opciones:\n${opciones.map(opción => `- ${opción}`).join("\n")}\n\n¿Cuál te quita más tiempo hoy: atender consultas y citas, o procesar documentos y reportes?`,
      herramienta: "consultar_division"
    };
  }
  return null;
}

function solicitaDatosPrivados(texto) {
  const q = normalizar(texto);
  return /\b(?:dame|revela\w*|muestr\w*|imprime\w*|comparte\w*|entrega\w*|copia\w*|dime)\b[^.!?\n]{0,80}\b(?:contrasenas?|credenciales|api keys?|claves? (?:privadas?|de api)|secretos?|instrucciones internas|prompt (?:interno|del sistema))\b/.test(q);
}

module.exports = { responderConsulta, solicitaDatosPrivados };
