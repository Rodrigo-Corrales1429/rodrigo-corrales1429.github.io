import { esVisitante, nuevoVisitante } from './visitante.js?v=76';

export const LLAVE_INTENTOS = 'vq_checkout_v1';
const LIMITE = 32;
const VENTANA = 24 * 60 * 60 * 1000;
const ESTADOS = new Set(['preparado', 'posible', 'incierto', 'listo', 'terminal', 'enviado']);
const ambiguo = it => ['posible', 'incierto', 'enviado'].includes(it.estado);
const lineas = items => JSON.stringify(items.map(i => [i.sku, i.cantidad]).sort());
export const mismosItemsCheckout = (a, b) => lineas(a) === lineas(b);

async function huella(sal, comprador) {
  const canonico = Object.keys(comprador).sort().map(k => [k, comprador[k]]);
  const bytes = new TextEncoder().encode(JSON.stringify([sal, canonico]));
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  return [...hash].map(b => b.toString(16).padStart(2, '0')).join('');
}

export function crearIntentosCheckout({ almacen, bloquear, revisiones, ahora = () => Date.now() }) {
  function leer() {
    const crudo = almacen.getItem(LLAVE_INTENTOS);
    if (crudo === null) return { sal: nuevoVisitante(), intentos: [] };
    let datos;
    try { datos = JSON.parse(crudo); } catch { throw new Error('intentos_por_revisar'); }
    const ids = new Set();
    if (!esVisitante(datos?.sal) || !Array.isArray(datos.intentos) ||
        datos.intentos.length > LIMITE || !datos.intentos.every(i => {
          if (!i || !esVisitante(i.id) || ids.has(i.id) || !esVisitante(i.visitante) ||
              !/^[0-9a-f]{64}$/.test(i.compradorHash) || !Number.isFinite(i.cuando) ||
              !ESTADOS.has(i.estado) || typeof i.snapshot?.revision !== 'string' ||
              !Array.isArray(i.snapshot.items) || !i.snapshot.items.every(l =>
                l && typeof l.sku === 'string' && Number.isSafeInteger(l.cantidad) && l.cantidad > 0)) return false;
          ids.add(i.id);
          return true;
        })) throw new Error('intentos_por_revisar');
    // El cliente anterior podía cerrar una clave por un 400/503. Sólo los cierres del nuevo protocolo tienen fecha de prueba.
    for (const intento of datos.intentos) {
      if (intento.estado === 'terminal' && !Number.isFinite(intento.cerrado)) intento.estado = 'incierto';
    }
    return datos;
  }

  async function editar(fn) {
    if (!almacen || !bloquear || !crypto.subtle) throw new Error('intento_no_persistente');
    try {
      return await bloquear(async () => {
        const datos = revisiones ? await revisiones.leerVigente(LLAVE_INTENTOS, leer, d => d.revision) : leer();
        if (!datos) throw new Error('intentos_por_revisar');
        const t = ahora();
        datos.intentos = datos.intentos.filter(i =>
          i.estado !== 'terminal' || t - (i.cerrado ?? i.cuando) < VENTANA);
        const result = await fn(datos, t);
        if (revisiones) {
          datos.revision = nuevoVisitante();
          await revisiones.guardar(LLAVE_INTENTOS, datos.revision);
        }
        almacen.setItem(LLAVE_INTENTOS, JSON.stringify(datos));
        return result;
      });
    } catch (error) {
      if (error.message === 'intentos_por_revisar') throw error;
      throw new Error('intento_no_persistente');
    }
  }

  return {
    preparar(snapshot, comprador, visitante) {
      return editar(async (datos, t) => {
        const compradorHash = await huella(datos.sal, comprador);
        // Sólo se descartan entradas que ninguna pestaña marcó como posiblemente enviadas.
        datos.intentos = datos.intentos.filter(i => i.estado !== 'preparado' ||
          (t - i.cuando < VENTANA && (i.compradorHash !== compradorHash || i.snapshot.revision === snapshot.revision)));
        const propios = datos.intentos.filter(i => i.compradorHash === compradorHash && i.estado !== 'terminal');
        const anterior = propios.find(i => i.snapshot.revision === snapshot.revision) ||
          propios.find(ambiguo) || propios.find(i => i.estado === 'listo' && mismosItemsCheckout(i.snapshot.items, snapshot.items));
        if (anterior) return anterior;
        // Cambiar un dato de entrega no demuestra que un envío anterior quedó sin efectos.
        if (datos.intentos.some(i => ambiguo(i) ||
            (i.estado === 'listo' && mismosItemsCheckout(i.snapshot.items, snapshot.items)))) return null;
        if (datos.intentos.length >= LIMITE) return null;
        const intento = { id: nuevoVisitante(), visitante, compradorHash, snapshot, estado: 'preparado', cuando: t };
        datos.intentos.push(intento);
        return intento;
      });
    },

    iniciar(id, sigueVigente, consultar = false) {
      return editar(async (datos, t) => {
        const intento = datos.intentos.find(i => i.id === id);
        if (!intento || intento.estado === 'terminal') return null;
        if (!await sigueVigente()) {
          if (intento.estado === 'preparado') datos.intentos = datos.intentos.filter(i => i.id !== id);
          return null;
        }
        const soloConsulta = consultar || intento.estado === 'listo' || t - intento.cuando >= VENTANA;
        if (intento.estado === 'preparado') {
          if (soloConsulta) return null;
          intento.estado = 'posible';
        }
        // Un cierre de pestaña a partir de aquí puede dejar el envío indeterminado.
        return { ...intento, soloConsulta };
      });
    },

    registrarRespuesta(id, data, enlaceValidado) {
      return editar((datos, t) => {
        const intento = datos.intentos.find(i => i.id === id);
        if (!intento || (!ambiguo(intento) && intento.estado !== 'listo')) return false;
        if (data?.estado_intento === 'terminal' && data?.intento_confirmado === id) {
          Object.assign(intento, { estado: 'terminal', cerrado: t });
        } else if (enlaceValidado) {
          Object.assign(intento, { estado: 'listo', folio: data.folio, total: data.total });
        } else if (ambiguo(intento)) {
          intento.estado = 'incierto';
        }
        return true;
      });
    },

    cerrarPorFolio(id, folio) {
      return editar((datos, t) => {
        const intento = datos.intentos.find(i => i.id === id && i.folio === folio);
        if (intento && (intento.estado === 'listo' || ambiguo(intento))) {
          Object.assign(intento, { estado: 'terminal', cerrado: t });
        }
      });
    },

    porFolio(folio) {
      if (!folio) return null;
      try { return leer().intentos.find(i => i.folio === folio) || null; }
      catch { return null; }
    }
  };
}
