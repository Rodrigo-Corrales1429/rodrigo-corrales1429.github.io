export const backend = document.documentElement.dataset.webApi === 'mismo-origen' ? '' :
  'https://rodrigo-corrales1429-github-io.onrender.com';

const ids = ['express', 'professional', 'business', 'corporate', 'enterprise'];

function ofertaCompleta(oferta) {
  if (!Array.isArray(oferta?.planes) || oferta.planes.length !== ids.length ||
      typeof oferta.formulario !== 'boolean' || typeof oferta.activa !== 'boolean') return false;
  if (!oferta.activa) return true;
  if (!['desde', 'etiqueta', 'promoción', 'vigencia', 'reserva'].every(campo => typeof oferta[campo] === 'string')) return false;
  const planes = new Map(oferta.planes.map(plan => [plan?.id, plan]));
  return ids.every(id => {
    const plan = planes.get(id);
    return typeof plan?.promocional === 'string' && (id === 'enterprise' || Boolean(plan.promocional)) &&
      typeof plan.ahorro === 'string' && typeof plan.enlace === 'string' && plan.enlace.startsWith('https://wa.me/');
  });
}

export function observarOferta({ mostrar, retirar, disponibilidad }) {
  let enCurso = false;
  let plazos;
  let reloj;
  let reintentos = 0;

  function restablecer() {
    clearTimeout(reloj);
    plazos = undefined;
    retirar();
  }

  function comprobarVigencia() {
    if (!plazos) return;
    // El plazo relativo cubre latencia y suspensión sin depender de la zona del visitante.
    const restante = Math.min(plazos.monotónico - performance.now(), plazos.civil - Date.now());
    if (restante <= 0) restablecer();
    else {
      clearTimeout(reloj);
      reloj = setTimeout(comprobarVigencia, Math.min(restante, 2_147_483_647));
    }
  }

  async function actualizar() {
    comprobarVigencia();
    if (enCurso || document.visibilityState === 'hidden') return;
    enCurso = true;
    const inicio = { monotónico: performance.now(), civil: Date.now() };
    try {
      const respuesta = await fetch(backend + '/api/valquiria-web/oferta', {
        signal: AbortSignal.timeout(6500), cache: 'no-store', credentials: 'omit'
      });
      if (!respuesta.ok) throw new Error();
      const oferta = await respuesta.json();
      if (!ofertaCompleta(oferta)) throw new Error();
      const ttl = oferta.expiraEnMs;
      if (oferta.activa && Number.isSafeInteger(ttl) && ttl > performance.now() - inicio.monotónico &&
          ttl > Date.now() - inicio.civil) {
        plazos = { monotónico: inicio.monotónico + ttl, civil: inicio.civil + ttl };
        mostrar(oferta);
        comprobarVigencia();
      } else restablecer();
      disponibilidad?.(oferta.formulario);
      reintentos = 0;
    } catch {
      restablecer();
      disponibilidad?.(null);
      if (++reintentos <= 3) setTimeout(actualizar, 4000 * reintentos);
    } finally {
      enCurso = false;
    }
  }

  actualizar();
  window.addEventListener('pageshow', evento => { if (evento.persisted) actualizar(); });
  window.addEventListener('focus', comprobarVigencia);
  document.addEventListener('visibilitychange', actualizar);
  setInterval(actualizar, 60_000);
  return comprobarVigencia;
}
