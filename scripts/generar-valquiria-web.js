"use strict";

const fs = require("node:fs");
const path = require("node:path");
const { oferta } = require("../services/valquiria-web");
const { render } = require("../services/valquiria-web-html");
const { paginas, renderPágina } = require("./valquiria-web-paginas");

const directorio = path.join(__dirname, "../ia/web");
// Pages publica una base perenne. La vigencia y los precios temporales se verifican en el servidor.
const html = render(oferta({ env: { VALQUIRIA_WEB_CAMPANA_ACTIVA: "0" } }));
const archivos = [["index.html", html], ...paginas.map(página => [página.segmento + "index.html", renderPágina(página)])];
for (const [relativa, contenido] of archivos) {
  const destino = path.join(directorio, relativa);
  if (process.argv.includes("--check")) {
    if (fs.existsSync(destino) && fs.readFileSync(destino, "utf8") === contenido) continue;
    console.error(`${relativa} desactualizada. Ejecuta node scripts/generar-valquiria-web.js.`);
    process.exitCode = 1;
  } else {
    fs.mkdirSync(path.dirname(destino), { recursive: true });
    fs.writeFileSync(destino, contenido);
  }
}
