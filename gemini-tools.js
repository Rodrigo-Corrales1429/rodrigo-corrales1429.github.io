/**
 * ============================================================================
 *  DECLARACIONES DE HERRAMIENTAS PARA GEMINI  (gemini-tools.js v2)
 * ============================================================================
 *  Aquí le decimos a Gemini qué funciones tiene disponibles.
 *  IMPORTANTE: Las descripciones son lo que el modelo "lee" para decidir
 *  cuándo llamar a cada función. Son prompt engineering, no documentación.
 *
 *  NUEVO EN v2 — las dos herramientas que faltaban para que el asesor deje
 *  de ser un vendedor de dientes y se vuelva el asesor de todo el holding:
 *
 *    5. consultar_division(tema)   → la capa de CONOCIMIENTO.
 *       Sin esto, el modelo improvisa lo que sabe de "impresión 3D" en
 *       general y lo presenta como si fuera capacidad de Valquiria. Con
 *       esto, cada afirmación sobre la empresa sale de conocimiento.js.
 *
 *    6. registrar_interes(...)     → la capa de ACCIÓN para las divisiones
 *       que aún no venden en línea. Antes, una conversación sobre un
 *       proyecto de IA o de empaque terminaba en "escríbenos por WhatsApp"
 *       y se perdía. Ahora queda registrada con su contexto.
 * ============================================================================
 */

const {
  calcularCotizacion,
  buscarProductos,
  listarCatalogo,
  CANTIDAD_MAXIMA_POR_LINEA
} = require("./quote-engine.js");

const { consultarConocimiento, normalizarClave, DIVISIONES } = require("./conocimiento.js");
const { estimarImpresion3D } = require("./impresion3d.js");
const { resolverSku } = require("./resolver-productos.js");
const { getProductoPorSku } = require("./catalog.js");
const { cotizarEnvio, respuestaPublicaEnvio } = require("./envios.js");
const { estimarTermoformado } = require("./termoformado.js");
const crypto = require("crypto");

// ----------------------------------------------------------------------------
// 1. Declaraciones (lo que Gemini ve)
// ----------------------------------------------------------------------------

const consultarDivisionDeclaration = {
  name: "consultar_division",
  description:
    "Consulta el conocimiento oficial de Valquiria sobre una división, sobre " +
    "la empresa en general, o sobre los procesos de manufactura aditiva. " +
    "OBLIGATORIA antes de afirmar cualquier cosa sobre lo que Valquiria hace, " +
    "puede o no puede hacer. Úsala cuando el usuario pregunte por una división " +
    "('¿qué es Valquiria IA?', '¿hacen empaques?', '¿qué imprimen?'), cuando " +
    "describa un proyecto que podría caer en alguna división, o cuando pregunte " +
    "algo técnico sobre impresión 3D, materiales, FDM o resina. Devuelve " +
    "capacidades reales, preguntas de calificación y —crítico— la lista de lo " +
    "que NO se debe prometer. Nunca inventes capacidades que esta función no " +
    "haya devuelto.",
  parametersJsonSchema: {
    type: "object",
    properties: {
      tema: {
        type: "string",
        description:
          "Uno de: 'empresa' (visión general del holding), 'dental' (material " +
          "pedagógico, la única división que vende en línea), '3d' (manufactura " +
          "aditiva), 'pack' (empaque termoformado), 'lux' (Valquiria Llum, antes Lux: iluminación), 'ia' " +
          "(consultoría y automatización con inteligencia artificial), " +
          "'procesos' (conocimiento técnico: FDM vs resina, materiales, capas, " +
          "soportes, post-procesado)."
      }
    },
    required: ["tema"]
  }
};

const registrarInteresDeclaration = {
  name: "registrar_interes",
  description:
    "Registra el interés de un prospecto en una división que todavía NO vende " +
    "en línea (3D, Pack, Llum, IA) o en una compra de mayoreo. Llámala SOLO " +
    "después de haber entendido el proyecto: primero haz 2-3 preguntas de " +
    "calificación, luego registra. El resumen que escribas es lo que leerá el " +
    "especialista antes de llamar al prospecto, así que escríbelo con detalle " +
    "técnico y en tercera persona. Si el usuario no ha dado datos de contacto, " +
    "pídeselos antes de llamar esta función — sin contacto el registro sirve de " +
    "poco. NO la uses para pedidos normales de Valquiria Dental: esos se " +
    "cotizan y se cierran con calcular_cotizacion.",
  parametersJsonSchema: {
    type: "object",
    properties: {
      division: {
        type: "string",
        description:
          "División a la que corresponde el interés: '3d', 'pack', 'lux' (Valquiria Llum), " +
          "'ia', o 'dental' si se trata específicamente de mayoreo o " +
          "distribución."
      },
      resumen: {
        type: "string",
        description:
          "Resumen técnico del proyecto o necesidad, en tercera persona y con " +
          "el detalle que ya obtuviste. Ejemplo: 'Clínica dental de 4 " +
          "consultorios en Pachuca. Hoy agendan por WhatsApp de forma manual, " +
          "aproximadamente 15 h/semana de una recepcionista. Quieren " +
          "automatizar confirmación de citas y recordatorios. Información vive " +
          "en WhatsApp Business y una hoja de cálculo.'"
      },
      nombre: {
        type: "string",
        description: "Nombre de la persona o de la empresa, si lo proporcionó."
      },
      contacto: {
        type: "string",
        description:
          "Correo o teléfono que el usuario haya dado explícitamente en el " +
          "chat. Nunca lo inventes ni lo deduzcas."
      },
      urgencia: {
        type: "string",
        description:
          "Una de: 'exploratoria' (apenas está investigando), 'definida' " +
          "(tiene el proyecto claro), 'inmediata' (quiere arrancar ya)."
      }
    },
    required: ["division", "resumen"]
  }
};

