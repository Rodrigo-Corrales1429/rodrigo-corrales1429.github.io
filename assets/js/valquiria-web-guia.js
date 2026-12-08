import { observarOferta } from './valquiria-web-oferta.js';

const columnas = [...document.querySelectorAll('[data-guia-oferta]')];
const precios = [...document.querySelectorAll('[data-guia-precio]')];
const vigencia = document.querySelector('[data-guia-vigencia]');

observarOferta({
  mostrar(oferta) {
    const vigentes = new Map(oferta.planes.map(plan => [plan.id, plan.promocional]));
    for (const celda of precios) celda.textContent = vigentes.get(celda.dataset.guiaPrecio) || '—';
    for (const columna of columnas) columna.hidden = false;
    vigencia.textContent = oferta.vigencia;
    vigencia.hidden = false;
  },
  retirar() {
    for (const columna of columnas) columna.hidden = true;
    for (const celda of precios) celda.textContent = '';
    vigencia.textContent = '';
    vigencia.hidden = true;
  }
});
