"use strict";

const fs = require("node:fs");
const path = require("node:path");
const { oferta } = require("../services/valquiria-web");
const { render } = require("../services/valquiria-web-html");

const destino = path.join(__dirname, "../ia/web/index.html");
// Pages publica una base perenne. La vigencia y los precios temporales se verifican en el servidor.
const html = render(oferta({ env: { VALQUIRIA_WEB_CAMPANA_ACTIVA: "0" } }));
if (process.argv.includes("--check")) {
  if (fs.readFileSync(destino, "utf8") !== html) {
    console.error("Landing desactualizada. Ejecuta node scripts/generar-valquiria-web.js.");
    process.exitCode = 1;
  }
} else fs.writeFileSync(destino, html);