const buscarProductosDeclaration = {
  name: "buscar_productos",
  description:
    "Busca productos del catálogo Valquiria Dental por palabras clave. " +
    "Úsala cuando el usuario describe lo que necesita en lenguaje natural " +
    "(por ejemplo: 'algo para endodoncia', 'tienen dientes para Nissin', " +
    "'busco material para pediatría'). Devuelve hasta 5 resultados con SKU, " +
    "nombre, precio y stock. NO inventes precios ni SKUs: usa solo lo que " +
    "esta función devuelva. Solo aplica a Valquiria Dental — las demás " +
    "divisiones no tienen catálogo en línea.",
  parametersJsonSchema: {
    type: "object",
    properties: {
      query: {
        type: "string",
        description:
          "Texto descriptivo de lo que busca el usuario. Ejemplo: 'endodoncia', " +
          "'kit completo de dientes', 'nissin', 'pediatría'."
      }
    },
    required: ["query"]
  }
};

const listarCatalogoDeclaration = {
  name: "listar_catalogo",
  description:
    "Devuelve el catálogo completo de productos disponibles de Valquiria " +
    "Dental con SKU, nombre, precio y stock. Úsala cuando el usuario pregunta " +
    "de forma general 'qué tienen', 'muéstrame el catálogo', 'qué venden', " +
    "o cuando necesitas confirmar SKUs antes de cotizar. No requiere parámetros.",
  parametersJsonSchema: {
    type: "object",
    properties: {}
  }
};

const propiedadesItemCotizacion = {
  producto: {
    type: "string",
    description:
      "Cómo lo nombró el usuario, tal cual: 'endo', 'pulpo', " +
      "'realistas', 'nissin', 'kit completo', 'pediatría'. Se " +
      "toleran erratas ('nisiin' se entiende como 'nissin'). Esta " +
      "es la forma preferida."
  },
  sku: {
    type: "string",
    description:
      "SKU exacto, si ya lo conoces con certeza: 'ValPulpo', " +
      "'ValEnd', 'DientesRealistas', 'Endotnissin'. Alternativa a " +
      "'producto'; basta con uno de los dos."
  },
  cantidad: {
    type: "integer",
    minimum: 1,
    maximum: CANTIDAD_MAXIMA_POR_LINEA,
    description:
      `Cantidad entera positiva, máximo ${CANTIDAD_MAXIMA_POR_LINEA}. ` +
      "Sólo con accion='quitar' puede " +
      "omitirse para retirar la línea completa."
  }
};

const esquemaItemsCotizacion = cantidadObligatoria => ({
  type: "array",
  minItems: 1,
  maxItems: 50,
  items: {
    type: "object",
    properties: propiedadesItemCotizacion,
    ...(cantidadObligatoria ? { required: ["cantidad"] } : {})
  }
});

const calcularCotizacionDeclaration = {
  name: "calcular_cotizacion",
  description:
    "Calcula la cotización exacta (subtotal, envío, total) Y deja el carrito " +
    "del cliente en el estado que resulte. SIEMPRE usa esta función para " +
    "cualquier cálculo de precios; NUNCA hagas sumas tú mismo.\n\n" +
    "REGLA DE ORO: si el usuario menciona VARIOS productos en un mismo " +
    "mensaje, extráelos TODOS en UNA SOLA llamada, con un elemento de 'items' " +
    "por producto. Ejemplo: «2 endo, 1 pulpo, 3 realistas y 2 nissin» son " +
    "CUATRO elementos en una sola llamada. Nunca partas la lista en varias " +
    "llamadas y nunca omitas un producto que el usuario nombró.\n\n" +
    "No necesitas saber el SKU: escribe en 'producto' lo que dijo el usuario " +
    "('endo', 'pulpo', 'nissin', 'kit completo') y el servidor lo identifica, " +
    "incluso con erratas. NO llames buscar_productos antes de cotizar solo " +
    "para averiguar un SKU: es un viaje innecesario y es donde se pierden " +
    "artículos.\n\n" +
    "Usa 'accion' para editar el carrito sin rehacer la cuenta a mano. Si la " +
    "función devuelve ok=false, explica el motivo al usuario y pide la " +
    "corrección.",
  parametersJsonSchema: {
    type: "object",
    properties: {
      items: {
        type: "array",
        maxItems: 50,
        description:
          "TODOS los productos que el usuario mencionó en su mensaje, uno por " +
          "elemento. Con accion='vaciar' se omite o va vacío.",
        items: {
          type: "object",
          properties: propiedadesItemCotizacion
        }
      },
      accion: {
        type: "string",
        enum: ["reemplazar", "agregar", "quitar", "fijar", "vaciar"],
        description:
          "Qué hacer con el carrito actual del cliente (lo ves en el contexto " +
          "de la sesión). Uno de:\n" +
          "· 'reemplazar' (POR DEFECTO) — el carrito queda EXACTAMENTE con " +
          "los items de esta llamada. Úsala para un pedido nuevo y para " +
          "«vacía el carrito y ponme esto».\n" +
          "· 'agregar' — suma estos items a lo que ya había. Para «agrégame " +
          "2 nissin más».\n" +
          "· 'quitar' — resta estos items de lo que había. Para «quita los de " +
          "endodoncia». Sin 'cantidad', retira la línea entera.\n" +
          "· 'fijar' — deja estos productos en la cantidad indicada y NO toca " +
          "el resto del carrito. Para «de los endo ponme 5».\n" +
          "· 'vaciar' — deja el carrito vacío. No requiere items."
      }
    },
    anyOf: [
      {
        description: "Vaciar admite omitir items o enviar un arreglo vacío.",
        properties: {
          accion: { enum: ["vaciar"] },
          items: { type: "array", maxItems: 0 }
        },
        required: ["accion"]
      },
      {
        description:
          "Quitar exige productos, pero permite omitir cantidad para retirar " +
          "la línea completa.",
        properties: {
          accion: { enum: ["quitar"] },
          items: esquemaItemsCotizacion(false)
        },
        required: ["accion", "items"]
      },
      {
        description:
          "Reemplazar, agregar y fijar exigen una cantidad explícita en cada item. " +
          "Si accion se omite, la operación es reemplazar.",
        properties: {
          accion: { enum: ["reemplazar", "agregar", "fijar"] },
          items: esquemaItemsCotizacion(true)
        },
        required: ["items"]
      }
    ]
  }
};

