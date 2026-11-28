/* ════════════════════════════════════════════════════════════════════════
   TARJETA DE PRODUCTO — una sola plantilla para el HTML estático y el vivo
   ────────────────────────────────────────────────────────────────────────
   La misma función la usan dos mundos:
     · scripts/generar-catalogo.js (Node) para escribir /catalogo/ en HTML
       indexable, que se ve completo aunque no haya JavaScript;
     · assets/js/app.js (navegador) cuando tiene que pintar la rejilla.
   Si cada uno tuviera su copia del marcado, el día que cambie una clase la
   página indexada y la tienda viva dejarían de parecerse. Por eso vive aquí,
   sin tocar el DOM: recibe datos, devuelve texto.

   Los controles de compra salen con `hidden`: sin JavaScript no hacen nada y
   un botón muerto confunde más que su ausencia. app.js los revela al hidratar
   la rejilla; mientras tanto la página ofrece el canal por WhatsApp.
   ════════════════════════════════════════════════════════════════════════ */

export function escHTML(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

/* Centavos enteros → "$1,234.56". Misma regla que mxn() de app.js: los
   decimales nunca pasan por un flotante. */
export function mxnTarjeta(centavos) {
  const n = Number(centavos);
  if (!Number.isInteger(n) || n < 0) throw new Error('Precio inválido en tarjeta: ' + centavos);
  return '$' + Math.floor(n / 100).toLocaleString('en-US') + '.' + String(n % 100).padStart(2, '0');
}

export function tarjetaProducto(p) {
  const e = escHTML;
  return `
    <article class="card" data-sku="${e(p.sku)}">
      <div class="media">
        <img src="${e(p.img)}" alt="${e(p.nombre)}" loading="lazy" width="800" height="600">
        <div class="scan"></div>
      </div>
      <div class="card-body">
        <span class="sku">SKU ${e(p.sku)}</span>
        <h3>${e(p.nombre)}</h3>
        <p class="desc">${e(p.corto)}</p>
        <div class="price">
          <span class="now">${mxnTarjeta(p.precio)} <small>MXN</small></span>
          <span class="was">${mxnTarjeta(p.regular)}</span>
        </div>
        <div class="buy" hidden>
          <div class="qty">
            <button type="button" data-d="-1" aria-label="Quitar uno">−</button>
            <input type="number" value="1" min="1" max="99" inputmode="numeric" aria-label="Cantidad de ${e(p.nombre)}">
            <button type="button" data-d="1" aria-label="Agregar uno">+</button>
          </div>
          <button type="button" class="add"><span>Agregar</span></button>
        </div>
      </div>
    </article>`;
}
