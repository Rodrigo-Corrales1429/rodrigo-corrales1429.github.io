import { nuevoVisitante } from './visitante.js';
import { backend, observarOferta } from './valquiria-web-oferta.js';
const formulario = document.querySelector('#prospecto');
const disponibilidad = document.querySelector('[data-form-availability]');
const estado = formulario.querySelector('.form-status');
const idCampo = formulario.elements.namedItem('clave');
const botón = formulario.querySelector('button[type=submit]');
const contacto = formulario.elements.namedItem('contacto');
const etiquetaRegular = 'Desarrollo web y soluciones digitales';
const filaPromocional = document.querySelector('[data-fila-promoción]');
const disponibilidadInicial = 'Comprobando si puedes enviar una solicitud…';
let huella = '';
let clave;
let enviando = false;
let formularioHabilitado = false;
let servicioDisponible = null;

function cambiarTexto(nodo, texto) {
  if (nodo.textContent !== texto) nodo.textContent = texto;
}

function pintarOferta(oferta) {
  cambiarTexto(document.querySelector('[data-etiqueta]'), oferta.etiqueta);
  cambiarTexto(document.querySelector('[data-desde]'), oferta.desde);
  cambiarTexto(document.querySelector('[data-tipo-precio]'), oferta.activa
    ? 'Precio especial de lanzamiento' : 'Tarifa regular de referencia');
  cambiarTexto(document.querySelector('[data-reserva]'), oferta.reserva);
  filaPromocional.hidden = !oferta.activa;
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
      plan.promocional || '—');
    if (!promo) continue;
    promo.hidden = !plan.promocional;
    cambiarTexto(promo.querySelector('strong'), plan.promocional);
    cambiarTexto(promo.querySelector('[data-ahorro]'), plan.ahorro);
    document.querySelector(`[data-regular="${plan.id}"]`).toggleAttribute('data-rebajado', Boolean(plan.promocional));
    const enlace = document.querySelector(`[data-wa="${plan.id}"]`);
    if (typeof plan.enlace === 'string' && plan.enlace.startsWith('https://wa.me/')) enlace.href = plan.enlace;
  }
  document.querySelector('[data-faq-campana]').hidden = !oferta.activa;
  cambiarTexto(document.querySelector('[data-faq-vigencia]'), oferta.vigencia);
}

function indicarDisponibilidad(disponible) {
  servicioDisponible = disponible;
  formularioHabilitado ||= disponible === true;
  formulario.hidden = !formularioHabilitado;
  botón.disabled = enviando || disponible === false;
  disponibilidad.classList.toggle('solo-lectores', disponible === true);
  cambiarTexto(disponibilidad, disponible === false
    ? 'El servicio de formularios no está disponible en este momento. Puedes escribirnos por WhatsApp.'
    : disponible === null
      ? 'No pudimos comprobar el servicio de formularios. Puedes escribirnos por WhatsApp.'
      : 'Formulario disponible.');
}

function retirarPromoción() {
  const express = document.querySelector('[data-regular="express"] strong').textContent;
  const planes = [...document.querySelectorAll('[data-wa]')].map(enlace =>
    ({ id: enlace.dataset.wa, enlace: enlace.dataset.waRegular, promocional: '', ahorro: '' }));
  pintarOferta({ etiqueta: etiquetaRegular, activa: false,
    desde: 'Desde ' + express, promoción: '', vigencia: '', reserva: '', planes });
}

formulario.addEventListener('input', () => {
  contacto.setCustomValidity('');
  if (!botón.disabled) estado.textContent = '';
});
formulario.addEventListener('submit', async evento => {
  evento.preventDefault();
  if (enviando || botón.disabled) return;
  const datos = Object.fromEntries(new FormData(formulario));
  datos.consentimiento = formulario.elements.namedItem('consentimiento').checked;
  delete datos.clave;
  const firma = JSON.stringify(datos);
  if (huella !== firma) {
    huella = firma;
    clave = nuevoVisitante();
  }
  idCampo.value = clave;

  enviando = botón.disabled = true;
  estado.textContent = 'Enviando tu solicitud…';
  try {
    const respuesta = await fetch(backend + '/api/valquiria-web/prospectos', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, credentials: 'omit',
      signal: AbortSignal.timeout(12000), body: JSON.stringify({ ...datos, clave })
    });
    const resultado = await respuesta.json();
    if (!respuesta.ok || resultado.ok !== true || resultado.folio !== clave) {
      if (respuesta.status === 503) indicarDisponibilidad(false);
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
    huella = '';
    clave = undefined;
    estado.textContent = `Recibimos tu solicitud. Tu folio es ${resultado.folio}.`;
  } catch {
    estado.textContent = 'No pudimos confirmar el envío. Vuelve a intentar o escríbenos por WhatsApp.';
  } finally {
    enviando = false;
    botón.disabled = servicioDisponible === false;
  }
});

cambiarTexto(disponibilidad, disponibilidadInicial);
const comprobarVigencia = observarOferta({
  mostrar: pintarOferta,
  retirar: retirarPromoción,
  disponibilidad(disponible) {
    indicarDisponibilidad(disponible === null && servicioDisponible === false ? false : disponible);
  }
});
document.addEventListener('click', evento => {
  if (evento.target.closest('[data-wa]')) comprobarVigencia();
}, { capture: true });