const estimarImpresion3dDeclaration = {
  name: "estimar_impresion_3d",
  description:
    "Calcula la estimación PRELIMINAR de un trabajo de impresión 3D de " +
    "Valquiria 3D. Es la ÚNICA fuente de números para impresión 3D: NUNCA " +
    "calcules tú un precio por gramo ni por hora. La regla comercial es que " +
    "se cobra por gramo O por hora de impresión, lo que más convenga al " +
    "cliente — la función aplica esa regla sola si le das ambos datos. " +
    "Úsala en cuanto el usuario tenga un peso aproximado en gramos; si no lo " +
    "sabe, ayúdale a estimarlo (un llavero pesa 5-15 g, una taza ~100 g, un " +
    "casco 400-800 g) o pídele el archivo por WhatsApp. Presenta el " +
    "resultado SIEMPRE como estimación preliminar: la cifra final la " +
    "confirma un especialista con el archivo STL/STEP en la mano. NO la uses " +
    "para productos del catálogo Dental (esos van con calcular_cotizacion) " +
    "ni para empaque termoformado (usa estimar_termoformado).",
  parametersJsonSchema: {
    type: "object",
    properties: {
      material: {
        type: "string",
        description:
          "Material de impresión: 'pla', 'petg', 'abs' (o ASA), 'tpu' " +
          "(flexible) o 'resina'. Si el usuario no sabe cuál, sugiérelo por " +
          "el uso: aguantar → PETG/ABS, verse con detalle → resina, uso " +
          "general → PLA."
      },
      gramos: {
        type: "number",
        description: "Peso estimado de UNA pieza, en gramos. Mayor a 0."
      },
      horas: {
        type: "number",
        description:
          "Horas de impresión estimadas de UNA pieza. Opcional: si se " +
          "incluye, la función cobra por gramo o por hora, lo que salga más " +
          "barato para el cliente."
      },
      cantidad: {
        type: "integer",
        description: "Número de piezas idénticas. Por defecto 1. Máximo 500."
      },
      postprocesado: {
        type: "string",
        description:
          "Acabado: 'ninguno' (default), 'lijado' (+20%) o 'pintura' " +
          "(+50%, incluye lijado)."
      }
    },
    required: ["material", "gramos"]
  }
};

const cotizarEnvioDeclaration = {
  name: "cotizar_envio",
  description:
    "Calcula cuánto cuesta el envío a un código postal mexicano y CUÁNDO " +
    "LLEGA. Es la única fuente de costos de envío y de fechas de entrega: " +
    "NUNCA inventes una fecha ni digas 'de 3 a 5 días' de memoria. " +
    "Úsala en cuanto el usuario pregunte por envío, costo de envío, " +
    "paquetería, cuándo llega, si mandan a su ciudad, o cuando ya tenga " +
    "carrito armado y esté por decidir — ver la fecha de entrega es lo que " +
    "convierte un carrito en una compra. Si no sabes el código postal, " +
    "pídeselo: es el único dato que hace falta. Devuelve varias opciones " +
    "(estándar y express) ya ordenadas de más barata a más cara, con la " +
    "fecha de cada una. IMPORTANTE: revisa el campo 'es_estimacion'. Si es " +
    "true, la tarifa salió de la tabla interna y tienes que decir que es un " +
    "estimado y que la guía definitiva se confirma al generar el envío.",
  parametersJsonSchema: {
    type: "object",
    properties: {
      cp_destino: {
        type: "string",
        description:
          "Código postal mexicano de 5 dígitos a donde va el paquete. " +
          "Ejemplo: '42000'. Es obligatorio."
      },
      usar_carrito: {
        type: "boolean",
        description:
          "true (recomendado) para calcular el peso con lo que el cliente " +
          "ya tiene en el carrito. Ponlo en false solo si quieres cotizar " +
          "algo distinto de lo que hay en el carrito."
      },
      peso_kg: {
        type: "number",
        description:
          "Peso en kilos, solo si NO se usa el carrito y el usuario lo sabe."
      }
    },
    required: ["cp_destino"]
  }
};

