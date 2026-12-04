"use strict";

const whatsapp = "527717959131";
const ruta = "/ia/web/";
const moneda = new Intl.NumberFormat("es-MX", { maximumFractionDigits: 0 });
const pesos = centavos => `$${moneda.format(centavos / 100)} MXN`;

const campaña = Object.freeze({
  inicio: "2026-12-01",
  finExclusivo: "2027-01-01",
  zona: "America/Mexico_City",
  fechaVisible: "31 de diciembre de 2026",
  finUTC: "2027-01-01T06:00:00Z", // 00:00 en Ciudad de México
  concepto: "Comienza 2027 con presencia digital."
});
const fechaLocal = new Intl.DateTimeFormat("sv-SE", {
  timeZone: campaña.zona, year: "numeric", month: "2-digit", day: "2-digit"
});

const anticipo = 70;
const liquidación = 100 - anticipo;
const condiciones = {
  contratación: `Se propone un ${anticipo}% de anticipo con el alcance aceptado y el ${liquidación}% antes de publicar.`,
  reserva: "Los proyectos con alcance aceptado y anticipo durante la campaña conservan la tarifa acordada aunque la entrega se programe después.",
  recurrentes: "El desarrollo se paga una sola vez. Los paquetes Express a Corporate incluyen dominio estándar y alojamiento básico durante el primer año. Las tarifas de renovación y servicios adicionales se informan antes de contratar.",
  externos: "La integración del asistente no incluye consumo ilimitado. Backend, APIs, consumo de modelos, bases de datos de pago y otros servicios externos corren por cuenta del cliente, previa información y autorización.",
  propuesta: "Podemos preparar una propuesta visual inicial sin compromiso, sujeta al alcance y a disponibilidad.",
  alcance: "La entrega del código, accesos, dominio, licencias y propiedad intelectual se define en la cotización o contrato."
};

const extras = [
  "Comercio electrónico transaccional", "carritos inteligentes con ejecución de acciones",
  "pasarelas de pago", "agentes autónomos avanzados", "CRM personalizado",
  "sistemas administrativos", "automatización empresarial compleja", "visualizaciones 3D avanzadas"
];

const paquetes = [
  {
    id: "express", nombre: "Express", regular: 449000, lanzamiento: 149900,
    lema: "Tu primer paso hacia una presencia digital profesional.",
    ideal: "Emprendedores, pequeños comercios y profesionales independientes.",
    páginas: "1 página · hasta 4 secciones", ajustes: "1 ronda de ajustes",
    entrega: "1 a 3 días hábiles desde la recepción completa de materiales y anticipo, sujeto a confirmación.",
    cta: "Quiero mi página Express",
    incluye: ["Diseño personalizado con la identidad del negocio", "Adaptación a celulares, tabletas y computadoras", "Presentación de productos o servicios", "Horarios y datos de contacto", "Ubicación y enlaces a redes sociales", "Botón directo a WhatsApp", "Certificado SSL", "Dominio estándar y alojamiento básico durante un año"]
  },
  {
    id: "professional", nombre: "Professional", regular: 899000, lanzamiento: 350000,
    lema: "Una presencia digital sólida para negocios que quieren crecer.",
    ideal: "Consultorios, despachos, negocios establecidos y profesionales.",
    páginas: "Hasta 5 páginas", ajustes: "2 rondas de ajustes",
    entrega: "3 a 5 días hábiles, sujeto a disponibilidad y recepción de materiales.",
    cta: "Quiero mi página Professional",
    incluye: ["Incluye Express con los límites de este paquete", "Diseño profesional personalizado y galería de fotografías", "Formulario de contacto básico", "Optimización SEO inicial", "Presentación detallada de servicios", "Integración con WhatsApp y ubicación"]
  },
  {
    id: "business", nombre: "Business", regular: 1499000, lanzamiento: 550000,
    lema: "Convierte tu presencia digital en una herramienta comercial.",
    ideal: "Distribuidores, fabricantes, comercios y empresas con catálogo.",
    páginas: "Hasta 8 páginas", ajustes: "2 rondas de ajustes",
    entrega: "5 a 8 días hábiles, sujeto a alcance y disponibilidad.",
    cta: "Quiero mi página Business",
    incluye: ["Incluye Professional con los límites de este paquete", "Catálogo digital de hasta 30 productos o servicios", "Categorías y fichas de producto", "Solicitudes de cotización por WhatsApp", "Animaciones y acabados premium", "Integración básica de analítica web y SEO técnico inicial"]
  },
  {
    id: "corporate", nombre: "Corporate", regular: 2990000, lanzamiento: 800000,
    lema: "Una plataforma corporativa con inteligencia artificial integrada.",
    ideal: "Organizaciones que requieren atención comercial asistida y varias líneas de negocio.",
    páginas: "Hasta 12 páginas", ajustes: "2 rondas de ajustes",
    entrega: "7 a 15 días hábiles, sujeto a alcance y disponibilidad.",
    cta: "Quiero mi página con IA",
    incluye: ["Incluye Business con los límites de este paquete", "Arquitectura corporativa multidivisión", "Diseño premium y animaciones personalizadas dentro del alcance", "Catálogo digital", "Asistente inteligente y base de conocimiento inicial", "Respuestas frecuentes y orientación comercial", "Captación de prospectos y derivación a contacto humano", "Integración con WhatsApp y SEO técnico inicial", "Soporte correctivo durante 30 días después de la entrega"]
  },
  {
    id: "enterprise", nombre: "Enterprise", regular: 4500000, lanzamiento: null,
    lema: "Ingeniería de software y plataformas empresariales inteligentes desarrolladas a medida.",
    ideal: "Empresas con integraciones, procesos o requisitos técnicos a medida.",
    páginas: "A medida", entrega: "Calendario definido en la cotización.", cta: "Solicitar una cotización personalizada",
    incluye: ["Arquitectura y backend a medida", "Bases de datos e integración mediante APIs", "Integración con sistemas empresariales e inventarios", "Catálogos dinámicos, carritos inteligentes y pasarelas de pago", "Agentes IA que ejecutan acciones y automatización comercial", "Sistemas administrativos", "Visualizaciones 3D avanzadas e IA especializada"]
  }
];

