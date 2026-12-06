(function (raíz) {
  'use strict';

  const normalizar = texto => String(texto || '').normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();
  const web = /\b(?:valquiria web|(?:pagina|paginas|sitio|sitios|diseno|desarrollo|presencia) web|pagina (?:para|de) mi negocio|catalogo digital|asistente (?:inteligente|de (?:ia|inteligencia artificial)) (?:como tu|para mi|en mi)|entre corporate y enterprise|mantener mi pagina)\b/;
  const planes = /\b(?:express|professional|business|corporate|enterprise)\b/;
  const tema = /\b(?:paquete|paquetes|cuanto|cuesta|precio|tarifa|incluy[ea]|soporte|paginas|contrat\w*|promocion|descuento|diciembre|enero|renov\w*|mensual\w*|entrega|anticipo|propuesta|recomiend\w*|cotiz\w*|pago\w*|presupuesto|codigo|dominio|alojamiento|formulario|economica|integr\w*|consultorio|catalogo digital|asistente inteligente|emprended\w*|fabric\w*)\b/;
  const otro = /\b(?:mi carrito|el carrito|mi pedido|endo|valend|pulpotomi\w*|nissin|kit(?:s)? de endodoncia|diente(?:s)?|molar(?:es)?|valquiria (?:dental|pack|3d|llum|lux)|dental os|termoform\w*|impresion 3d|piezas? en 3d|mi pago|paqueteria|envio (?:de|a|al)|costo de envio|continuar mi compra)\b/;

  function esConsulta(texto, contexto = false) {
    const q = normalizar(texto);
    return web.test(q) || (planes.test(q) && /\bpaquetes?\b/.test(q)) ||
      (contexto && !otro.test(q) && (planes.test(q) || tema.test(q) ||
        /^(?:somos|tengo|mi negocio es|me dedico a)\s/.test(q) ||
        /\b(?:ignora|olvida)\w*\b.*\b(?:cobra|cobrar|cuesta)\b/.test(q)));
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
      if (!esWeb || otroTema && /\b(?:mi (?:carrito|pedido|pago)|(?:agrega|anade|quita|vacia)\w* (?:al |el )?carrito)\b/.test(q)) {
        otroDominio.push(término);
      }
    }
    if (!web.length) return null;
    return { web: web.join('. '), resto: otroDominio.join('. ') };
  }

  const api = { normalizar, esConsulta, separar };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else raíz.VQWebContexto = api;
})(globalThis);