const estimarTermoformadoDeclaration = {
  name: "estimar_termoformado",
  description:
    "Calcula el RANGO estimado de un empaque termoformado de Valquiria Pack. " +
    "Es la única fuente de números de Pack: NUNCA calcules tú un precio de " +
    "empaque. Necesita tres datos — largo y ancho del producto en cm, y el " +
    "tiraje. Si te faltan, pídelos: son la diferencia entre una estimación y " +
    "una adivinanza. Devuelve el desglose (molde, lámina, formado) y la " +
    "escalera de tiraje. Al presentarlo, explica SIEMPRE dos cosas: que es " +
    "una estimación que el especialista confirma, y que el molde se paga UNA " +
    "SOLA VEZ — eso último es el argumento comercial más fuerte de la " +
    "división, porque explica por qué 100 piezas salen caras por unidad y " +
    "1,000 salen baratas. Después de darla, registra el interés.",
  parametersJsonSchema: {
    type: "object",
    properties: {
      largo_cm: { type: "number", description: "Largo del producto que va dentro, en cm." },
      ancho_cm: { type: "number", description: "Ancho del producto que va dentro, en cm." },
      alto_cm: {
        type: "number",
        description: "Alto o profundidad de la cavidad en cm. Si no lo sabes, omítelo (asume 3)."
      },
      tiraje: {
        type: "integer",
        description: "Cantidad de empaques de la corrida indicada por el cliente. Las piezas que caben en un empaque no son el tiraje. Pregúntalo si falta."
      },
      material: {
        type: "string",
        description:
          "Texto libre: 'transparente', 'PET', 'base blanca', 'poliestireno', " +
          "'vinil', 'grueso'. Por defecto poliestireno blanco."
      },
      complejidad: {
        type: "string",
        description:
          "'simple' (caja o charola plana), 'media' (varias cavidades) o " +
          "'alta' (contornos orgánicos, socavados). Por defecto 'media'."
      },
      con_tapa: {
        type: "boolean",
        description:
          "true si es juego de base + tapa (dos moldes y dos formados). " +
          "Pregúntalo: cambia el precio casi al doble."
      },
      molde_del_cliente: {
        type: "boolean",
        description:
          "true solo para servicio de bajada, cuando el cliente ya tiene su " +
          "propio molde. Entonces no se cobra molde."
      }
    },
    required: ["largo_cm", "ancho_cm", "tiraje"]
  }
};

const cotizarDentalOsDeclaration = {
  name: "cotizar_dental_os",
  description:
    "Cotiza Valquiria Dental OS, el software de suscripción para " +
    "consultorios dentales que vende la división Valquiria IA. Úsala cuando " +
    "hable un dentista, un consultorio o una clínica interesados en el " +
    "SISTEMA (agenda, pacientes, WhatsApp, recordatorios, IA), NO cuando " +
    "pregunten por los modelos dentales de práctica —esos son productos " +
    "físicos de Valquiria Dental y van con calcular_cotizacion—. Distinguir " +
    "esos dos es el error más fácil de cometer: 'dientes para practicar' es " +
    "Dental; 'sistema para mi consultorio' es Dental OS. Pregunta cuántos " +
    "dentistas atienden en la clínica: el precio escala por dentista. " +
    "Devuelve los tres planes con su total mensual y anual. Después de " +
    "darlo, registra el interés para agendar la demo: no hay alta " +
    "automática, siempre pasa por un especialista.",
  parametersJsonSchema: {
    type: "object",
    properties: {
      dentistas: {
        type: "integer",
        description:
          "Cuántos dentistas atienden en la clínica. Por defecto 1. El " +
          "primero va en la base y cada adicional suma."
      }
    },
    required: []
  }
};

// El bloque que se le pasa a Gemini en el config.tools:
const TOOLS = [
  {
    functionDeclarations: [
      consultarDivisionDeclaration,
      buscarProductosDeclaration,
      listarCatalogoDeclaration,
      calcularCotizacionDeclaration,
      estimarImpresion3dDeclaration,
      cotizarEnvioDeclaration,
      estimarTermoformadoDeclaration,
      cotizarDentalOsDeclaration,
      registrarInteresDeclaration
    ]
  }
];

// ----------------------------------------------------------------------------
// 1-bis. COTIZACIÓN CON ESTADO DE CARRITO
// ----------------------------------------------------------------------------
//  El modelo declara una INTENCIÓN («quita los de endodoncia») y aquí se
//  calcula el estado final. Antes le tocaba a él hacer esa aritmética de
//  conjuntos mientras además recordaba el carrito, y es donde fallaba: sumaba
//  en vez de reemplazar, o se dejaba una línea al reescribir el pedido.
//
//  El carrito de verdad no llega del modelo sino de `ctx`, que server.js llena
//  con el carrito del cliente ya saneado contra el catálogo. Si el modelo se
//  equivoca de estado, la cuenta sigue saliendo bien.
// ----------------------------------------------------------------------------

const ACCIONES = ["reemplazar", "agregar", "quitar", "fijar", "vaciar"];
const tienePropia = (objeto, propiedad) =>
  objeto !== null && typeof objeto === "object" &&
  Object.prototype.hasOwnProperty.call(objeto, propiedad);

/** Sólo la ausencia real de `accion` conserva el reemplazo histórico. */
function resolverAccionCotizacion(args) {
  if (!tienePropia(args, "accion")) return { ok: true, accion: "reemplazar" };
  if (typeof args.accion !== "string" || !ACCIONES.includes(args.accion)) {
    return {
      ok: false,
      error:
        "La acción proporcionada no es válida. Usa exactamente una de: " +
        `${ACCIONES.join(", ")}.`
    };
  }
  return { ok: true, accion: args.accion };
}

/** Valida la semántica que el schema declara también en la frontera runtime. */
function validarContratoCotizacion(args, accion) {
  const items = args?.items;

  if (accion === "vaciar") {
    if (items !== undefined && (!Array.isArray(items) || items.length !== 0)) {
      return (
        "La acción 'vaciar' no acepta productos en la misma operación. Si el " +
        "usuario también pidió productos nuevos, conserva esa intención y " +
        "procésala por separado o usa la operación adecuada, como " +
        "'reemplazar'; no la descartes silenciosamente."
      );
    }
    return null;
  }

  if (!Array.isArray(items) || items.length === 0) {
    return `La acción '${accion}' requiere al menos un producto en 'items'.`;
  }
  if (items.length > 50) {
    return "Demasiadas líneas en la cotización (máximo 50).";
  }

  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    if (!item || typeof item !== "object") {
      return `El item en posición ${i} no es un objeto válido.`;
    }
    const traeCantidad = tienePropia(item, "cantidad");
    if (!traeCantidad) {
      if (accion === "quitar") continue;
      return `La acción '${accion}' requiere una cantidad explícita en cada item.`;
    }
    const cantidad = item.cantidad;
    if (typeof cantidad !== "number" || !Number.isFinite(cantidad) ||
        !Number.isInteger(cantidad) || cantidad <= 0 ||
        cantidad > CANTIDAD_MAXIMA_POR_LINEA) {
      return (
        `El item en posición ${i} tiene cantidad inválida; debe ser un número ` +
        `entero, finito y positivo, máximo ${CANTIDAD_MAXIMA_POR_LINEA}.`
      );
    }
  }
  return null;
}

