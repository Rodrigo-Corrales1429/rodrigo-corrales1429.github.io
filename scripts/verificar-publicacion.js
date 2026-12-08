"use strict";

const fs = require("node:fs");
const path = require("node:path");
const { paginas } = require("./valquiria-web-paginas");

const internos = new Set(["docs", "db", "repositories", "services", "scripts", "e2e",
  "node_modules", "test-results", "playwright-report"]);
function prohibido(partes) {
  const nombre = partes.at(-1);
  return internos.has(partes[0]) ||
    partes.some(p => /^\.(?:env(?:\.|$)|git(?:\/|$)|aws$|codex$|agents$)/i.test(p)) ||
    /^(?:test-.*\.js|.*\.(?:sql|pem|key|p12|sqlite3?|db|zip|tar|tgz))$/i.test(nombre) ||
    (partes.length === 1 && /\.(?:js|json|md|ya?ml)$/i.test(nombre));
}

function verificarPublicacion(destino) {
  const rechazados = [];
  let archivos = 0;
  function recorrer(directorio, partes) {
    for (const entrada of fs.readdirSync(directorio, { withFileTypes: true })) {
      const ruta = [...partes, entrada.name];
      if (entrada.isSymbolicLink() || prohibido(ruta)) {
        rechazados.push(ruta.join("/"));
      } else {
        const f = path.join(directorio, entrada.name);
        if (entrada.isDirectory()) recorrer(f, ruta);
        else archivos++;
      }
    }
  }
  recorrer(destino, []);
  const faltantes = ["index.html", "404.html", "catalogo/index.html", "ia/web/index.html", "robots.txt", "sitemap.xml",
    ...paginas.map(página => `ia/web/${página.segmento}index.html`), "assets/js/catalogo-datos.js",
    "assets/js/valquiria-web.js", "assets/js/valquiria-web-oferta.js", "assets/js/valquiria-web-guia.js",
    "assets/css/valquiria-web.css", "assets/vq-web/isotipo-90.png",
    "assets/vq-web/plataforma-portada-720.jpg", "assets/vq-web/og-lanzamiento.jpg", "assets/vq-web/og-servicio.jpg"]
    .filter(nombre => !fs.existsSync(path.join(destino, nombre)));
  return { rechazados, faltantes, archivos };
}

if (require.main === module) {
  if (process.argv.length !== 3) {
    console.error("Uso: node scripts/verificar-publicacion.js DIRECTORIO_GENERADO");
    process.exitCode = 1;
  } else {
    const r = verificarPublicacion(process.argv[2]);
    console.log(JSON.stringify(r, null, 2));
    if (r.rechazados.length || r.faltantes.length) process.exitCode = 1;
  }
}
module.exports = { verificarPublicacion };
