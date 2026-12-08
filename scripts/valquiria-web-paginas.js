"use strict";

const fs = require("node:fs");
const path = require("node:path");
const { createHash } = require("node:crypto");
const { oferta, pesos, condiciones } = require("../services/valquiria-web");

const sitio = "https://valquiriainc.com";
const raiz = "/ia/web/";
const proveedor = { "@id": sitio + "/#organization" };
const plantilla = fs.readFileSync(path.join(__dirname, "plantillas/valquiria-web-interior.html"), "utf8");
const escape = texto => String(texto).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

const acciones = (texto, href, otras = '<a class="btn outline" href="/ia/web/#paquetes">Comparar paquetes</a>') =>
  `<div class="actions"><a class="btn primary" href="${href}">${texto}</a>${otras}</div>`;

function tarifas() {
  const planes = oferta({ env: { VALQUIRIA_WEB_CAMPANA_ACTIVA: "0" } }).planes;
  return `<div class="compare guide-prices">
  <table><caption>Tarifas regulares de Valquiria Web en MXN. Si hay una promoción confirmada, verás el precio especial junto a la tarifa regular.</caption>
    <thead><tr><th scope="col">Paquete</th><th scope="col">Tarifa regular</th><th scope="col" data-guia-oferta hidden>Precio especial</th></tr></thead>
    <tbody>${planes.map(plan => `<tr><th scope="row">${escape(plan.nombre)}</th><td>${plan.id === "enterprise" ? "Desde " : ""}${pesos(plan.regular)}</td><td data-guia-oferta data-guia-precio="${plan.id}" hidden></td></tr>`).join("")}</tbody>
  </table>
  <p data-guia-vigencia hidden></p>
</div>`;
}