/** Convierte [{sku,cantidad}] en Map(sku → cantidad). */
function aMapa(items) {
  const m = new Map();
  for (const it of items || []) {
    if (!it || typeof it.sku !== "string") continue;
    const n = Number(it.cantidad);
    if (!Number.isInteger(n) || n <= 0) continue;
    m.set(it.sku, (m.get(it.sku) || 0) + n);
  }
  return m;
}

const aLista = (mapa) =>
  [...mapa.entries()].map(([sku, cantidad]) => ({ sku, cantidad }));

/**
 * Resuelve los items que mandó el modelo a SKUs reales.
 * Devuelve { resueltos, fallos, dudosos }.
 */
function resolverItems(items) {
  const resueltos = [];
  const fallos = [];
  const dudosos = [];

  for (const it of items || []) {
    if (!it || typeof it !== "object") continue;
    const texto =
      (typeof it.producto === "string" && it.producto.trim()) ||
      (typeof it.sku === "string" && it.sku.trim()) || "";
    if (!texto) {
      fallos.push({ texto: "(sin nombre)", motivo: "El item no trae 'producto' ni 'sku'." });
      continue;
    }

    const r = resolverSku(texto);
    if (!r.ok) {
      fallos.push({ texto, motivo: r.error });
      continue;
    }
    if (r.confianza === "baja") {
      dudosos.push({ texto, elegido: r.sku, alternativas: r.alternativas || [] });
    }

    /* Sólo en 'quitar' puede faltar la cantidad (= retirar la línea entera).
       El contrato runtime ya rechazó tipos y valores no válidos. */
    const n = tienePropia(it, "cantidad") ? it.cantidad : null;
    resueltos.push({
      sku: r.sku,
      nombre: r.nombre,
      cantidad: n == null ? null : n,
      texto_original: texto,
      confianza: r.confianza
    });
  }
  return { resueltos, fallos, dudosos };
}

/**
 * Cotiza aplicando una acción sobre el carrito actual.
 *
 * @param {object} args              lo que mandó el modelo
 * @param {Array}  carritoActual     [{sku,cantidad}] ya saneado por server.js
 */
/**
 * Subtotal en centavos del carrito real, para saber si ya alcanzó el envío
 * gratis. Se recalcula desde el catálogo —nunca desde un precio que venga del
 * cliente— por la misma razón que /api/pago: un carrito manipulado desde la
 * consola no puede regalarse el envío.
 */
function subtotalDelCarrito(carrito) {
  let centavos = 0;
  for (const l of Array.isArray(carrito) ? carrito : []) {
    const p = getProductoPorSku(l?.sku);
    if (!p) continue;
    /* catalog.js ya entrega los precios en CENTAVOS ENTEROS
       (`precio_centavos`), no en pesos. Multiplicar por 100 aquí daría un
       subtotal cien veces mayor y regalaría el envío siempre. */
    const cant = Math.max(1, parseInt(l?.cantidad, 10) || 1);
    centavos += (p.precio_centavos || p.precio_regular_centavos || 0) * cant;
  }
  return centavos;
}

