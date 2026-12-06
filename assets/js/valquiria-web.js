import { nuevoVisitante } from './visitante.js';

const backend = document.documentElement.dataset.webApi === 'mismo-origen' ? '' :
  'https://rodrigo-corrales1429-github-io.onrender.com';
const formulario = document.querySelector('#prospecto');
const disponibilidad = document.querySelector('[data-form-availability]');
const estado = formulario.querySelector('.form-status');
const idCampo = formulario.elements.namedItem('clave');
const botón = formulario.querySelector('button[type=submit]');
const contacto = formulario.elements.namedItem('contacto');
const páginaInicial = {
  concepto: 'Presencia digital para tu negocio.', etiqueta: 'Desarrollo web y soluciones digitales',
  title: 'Diseño Web Profesional | Valquiria IA México'
};
let huella = '';
let clave = nuevoVisitante();
let promocional = false;
let consultaEnCurso = false;
let relojOferta;
let reintentosOferta = 0;

function cambiarTexto(nodo, texto) {
  if (nodo.textContent !== texto) nodo.textContent = texto;
}

function pintarOferta(oferta) {
  promocional = oferta.activa;
  cambiarTexto(document.querySelector('[data-concepto]'), oferta.concepto);
  cambiarTexto(document.querySelector('[data-etiqueta]'), oferta.etiqueta);
  cambiarTexto(document.querySelector('[data-desde]'), oferta.desde);
  document.title = oferta.title;
  cambiarTexto(document.querySelector('[data-reserva]'), oferta.reserva);
  for (const [selector, texto] of [['[data-promoción]', oferta.promoción], ['[data-vigencia]', oferta.vigencia]]) {
    const nodo = document.querySelector(selector);
    cambiarTexto(nodo, texto);
    nodo.hidden = !oferta.activa;
  }

  for (const plan of oferta.planes) {
    // Los identificadores vienen de la oferta del servidor; la vista conserva la lista permitida.
    if (!['express', 'professional', 'business', 'corporate', 'enterprise'].includes(plan.id)) continue;
    const promo = document.querySelector(`[data-precio="${plan.id}"]`);
    cambiarTexto(document.querySelector(`[data-comparar="${plan.id}"]`),
      plan.promocional || (plan.id === 'enterprise' ? 'Sin promoción' : 'Sin promoción vigente'));
    if (!promo) continue;
    promo.hidden = !plan.promocional;
    cambiarTexto(promo.querySelector('strong'), plan.promocional);
    cambiarTexto(promo.querySelector('[data-ahorro]'), plan.ahorro);
    document.querySelector(`[data-regular="${plan.id}"]`).toggleAttribute('data-rebajado', Boolean(plan.promocional));
    const enlace = document.querySelector(`[data-wa="${plan.id}"]`);
    if (typeof plan.enlace === 'string' && plan.enlace.startsWith('https://wa.me/')) enlace.href = plan.enlace;
  }
  for (const pregunta of document.querySelectorAll('[data-faq-campana]')) pregunta.hidden = !oferta.activa;

  // Una consulta posterior fallida no descarta los datos que la persona esté editando.
  disponibilidad.hidden = oferta.formulario;
  if (!oferta.formulario && formulario.contains(document.activeElement)) return;
  formulario.hidden = !oferta.formulario;
}

function retirarPromoción() {
  const express = document.querySelector('[data-regular="express"] strong').textContent;
  const planes = [...document.querySelectorAll('[data-wa]')].map(enlace =>
    ({ id: enlace.dataset.wa, enlace: enlace.dataset.waRegular, promocional: '', ahorro: '' }));
  pintarOferta({ ...páginaInicial, activa: false, formulario: !formulario.hidden,
    desde: 'Desde ' + express, promoción: '', vigencia: '', reserva: '', planes });
}

async function actualizarOferta() {
  if (consultaEnCurso || document.visibilityState === 'hidden') return;
  consultaEnCurso = true;
  try {
    const respuesta = await fetch(backend + '/api/valquiria-web/oferta', {
      signal: AbortSignal.timeout(6500), cache: 'no-store', credentials: 'omit'
    });
    if (!respuesta.ok) throw new Error();
    const oferta = await respuesta.json();
    pintarOferta(oferta);
    clearTimeout(relojOferta);
    if (oferta.activa && Number.isFinite(oferta.expiraEnMs) && oferta.expiraEnMs <= 60_000) {
      relojOferta = setTimeout(retirarPromoción, Math.max(0, oferta.expiraEnMs));
    }
    reintentosOferta = 0;
  } catch {
    // El envío no depende de esta consulta si el formulario ya se habilitó.
    if (promocional || !document.querySelector('[data-promoción]').hidden) retirarPromoción();
    disponibilidad.hidden = false;
    if (++reintentosOferta <= 3) setTimeout(actualizarOferta, 4000 * reintentosOferta);
  } finally {
    consultaEnCurso = false;
  }
}

formulario.addEventListener('input', () => {
  contacto.setCustomValidity('');
  if (!botón.disabled) estado.textContent = '';
});
formulario.addEventListener('submit', async evento => {
  evento.preventDefault();
  if (botón.disabled) return;
  const datos = Object.fromEntries(new FormData(formulario));
  datos.consentimiento = formulario.elements.namedItem('consentimiento').checked;
  delete datos.clave;
  const firma = JSON.stringify(datos);
  if (huella !== firma) {
    huella = firma;
    clave = nuevoVisitante();
  }
  idCampo.value = clave;

  botón.disabled = true;
  estado.textContent = 'Enviando tu solicitud…';
  try {
    const respuesta = await fetch(backend + '/api/valquiria-web/prospectos', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, credentials: 'omit',
      signal: AbortSignal.timeout(12000), body: JSON.stringify({ ...datos, clave })
    });
    const resultado = await respuesta.json();
    if (!respuesta.ok || resultado.ok !== true || resultado.folio !== clave) {
      if (resultado.campo === 'contacto') {
        contacto.setCustomValidity(resultado.error);
        contacto.reportValidity();
      }
      if (respuesta.status === 409) huella = '';
      estado.textContent = resultado.ok ? 'No pudimos confirmar la recepción. Vuelve a intentar.' :
        resultado.error || 'No pudimos confirmar la recepción. Vuelve a intentar.';
      return;
    }
    formulario.reset();
    estado.textContent = `Recibimos tu solicitud. Tu folio es ${resultado.folio}.`;
  } catch {
    estado.textContent = 'No pudimos confirmar el envío. Vuelve a intentar o escríbenos por WhatsApp.';
  } finally {
    botón.disabled = false;
  }
});

actualizarOferta();
window.addEventListener('pageshow', evento => { if (evento.persisted) actualizarOferta(); });
document.addEventListener('visibilitychange', actualizarOferta);
setInterval(actualizarOferta, 60_000);