const paginas = [
  {
    segmento: "pachuca/", etiqueta: "Pachuca e Hidalgo", tipo: "Service",
    titulo: "Diseño de páginas web en Pachuca, Hidalgo | Valquiria",
    nombre: "Diseño de páginas web en Pachuca",
    descripcion: "Desarrollo web personalizado para negocios de Pachuca e Hidalgo. Presenta tus servicios, recibe consultas y prepara tu sitio para crecer.",
    local: true,
    contenido: `
<h2>Haz fácil el primer contacto con tu negocio</h2>
<p>Quien busca en Pachuca un taller, un despacho o un servicio quiere saber qué haces, dónde atiendes y cómo pedir información. Una página propia reúne esas respuestas, funciona en celular y deja a la vista el siguiente paso: escribirte por WhatsApp o enviar una consulta.</p>
<h2>Define el alcance con ejemplos de tu negocio</h2>
<p>Para un comercio local, empieza con horarios, ubicación, servicios y fotos propias. Si tu negocio recibe pedidos de cotización, conviene explicar procesos, mostrar trabajos y pedir los datos mínimos en un formulario. Si ya tienes muchas referencias, considera un <a href="/ia/web/catalogos-digitales/">catálogo digital</a> con fichas fáciles de compartir.</p>
<h2>Qué necesitamos para cotizar</h2>
<p>Comparte los municipios o zonas donde atiendes, los servicios que quieres promover y qué debe poder hacer alguien al visitar el sitio. Trabajamos desde Pachuca, Hidalgo, y atendemos proyectos en todo México.</p>
${acciones("Cuéntanos sobre tu negocio", "/ia/web/#contacto")}`
  },
  {
    segmento: "paginas-web-con-ia/", etiqueta: "Páginas web con IA", tipo: "Service",
    titulo: "Páginas web con asistente de IA para negocios | Valquiria",
    nombre: "Páginas web con un asistente de inteligencia artificial",
    descripcion: "Prueba el Asesor Valquiria y conoce qué puede incluir un asistente web, cuáles son sus límites y cómo se cotizan los servicios externos.",
    contenido: `
<h2>Prueba un asistente antes de definir el tuyo</h2>
<p>El Asesor Valquiria publicado puede explicar los paquetes de desarrollo, recomendar una opción dentro de un presupuesto y conservar el contexto de una conversación. Prueba decirle que tienes $10,000 MXN para una página web y pregúntale después qué incluye Corporate. Ese presupuesto es sólo un ejemplo de consulta.</p>
${acciones("Abrir el Asesor Valquiria", "/?asesor=1&amp;web=demo")}
<h2>Decide qué preguntas puede responder</h2>
<p>Un asistente puede orientar sobre servicios, usar información aprobada por tu negocio y dejar las decisiones delicadas a una persona. Conviene empezar por preguntas frecuentes y criterios de escalamiento. Si tus clientes sólo requieren datos de contacto y horarios, una página clara puede resolverlo con menos mantenimiento.</p>
<h2>Separa desarrollo, operación y mantenimiento</h2>
<p>Corporate incluye la integración de un asistente personalizado según alcance. ${escape(condiciones.externos)} Las conexiones a inventario, CRM, cobros o sistemas internos se cotizan por separado. Acuerda también quién mantendrá las respuestas y revisará el consumo después de publicar.</p>
<p>La <a href="/ia/web/caso-valquiria/">plataforma de Valquiria</a> muestra las funciones en uso y los casos que se probaron en un entorno aislado.</p>`
  },
  {
    segmento: "catalogos-digitales/", etiqueta: "Catálogos digitales", tipo: "Service",
    titulo: "Catálogos digitales para negocios con WhatsApp | Valquiria",
    nombre: "Catálogos digitales para mostrar y cotizar productos",
    descripcion: "Compara un catálogo PDF, un catálogo web, las consultas por WhatsApp y una tienda con pagos. Ve el catálogo dental de Valquiria como referencia.",
    contenido: `
<h2>Elige el formato según cómo vendes hoy</h2>
<div class="compare"><table><caption>Qué puede hacer tu cliente en cada formato.</caption>
<thead><tr><th scope="col">Formato</th><th scope="col">Cuándo conviene</th></tr></thead>
<tbody>
<tr><th scope="row">PDF</th><td>Compartir una lista corta que cambia poco. Los cambios requieren reemplazar el archivo compartido.</td></tr>
<tr><th scope="row">Catálogo web</th><td>Explorar categorías en el celular y abrir o compartir una ficha individual.</td></tr>
<tr><th scope="row">Catálogo con WhatsApp</th><td>Pedir detalles o cotización por un producto. El equipo confirma disponibilidad y condiciones.</td></tr>
<tr><th scope="row">Tienda transaccional</th><td>Comprar desde el sitio. Requiere definir carrito, inventario, pagos y envíos en una cotización independiente.</td></tr>
</tbody></table></div>
<h2>Cómo empezar</h2>
<p>Prepara categorías, fotos propias, fichas y una ruta de consulta. Business incluye hasta 30 fichas. Para variantes, actualizaciones frecuentes o una integración con el inventario, describe la operación al cotizar.</p>
<p>El <a href="/catalogo/">catálogo dental de Valquiria</a> es una referencia pública de navegación y fichas. Consulta el <a href="/ia/web/#paquetes">alcance de los paquetes</a> para elegir cómo recibir solicitudes.</p>
${acciones("Cotizar un catálogo", "/ia/web/#contacto")}`
  },
  {
    segmento: "dentistas/", etiqueta: "Páginas web para dentistas", tipo: "Service",
    titulo: "Páginas web para dentistas y clínicas en México | Valquiria",
    nombre: "Diseño web para dentistas y consultorios",
    descripcion: "Página web para presentar tratamientos, credenciales, horarios y ubicación de tu consultorio, con contacto y solicitudes de cita.",
    contenido: `
<h2>Responde lo que un paciente necesita antes de pedir una cita</h2>
<p>Presenta a tu equipo, explica qué tratamientos realiza, publica cómo llegar y muestra horarios y vías de contacto. Un formulario breve permite recibir una solicitud. Tu recepción confirma fecha y hora según su disponibilidad.</p>
<h2>Qué información preparar</h2>
<ul><li>Perfil profesional y textos clínicos revisados por tu equipo.</li><li>Horarios, ubicación e información de contacto.</li><li>Preguntas frecuentes sobre cómo agendar o preparar una visita.</li></ul>
<p>Por el alcance que suele requerir un consultorio, Professional permite presentar servicios en varias páginas y recibir consultas. Para un asistente, define qué preguntas administrativas puede contestar y cuándo deriva al personal. Las decisiones clínicas y los diagnósticos corresponden a tu equipo.</p>
<h2>Una referencia de contenido dental</h2>
<p><a href="/dental/">Valquiria Dental</a> fabrica material didáctico y sirve como ejemplo de cómo presentar información especializada. Para tu consultorio diseñamos una estructura alrededor de tus servicios, tu ubicación y la atención de solicitudes.</p>
${acciones("Cotizar la página de mi consultorio", "/ia/web/#contacto")}`
  },
  {
    segmento: "caso-valquiria/", etiqueta: "Caso Valquiria", tipo: "Article",
    titulo: "Caso Valquiria Inc. | Plataforma web, catálogo y asistente",
    nombre: "Cómo construimos la plataforma web de Valquiria Inc.",
    descripcion: "Caso propio de diseño por divisiones, catálogo dental y asesor comercial. Explora la plataforma publicada y el estado real de sus funciones.",
    contenido: `
<h2>Una plataforma para varias líneas de negocio</h2>
<p>Valquiria Inc. reúne servicios de manufactura y desarrollo digital. Construimos páginas separadas para que cada visitante pueda entender la división que le interesa y llegar a una consulta comercial desde la misma marca.</p>
<figure class="case-visual"><img src="/assets/vq-web/plataforma-escritorio.jpg" alt="Portada de Valquiria Inc. con navegación por divisiones" width="1440" height="900" loading="lazy" decoding="async"><figcaption>Portada de la plataforma propia.</figcaption></figure>
<h2>Qué puedes comprobar en la plataforma</h2>
<div class="compare"><table><caption>Estado de las funciones del caso propio.</caption>
<thead><tr><th scope="col">Función</th><th scope="col">Estado</th></tr></thead>
<tbody>
<tr><th scope="row"><a href="/">Portada y navegación</a></th><td>En producción, con accesos por división y adaptación móvil.</td></tr>
<tr><th scope="row"><a href="/catalogo/">Catálogo dental</a></th><td>En producción, con fichas y carrito. El pago en línea Dental está pausado.</td></tr>
<tr><th scope="row"><a href="/?asesor=1&amp;web=demo">Asesor Valquiria</a></th><td>Demostración pública del asistente comercial en uso. Puede explicar paquetes y conservar el contexto de la sesión.</td></tr>
<tr><th scope="row">Pagos y avisos</th><td>Se probaron flujos con proveedores simulados en un entorno aislado. La prueba no implicó cobros a clientes.</td></tr>
</tbody></table></div>
<h2>Qué implica replicar este alcance</h2>
<p>La plataforma es una referencia de ingeniería a medida. Catálogos transaccionales, integraciones y agentes para operaciones del negocio requieren definir el alcance del proyecto y preparar una cotización.</p>
${acciones("Hablar de un proyecto a medida", "/ia/web/#contacto")}`
  },
  {
    segmento: "guias/", etiqueta: "Guías", tipo: "CollectionPage",
    titulo: "Guías de diseño web para negocios en México | Valquiria",
    nombre: "Guías de diseño web para negocios",
    descripcion: "Guías de Valquiria para definir el alcance de una página web, entender sus costos y preparar una solicitud de cotización.",
    contenido: `
<h2>Costos y alcance de una página web</h2>
<h3><a href="/ia/web/guias/cuanto-cuesta-una-pagina-web/">¿Cuánto cuesta una página web en México?</a></h3>
<p>Consulta las tarifas de Valquiria, qué cambia entre una página sencilla y un catálogo, y qué costos debes revisar antes de contratar.</p>
<p>Si ya conoces el tipo de sitio que necesitas, puedes <a href="/ia/web/#paquetes">comparar nuestros paquetes</a> o <a href="/ia/web/#contacto">pedir una propuesta</a>.</p>`
  },
  {
    segmento: "guias/cuanto-cuesta-una-pagina-web/", etiqueta: "Cuánto cuesta una página web", tipo: "Article",
    titulo: "¿Cuánto cuesta una página web en México? | Valquiria",
    nombre: "¿Cuánto cuesta una página web en México?",
    descripcion: "Consulta las tarifas propias de Valquiria Web y aprende a comparar desarrollo, dominio, alojamiento, mantenimiento y servicios externos.",
    precios: true,
    contenido: `
<h2>Tarifas de desarrollo de Valquiria Web</h2>
<p>El costo depende del alcance. Una página sencilla presenta datos y servicios. Un sitio con varias páginas puede incluir formulario y galería. Un catálogo agrega fichas y categorías. Una plataforma con pagos, bases de datos o integraciones necesita una cotización a medida.</p>
${tarifas()}
<h2>Costos después de la entrega</h2>
<p>${escape(condiciones.recurrentes)} El costo de herramientas externas depende del proyecto. Consulta el <a href="/ia/web/paginas-web-con-ia/">alcance y costos de un asistente web</a> si quieres añadir IA.</p>
<h2>Qué comparar antes de contratar</h2>
<ul><li>Cuántas páginas o fichas incluye la propuesta y quién prepara los contenidos.</li><li>Quién administrará el dominio, las cuentas y las licencias.</li><li>Qué soporte y renovaciones están incluidos, y cómo se cotizan cambios posteriores.</li></ul>
<p>${escape(condiciones.alcance)} Pide que la cotización detalle los impuestos aplicables y el total del proyecto. ${escape(condiciones.contratación)}</p>
${acciones("Pedir una cotización", "/ia/web/#contacto")}`
  }
];