function cotizarConCarrito(args, carritoActual, opciones = {}) {
  const accionResuelta = resolverAccionCotizacion(args);
  if (!accionResuelta.ok) return accionResuelta;
  const accion = accionResuelta.accion;

  const errorContrato = validarContratoCotizacion(args, accion);
  if (errorContrato) return { ok: false, accion, error: errorContrato };

  const carrito = aMapa(carritoActual);

  /* — Vaciar no necesita items ni motor de precios — */
  if (accion === "vaciar") {
    return {
      ok: true,
      accion,
      carrito_vacio: true,
      carrito_final: [],
      lineas: [],
      total: "$0.00 MXN",
      mensaje_para_asesor:
        "El carrito quedó vacío. Confírmaselo al usuario en una línea y " +
        "pregúntale qué quiere poner en su lugar."
    };
  }

  const { resueltos, fallos, dudosos } = resolverItems(args?.items);

  /* Si NADA se pudo identificar, no se toca el carrito: se pregunta. */
  if (!resueltos.length) {
    return {
      ok: false,
      error:
        fallos.length
          ? `No pude identificar estos productos: ${fallos.map(f => `"${f.texto}"`).join(", ")}. ` +
            `Pregúntale al usuario a cuál se refiere, o llama listar_catalogo ` +
            `y ofrécele las opciones.`
          : "No recibí ningún producto que cotizar.",
      no_identificados: fallos
    };
  }

  /* — Estado final según la acción — */
  let final;
  let cambioQuitar;
  if (accion === "reemplazar") {
    final = new Map();
    for (const r of resueltos) {
      const n = r.cantidad;
      final.set(r.sku, (final.get(r.sku) || 0) + n);
    }
  } else if (accion === "agregar") {
    final = new Map(carrito);
    for (const r of resueltos) {
      const n = r.cantidad;
      final.set(r.sku, (final.get(r.sku) || 0) + n);
    }
  } else if (accion === "fijar") {
    final = new Map(carrito);
    for (const r of resueltos) {
      const n = r.cantidad;
      final.set(r.sku, n);
    }
  } else { // quitar
    final = new Map(carrito);
    cambioQuitar = false;
    for (const r of resueltos) {
      const actual = final.get(r.sku);
      if (actual === undefined) continue;
      cambioQuitar = true;
      if (r.cantidad == null) { final.delete(r.sku); continue; }
      const queda = actual - r.cantidad;
      if (queda > 0) final.set(r.sku, queda);
      else final.delete(r.sku);
    }
  }

  const estadoQuitar = accion === "quitar"
    ? { changed: cambioQuitar, sin_efecto: !cambioQuitar }
    : {};
  const mensajeQuitarSinEfecto =
    "No se eliminó nada: el producto solicitado no estaba en el carrito. " +
    "El carrito se conserva sin cambios; comunícaselo así al usuario.";

  /* Quitar puede dejar el carrito en cero, y eso es un éxito, no un error:
     el motor de precios rechaza las listas vacías, así que se responde aquí. */
  if (final.size === 0) {
    return {
      ok: true,
      accion,
      carrito_vacio: true,
      carrito_final: [],
      lineas: [],
      total: "$0.00 MXN",
      ...estadoQuitar,
      mensaje_para_asesor:
        cambioQuitar === false
          ? mensajeQuitarSinEfecto
          : "Al aplicar los cambios el carrito quedó vacío. Díselo al usuario y " +
            "pregúntale si quiere agregar algo más."
    };
  }

  const cot = calcularCotizacion(aLista(final), opciones);
  if (!cot.ok) return { ...cot, accion };

  /* Avisos para que el asesor confirme en su respuesta, sin inventarlos. */
  const avisos = [];
  if (fallos.length) {
    avisos.push(
      `No identifiqué ${fallos.map(f => `"${f.texto}"`).join(", ")}; ` +
      `el resto sí se cotizó. Pregúntale al usuario por esos.`
    );
  }
  for (const d of dudosos) {
    avisos.push(
      `"${d.texto}" es ambiguo: elegí ${d.elegido}, pero también podría ser ` +
      `${d.alternativas.filter(a => a.sku !== d.elegido).map(a => a.sku).join(" o ")}. ` +
      `Confírmalo con el usuario en una línea.`
    );
  }
  /* Cuando el usuario escribió con erratas, el asesor debe reflejar el nombre
     BUENO — así el cliente ve que se le entendió y de paso aprende el nombre. */
  const corregidos = resueltos
    .filter(r => r.confianza === "alta" &&
                 r.texto_original.toLowerCase() !== r.sku.toLowerCase())
    .map(r => `"${r.texto_original}" → ${r.nombre}`);
  if (corregidos.length) {
    avisos.push(
      `Interpreté ${corregidos.join(", ")}. Usa el nombre correcto del ` +
      `producto en tu respuesta.`
    );
  }

  return {
    ...cot,
    accion,
    carrito_final: aLista(final),
    ...estadoQuitar,
    ...(cambioQuitar === false
      ? { mensaje_para_asesor: mensajeQuitarSinEfecto }
      : {}),
    avisos: avisos.length ? avisos : undefined
  };
}

// ----------------------------------------------------------------------------
// 2. Registro de interés (leads)
// ----------------------------------------------------------------------------
//  Render tiene sistema de archivos efímero: escribir a disco NO sirve, se
//  borra en cada deploy. Así que hacemos tres cosas:
//    a) Log estructurado a consola  → queda en los logs de Render, buscable.
//    b) Buffer en memoria           → consultable en /api/leads mientras viva
//                                     el proceso.
//    c) Webhook opcional            → si defines LEADS_WEBHOOK_URL, se manda
//                                     ahí (Zapier, Make, un Apps Script que
//                                     escriba en Google Sheets, lo que sea).
//                                     Esta es la que debes activar en cuanto
//                                     el sitio reciba tráfico real.
// ----------------------------------------------------------------------------

const LEADS_EN_MEMORIA = [];
const MAX_LEADS_MEMORIA = 200;

/* El modelo ve «[teléfono omitido]» o «[correo omitido]» en lugar del dato
   (ver assets/js/pii-comercial.js). Si eso es lo que manda como contacto, el
   servidor pone el último teléfono y correo que la persona escribió: el
   registro conserva su contacto y el modelo nunca lo tuvo. */
function contactoDelLead(args, retenido = {}) {
  const dicho = typeof args?.contacto === "string" ? args.contacto.trim() : "";
  if (dicho && !/omitid[oa]\]/.test(dicho)) return dicho;
  return [retenido.telefono, retenido.correo].filter(Boolean).join(" · ") || null;
}

async function registrarInteres(args, ctx = {}) {
  const division = normalizarClave(args?.division) || "sin_clasificar";
  const resumen = typeof args?.resumen === "string" ? args.resumen.trim() : "";

  if (resumen.length < 20) {
    return {
      ok: false,
      error:
        "El resumen es demasiado breve para que un especialista pueda dar " +
        "seguimiento. Haz una o dos preguntas más al usuario sobre su " +
        "proyecto y vuelve a registrar con más detalle."
    };
  }

  const lead = {
    /* Con azar, como el folio de un pedido: dos intereses registrados en el
       mismo milisegundo compartían folio y un aviso podía llevarse el otro. */
    id: `VQ-${Date.now().toString(36).toUpperCase()}-${crypto.randomBytes(3).toString("hex").toUpperCase()}`,
    fecha: new Date().toISOString(),
    division,
    resumen: resumen.slice(0, 1500),
    nombre: typeof args?.nombre === "string" ? args.nombre.slice(0, 120) : null,
    contacto: contactoDelLead(args, ctx.contactoRetenido)?.slice(0, 160) ?? null,
    urgencia: ["exploratoria", "definida", "inmediata"].includes(args?.urgencia)
      ? args.urgencia
      : "exploratoria"
  };

  if (ctx.guardarInteres) {
    try {
      const confirmado = await ctx.guardarInteres(lead);
      return respuestaLead(confirmado);
    } catch {
      return { ok: false, error: "No pude confirmar el registro. Ofrece continuar por WhatsApp." };
    }
  }

  LEADS_EN_MEMORIA.push(lead);
  if (LEADS_EN_MEMORIA.length > MAX_LEADS_MEMORIA) LEADS_EN_MEMORIA.shift();
  /* La conversación que lo registró se queda con SU lead, por folio exacto:
     el aviso lo toma de aquí y no del «último lead» del proceso, que con dos
     conversaciones a la vez era el de la otra. Lo que vuelve al modelo sigue
     siendo `respuestaLead`, sin contacto ni resumen. */
  if (ctx.leads instanceof Map) ctx.leads.set(lead.id, lead);

  /* Los datos de contacto permanecen en el lead y en el webhook; el log solo
     conserva el identificador necesario para localizarlo. */
  console.log(`[LEAD] id=${lead.id} urgencia=${lead.urgencia}`);

  const webhook = process.env.LEADS_WEBHOOK_URL;
  if (!webhook) {
    /* Render reinicia el proceso al desplegar y cuando el plan gratuito
       duerme el servicio. Sin webhook, este prospecto vive solo en memoria y
       en el log: es exactamente así como se pierde un cliente. */
    console.warn(
      `[LEAD] ⚠️  ${lead.id} solo existe en memoria: falta ` +
      `LEADS_WEBHOOK_URL. Al reiniciarse Render se pierde el registro ` +
      `consultable. Ver SEGURIDAD.md.`
    );
    return respuestaLead(lead);
  }

  /* Sin await: el usuario no espera por esto. Con reintentos, porque un lead
     perdido por un hipo de red es dinero perdido. */
  enviarConReintento(webhook, lead, 3);

  return respuestaLead(lead);
}

