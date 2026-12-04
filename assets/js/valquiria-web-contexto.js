(function (raíz) {
  'use strict';

  const normalizar = texto => String(texto || '').normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();
  const web = /\b(?:valquiria web|(?:pagina|paginas|sitio|sitios|diseno|desarrollo|presencia) web|pagina (?:para|de) mi negocio|catalogo digital|asistente (?:inteligente|de (?:ia|inteligencia artificial)) (?:como tu|para mi|en mi)|entre corporate y enterprise|mantener mi pagina)\b/;
  const planes = /\b(?:express|professional|business|corporate|enterprise)\b/;
  const tema = /\b(?:paquete|paquetes|cuanto|cuesta|precio|tarifa|incluy[ea]|soporte|paginas|contrat\w*|promocion|descuento|diciembre|enero|renov\w*|mensual\w*|entrega|anticipo|propuesta|recomiend\w*|cotiz\w*|pago\w*|presupuesto|codigo|dominio|alojamiento|formulario|economica|integr\w*|consultorio|catalogo digital|asistente inteligente|emprended\w*|fabric\w*)\b/;
  const otro = /\b(?:mi carrito|el carrito|mi pedido|endo|valend|pulpotomi\w*|nissin|kit(?:s)? de endodoncia|diente(?:s)?|molar(?:es)?|valquiria (?:dental|pack|3d|llum|lux)|dental os|termoform\w*|impresion 3d|mi pago|paqueteria|costo de envio|continuar mi compra)\b/;

  function esConsulta(texto, contexto = false) {
    const q = normalizar(texto);
    return web.test(q) || (planes.test(q) && /\bpaquetes?\b/.test(q)) ||
      (contexto && !otro.test(q) && (planes.test(q) || tema.test(q)));
  }

  function separar(texto, contexto = false) {
    // Mantener cada rama explícita. Las menciones de giro como «consultorio dental»
    // forman parte del proyecto web. Una operación de carrito es independiente.
    const fragmentos = texto.split(/(?:[;\n]+|\.\s+|,\s+(?:y\s+)?(?:también|tambien|además|ademas)\s+|\s+y\s+(?=(?:tambi[eé]n\s+)?(?:agr[eé]ga|a[nñ]ade|quita|vac[ií]a|quiero|necesito|cotiza|busca|mu[eé]stra|abre|compra)))/iu);
    const web = [];
    const otroDominio = [];
    for (const término of fragmentos.filter(f => f.trim())) {
      const q = normalizar(término);
      const otroTema = otro.test(q);
      const esWeb = esConsulta(término, contexto || web.length > 0);
      if (esWeb) web.push(término);
      if (otroTema || !esWeb && /\b(?:pago|pedido|factura|producto|reembolso|luz|lampara|mayoreo|whatsapp)\b/.test(q)) {
        otroDominio.push(término);
      }
    }
    if (!web.length) return null;
    // Dos referencias «carrito» y web en una sola frase pueden describir
    // justamente el producto Enterprise sin pedir modificar el carrito actual.
    const accionesCarrito = /\b(?:agrega\w*|anade\w*|quita\w*|vacia\w*|cambia\w*|inspeccion\w*|mi carrito|mi pedido)\b/;
    const resto = otroDominio.filter(término => !web.includes(término) ||
      accionesCarrito.test(normalizar(término)) || !/\b(?:carrito|dientes?)\b/.test(normalizar(término)));
    return { web: web.join('. '), resto: resto.join('. ') };
  }

  const api = { normalizar, esConsulta, separar };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else raíz.VQWebContexto = api;
})(globalThis);