function renderPágina(página) {
  const ruta = raiz + página.segmento;
  const url = sitio + ruta;
  const portada = [["Valquiria Inc.", "/"], ["Valquiria IA", "/ia/"], ["Valquiria Web", raiz]];
  const intermedias = página.precios ? [...portada, ["Guías", raiz + "guias/"]] : portada;
  const migas = [...intermedias, [página.etiqueta, ruta]];
  const principal = {
    "@type": página.tipo, "@id": url + "#contenido", url, name: página.nombre,
    description: página.descripcion, inLanguage: "es-MX",
    ...(página.tipo === "Service" ? { provider: proveedor, areaServed: [
      ...(página.local ? [{ "@type": "City", name: "Pachuca de Soto" }, { "@type": "State", name: "Hidalgo" }] : []),
      { "@type": "Country", name: "México" }
    ] } : {
      isPartOf: { "@id": sitio + "/#website" }, publisher: proveedor,
      ...(página.tipo === "Article" ? { headline: página.nombre, author: proveedor,
        image: sitio + "/assets/vq-web/og-servicio.jpg" } : {})
    })
  };
  const schema = JSON.stringify({ "@context": "https://schema.org", "@graph": [
    principal,
    { "@type": "BreadcrumbList", itemListElement: migas.map(([name, href], i) =>
      ({ "@type": "ListItem", position: i + 1, name, item: sitio + href })) }
  ] });
  const hash = createHash("sha256").update(schema).digest("base64");
  const article = página.tipo === "Article";
  const valores = {
    CSP: `default-src 'self'; base-uri 'none'; object-src 'none'; form-action 'self'; script-src 'self' 'sha256-${hash}'; style-src 'self'; img-src 'self'; connect-src 'self'${página.precios ? " https://rodrigo-corrales1429-github-io.onrender.com" : ""}`,
    TITLE: escape(página.titulo), DESCRIPTION: escape(página.descripcion), CANONICAL: url,
    OG_TYPE: article ? "article" : "website", SCHEMA: schema,
    BREADCRUMBS: `<ol>${migas.map(([nombre, href], i) => `<li>${i === migas.length - 1
      ? `<span aria-current="page">${escape(nombre)}</span>`
      : `<a href="${href}">${escape(nombre)}</a>`}</li>`).join("")}</ol>`,
    CONTENT: `<${article ? "article" : "section"} aria-labelledby="titulo">
      <h1 id="titulo">${escape(página.nombre)}</h1>
      <p class="intro">${escape(página.descripcion)}</p>${article ? '<p class="byline">Por Valquiria Inc.</p>' : ""}
      ${página.contenido.trim()}
    </${article ? "article" : "section"}>`,
    SCRIPT: página.precios ? '<script type="module" src="/assets/js/valquiria-web-guia.js"></script>' : ""
  };
  return plantilla.replace(/{{([A-Z_]+)}}/g, (_, clave) => valores[clave]);
}

module.exports = { paginas, renderPágina };