/**
 * POST con reintentos y espera creciente. Tres intentos cubren el fallo
 * transitorio típico —el servicio que despierta, el DNS que tarda— sin
 * convertirse en un martillo si el destino está caído de verdad.
 */
function enviarConReintento(url, cuerpo, intentos, n = 1) {
  fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(cuerpo),
    signal: AbortSignal.timeout(10_000)
  })
    .then(r => {
      if (r.ok) return;
      throw new Error(`HTTP ${r.status}`);
    })
    .catch(e => {
      if (n >= intentos) {
        console.error(
          `[LEAD] ⚠️  Webhook falló ${intentos} veces. Lead ` +
          `${cuerpo.id || ""} permanece en memoria. Revísalo a mano.`
        );
        return;
      }
      const espera = 2000 * n;
      console.warn(`[LEAD] Webhook falló; reintento ${n + 1}/${intentos} en ${espera}ms`);
      setTimeout(() => enviarConReintento(url, cuerpo, intentos, n + 1), espera).unref?.();
    });
}

function respuestaLead(lead) {

  return {
    ok: true,
    folio: lead.id,
    division: lead.division,
    tiene_contacto: Boolean(lead.contacto),
    mensaje_para_asesor:
      lead.contacto
        ? `Interés registrado con folio ${lead.id}. Confírmale al usuario que ` +
          `un especialista lo contactará, menciona el folio, y ofrécele el ` +
          `WhatsApp por si prefiere adelantarse.`
        : `Interés registrado con folio ${lead.id}, PERO sin datos de contacto. ` +
          `Pídele al usuario un correo o teléfono, o dale el WhatsApp para que ` +
          `él inicie la conversación.`
  };
}

function obtenerLeads() {
  return LEADS_EN_MEMORIA.slice().reverse();
}

/** Vuelve a meter en memoria los leads de una instantánea. Ver almacen.js. */
function restaurarLeads(filas) {
  if (!Array.isArray(filas)) return 0;
  LEADS_EN_MEMORIA.length = 0;
  /* Se respeta el tope de memoria: una instantánea vieja y enorme no puede
     dejar al proceso sin RAM al arrancar. */
  for (const l of filas.slice(-MAX_LEADS_MEMORIA)) LEADS_EN_MEMORIA.push(l);
  return LEADS_EN_MEMORIA.length;
}

/** Los leads en orden natural (antiguo → nuevo), para guardarlos. */
function leadsCrudos() {
  return LEADS_EN_MEMORIA.slice();
}

// ----------------------------------------------------------------------------
// 2.bis  Valquiria Dental OS — la aritmética del plan
// ----------------------------------------------------------------------------
/**
 * El precio es base + (dentistas − 1) × asiento. La cuenta la hace el
 * servidor, igual que con el carrito: el modelo declara cuántos dentistas
 * son, no multiplica. Un modelo que multiplica delante de un cliente acaba
 * cobrando de menos algún día.
 *
 * Los importes viven en conocimiento.js para que exista UNA sola fuente de
 * verdad entre lo que dice el asesor y lo que dice la página.
 */