const preguntas = [
  ["precio", "¿Cuánto cuesta una página web para mi negocio?"],
  ["recomendacion", "¿Qué paquete me recomiendas?"],
  ["asistente", "¿Puedo tener un asistente inteligente como tú?"],
  ["mantenimiento", "¿Cuánto cuesta mantener mi página?"],
  ["comparacion", "¿Qué diferencia hay entre Corporate y Enterprise?"],
  ["consultorio", "Tengo un consultorio dental, ¿qué me recomiendas?"],
  ["catalogo", "Quiero un catálogo digital."],
  ["contratar", "¿Cómo puedo contratar?"]
];

function oferta({ ahora = new Date(), env = process.env } = {}) {
  const hoy = fechaLocal.format(ahora);
  const habilitada = (env.VALQUIRIA_WEB_CAMPANA_ACTIVA ?? "1") === "1";
  const capacidad = env.VALQUIRIA_WEB_CAPACIDAD;
  const conCapacidad = capacidad == null || capacidad === "" ||
    (/^\d+$/.test(capacidad) && Number.isSafeInteger(Number(capacidad)) && Number(capacidad) > 0);
  const activa = habilitada && conCapacidad && hoy >= campaña.inicio && hoy < campaña.finExclusivo;
  const planes = paquetes.map(({ lanzamiento, ...plan }) => {
    const precioPromocional = activa ? lanzamiento : null;
    return { ...plan, precioPromocional,
      ahorro: precioPromocional ? plan.regular - precioPromocional : 0,
      descuento: precioPromocional ? Math.round((plan.regular - precioPromocional) * 100 / plan.regular) : 0 };
  });
  return {
    activa, planes, inicio: campaña.inicio, finExclusivo: campaña.finExclusivo, zona: campaña.zona,
    fechaVisible: campaña.fechaVisible, desde: Math.min(...planes.map(p => p.precioPromocional ?? p.regular)),
    descuentoMáximo: Math.max(...planes.map(p => p.descuento)),
    expiraEnMs: activa ? Date.parse(campaña.finUTC) - ahora.getTime() : 0
  };
}

function mensajeWhatsApp(plan, activa) {
  if (!plan) return "Hola, me interesa Valquiria Web. Me gustaría conversar sobre una propuesta para mi negocio.";
  const precio = plan.precioPromocional ?? plan.regular;
  const origen = activa && plan.precioPromocional ? "vi la promoción de diciembre de Valquiria Web" : "conocí Valquiria Web";
  const detalle = plan.id === "enterprise" ? ` con tarifa base desde ${pesos(precio)}` :
    ` de ${pesos(precio)}${plan.id === "corporate" ? " con asistente de inteligencia artificial" : ""}`;
  return `Hola, ${origen}. Me interesa el paquete ${plan.nombre}${detalle}. Me gustaría recibir información y conocer una propuesta para mi negocio.`;
}

const enlaceWhatsApp = (plan, activa) => `https://wa.me/${whatsapp}?text=${encodeURIComponent(mensajeWhatsApp(plan, activa))}`;

module.exports = { oferta, pesos, ruta, whatsapp, campaña, condiciones, extras, preguntas, mensajeWhatsApp, enlaceWhatsApp };
