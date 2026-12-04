"use strict";

const fs = require("node:fs");
const path = require("node:path");
const { chromium } = require("playwright");
const { oferta, campaña, pesos } = require("../services/valquiria-web");

const raíz = path.resolve(__dirname, "..");
const marca = fs.readFileSync(path.join(raíz, "assets/isotipo_gold.svg")).toString("base64");
const lanzamiento = oferta({ ahora: new Date("2026-12-15T12:00:00Z"), env: {} });

async function generar() {
  const navegador = await chromium.launch();
  const página = await navegador.newPage({ viewport: { width: 1200, height: 630 } });
  try {
    for (const [archivo, etiqueta, concepto, detalle] of [
      ["lanzamiento", "Lanzamiento exclusivo · diciembre 2026", campaña.concepto,
        `Diseño web profesional desde ${pesos(lanzamiento.desde)}`],
      ["servicio", "Desarrollo web y soluciones digitales", "Presencia digital para tu negocio.",
        "Páginas web, catálogos digitales y asistentes IA"]
    ]) {
      await página.setContent(`<!doctype html><html lang="es-MX"><meta charset="utf-8"><title>Valquiria Web</title>
        <style>
          *{box-sizing:border-box} body{margin:0;background:#141412;color:#f6f2e8;font-family:system-ui,sans-serif}
          main{height:630px;padding:54px 74px;display:grid;grid-template-rows:auto 1fr auto}
          header,footer{display:flex;align-items:center;justify-content:space-between;color:#e4c78e;border-color:#7a654a}
          header{border-bottom:1px solid #7a654a;padding-bottom:19px;font-size:19px}
          .brand{display:flex;align-items:center;gap:16px;color:#f6f2e8;font-weight:620}
          img{width:40px;height:40px}
          section{align-self:center}
          p{margin:0;font-size:26px}
          h1{font:400 83px/.99 Georgia,serif;letter-spacing:-.057em;margin:0 0 23px;max-width:840px;text-wrap:balance}
          footer{border-top:1px solid #7a654a;padding-top:15px;font-size:18px}
        </style>
        <main><header><div class="brand"><img alt="" src="data:image/svg+xml;base64,${marca}">Valquiria Web</div><span>${etiqueta}</span></header>
        <section><h1>${concepto}</h1><p>${detalle}</p></section><footer><span>Valquiria Inc. · México</span><span>valquiriainc.com/ia/web/</span></footer></main>`);
      await página.screenshot({ path: path.join(raíz, `assets/vq-web/og-${archivo}.jpg`), type: "jpeg", quality: 87 });
    }
  } finally { await navegador.close(); }
}

generar().catch(error => { console.error(error.message); process.exitCode = 1; });