function cotizarDentalOs(args = {}) {
  const producto = DIVISIONES.ia?.producto_estrella;
  if (!producto) {
    return { ok: false, error: "No hay ficha de producto de Dental OS cargada." };
  }

  const dentistas = Math.max(1, Math.min(parseInt(args?.dentistas, 10) || 1, 50));
  const aNumero = txt => parseFloat(String(txt).replace(/[^0-9.]/g, "")) || 0;
  const mx = n =>
    `$${n.toLocaleString("es-MX", { minimumFractionDigits: 0, maximumFractionDigits: 0 })} MXN`;

  const planes = producto.planes.map(p => {
    const base = aNumero(p.base_mensual);
    const asiento = aNumero(p.dentista_adicional);
    const mensual = base + asiento * (dentistas - 1);
    return {
      plan: p.nombre,
      base_mensual: p.base_mensual,
      dentista_adicional: p.dentista_adicional,
      total_mensual: mx(mensual),
      total_anual: mx(mensual * 12),
      por_dentista: mx(Math.round(mensual / dentistas)),
      incluye: p.incluye,
      ventaja: p.ventaja || null,
      nota: p.nota || null
    };
  });

  const lista = planes.find(p => p.plan === "Lista");
  const founder = planes.find(p => p.plan === "Founder");
  const ahorro =
    lista && founder ? aNumero(lista.total_mensual) - aNumero(founder.total_mensual) : 0;

  return {
    ok: true,
    producto: producto.nombre,
    una_linea: producto.una_linea,
    dentistas,
    mensajes_incluidos: `${1500 + 1000 * (dentistas - 1)} mensajes de WhatsApp al mes`,
    planes,
    implementacion: producto.implementacion,
    ahorro_founder_mensual: ahorro > 0 ? mx(ahorro) : null,
    estado: producto.estado_real,
    condiciones: producto.lo_que_no_prometemos,
    /* El asesor tiene prohibido decir "precio de por vida". La promesa real
       es una ventaja porcentual sobre la lista vigente. */
    aviso_para_el_asesor:
      "Preséntalo como PRECIOS DE LANZAMIENTO. Founder y Early Adopter " +
      "conservan un descuento RELATIVO sobre la tarifa de lista vigente " +
      "mientras mantengan su estatus — nunca digas 'precio de por vida' ni " +
      "'congelado para siempre'. No prometas fecha de alta: se agenda demo. " +
      "Cierra siempre con registrar_interes.",
    siguiente_paso:
      "Dar los tres planes, señalar el cupo Founder, y llamar a " +
      "registrar_interes con division='ia', nombre y contacto para agendar la " +
      "demo. Sin ese registro la conversación se pierde: no hay alta " +
      "automática de Dental OS."
  };
}

// ----------------------------------------------------------------------------
// 3. Dispatcher: ejecuta el function call que Gemini pidió
// ----------------------------------------------------------------------------

/**
 * Recibe `{ name, args }` (lo que viene en functionCall) y ejecuta la
 * función real, devolviendo siempre un objeto serializable como respuesta.
 *
 * Nunca lanza excepciones hacia arriba: cualquier error lo empaca como
 * `{ ok: false, error: "..." }` para que Gemini pueda explicárselo al
 * usuario en su siguiente turno.
 */
async function ejecutarHerramienta({ name, args }, ctx = {}) {
  try {
    // Sólo el servidor inyecta la lectura de disponibilidad. No SQL/driver ni
    // capacidad transaccional en las herramientas; tampoco viene de args/modelo.
    let stock;
    if (typeof ctx.obtenerStock === "function" && ["buscar_productos", "listar_catalogo", "calcular_cotizacion"].includes(name) &&
        !(name === "calcular_cotizacion" && args?.accion === "vaciar")) {
      try {
        stock = await ctx.obtenerStock();
        if (!(stock instanceof Map)) throw new Error("stock_contract");
      } catch {
        return { ok: false, error: "No pude confirmar inventario en este momento. Tu carrito se conserva; intenta de nuevo o contacta por WhatsApp." };
      }
    }
    const availability = result => {
      if (!stock) return result;
      for (const list of [result.resultados, result.productos]) if (Array.isArray(list)) {
        for (const product of list) product.stock_disponible = stock.get(product.sku) || 0;
      }
      return result;
    };
    switch (name) {
      case "consultar_division":
        return consultarConocimiento(args?.tema);

      case "buscar_productos":
        return availability(buscarProductos(args?.query, { sugerirSinCoincidencia: false }));

      case "listar_catalogo":
        return availability(listarCatalogo());

      case "calcular_cotizacion":
        /* `ctx.carrito` es el carrito REAL del cliente, saneado en server.js.
           No se toma del historial ni de lo que crea el modelo: si él pierde
           el hilo del estado, la cuenta sigue saliendo bien. */
        return cotizarConCarrito(args, ctx.carrito || [], stock ? { stockPorSku: stock } : {});

      case "estimar_impresion_3d":
        return estimarImpresion3D(args);

      case "estimar_termoformado":
        if (!Number.isSafeInteger(args?.tiraje) || args.tiraje <= 0) {
          return { ok: false, motivo: "tiraje_requerido", error: "Indica cuántos empaques necesitas para estimar el tiraje." };
        }
        return estimarTermoformado(args);

      case "cotizar_dental_os":
        return cotizarDentalOs(args);

      case "cotizar_envio": {
        /* El peso sale del carrito REAL, por la misma razón que la cotización:
           si el modelo pierde el hilo de lo que el cliente lleva, el envío
           se cobraría sobre un pedido imaginario. */
        const usarCarrito = args?.usar_carrito !== false;
        const lineas = usarCarrito ? (ctx.carrito || []) : [];
        const cotizacion = await cotizarEnvio({
          cp_destino: args?.cp_destino,
          lineas,
          peso_kg: args?.peso_kg,
          subtotal_centavos: usarCarrito ? subtotalDelCarrito(ctx.carrito) : 0
        });
        return respuestaPublicaEnvio(cotizacion);
      }

      case "registrar_interes":
        return registrarInteres(args, ctx);

      default:
        return {
          ok: false,
          error:
            `La herramienta "${name}" no existe. Herramientas válidas: ` +
            `consultar_division, buscar_productos, listar_catalogo, ` +
            `calcular_cotizacion, estimar_impresion_3d, estimar_termoformado, ` +
            `cotizar_dental_os, cotizar_envio, registrar_interes.`
        };
    }
  } catch (e) {
    console.error("[gemini-tools] Error ejecutando herramienta");
    return {
      ok: false,
      error:
        "Error interno al ejecutar la herramienta. Pídele al usuario que " +
        "reformule su solicitud o que contacte al especialista por WhatsApp."
    };
  }
}

module.exports = {
  TOOLS,
  ejecutarHerramienta,
  obtenerLeads,
  restaurarLeads,
  leadsCrudos,
  cotizarDentalOs,
  // Exportados para tests:
  cotizarConCarrito,
  resolverItems
};
