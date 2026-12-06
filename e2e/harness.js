"use strict";

// Infraestructura exclusivamente del runner: no la importa el sitio/backend.
const http = require("node:http");
const https = require("node:https");
const path = require("node:path");
const os = require("node:os");
const fs = require("node:fs/promises");
const { spawn } = require("node:child_process");
const { once } = require("node:events");
const express = require("express");

const ROOT = path.resolve(__dirname, "..");
// Origen ya autorizado por el CORS de desarrollo para el proxy de pruebas.
const BACKEND_TEST_ORIGIN = "http://127.0.0.1:5174";

const scripts = new Map([
  ["vacía mi carrito", [{ accion: "vaciar" }]],
  ["agrégame 2 Endo", [{ accion: "agregar", items: [{ producto: "endo", cantidad: 2 }] }]],
  ["quita los Endo", [{ accion: "quitar", items: [{ producto: "endo" }] }]],
  ["reemplaza mi carrito por un Nissin", [{ accion: "reemplazar", items: [{ producto: "nissin", cantidad: 1 }] }]],
  ["quita los Endo y agrégame un Nissin", [
    { accion: "quitar", items: [{ producto: "endo" }] },
    { accion: "agregar", items: [{ producto: "nissin", cantidad: 1 }] }
  ]]
]);

const consultasDivision = new Map([
  ["Llévame a la página de Valquiria Llum, antes Valquiria Lux.", "Valquiria Lux"],
  ["Llévame a Valquiria Llum", "Valquiria Llum"],
  ["Quiero visitar Valquiria Lux", "Valquiria Lux"],
  ["Abre la página de Llum", "Llum"],
  ["Abre lux", "lux"],
  ["Abre /lux", "lux"],
  ["¿Puedes abrir la página de Llum?", null],
  ["Cuéntame sobre Llum", "lux"],
  ["Abre Valquiria Marte", "marte"],
  ["Abre https://externo.example/lux", "lux"],
  ["Abre /lux/?next=https://externo.example", "lux"],
  ["Abre Valquiria Dental", "dental"],
  ["Abre Valquiria 3D", "3d"],
  ["Abre Valquiria Pack", "pack"],
  ["Abre Valquiria IA", "ia"]
]);

function listen(server, port = 0) {
  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, "127.0.0.1", () => {
      server.removeListener("error", reject);
      const protocol = server instanceof https.Server ? "https" : "http";
      resolve(`${protocol}://127.0.0.1:${server.address().port}`);
    });
  });
}

async function close(server) {
  if (!server?.listening) return;
  const closed = new Promise(resolve => server.close(resolve));
  server.closeAllConnections();
  await closed;
}

async function startHarness({ web = {}, postgres = null, comercio = false, probarIntereses = false,
  topeGemini, checkoutPausado = false, guionIA } = {}) {
  const providerCalls = [];
  let proveedorCaído = false;
  const provider = http.createServer(async (req, res) => {
    try {
      if (proveedorCaído) {
        res.writeHead(503).end();
        return;
      }
      if (req.method !== "POST" || !req.url.includes(":generateContent")) {
        throw new Error("Ruta inesperada al proveedor simulado");
      }
      let raw = "";
      for await (const chunk of req) raw += chunk;
      const body = JSON.parse(raw);
      const lastUser = [...body.contents].reverse().find(c =>
        c.role === "user" && c.parts.some(p => p.text));
      const prompt = lastUser?.parts.filter(p => p.text).map(p => p.text).join("");
      const args = scripts.get(prompt);
      const esInterés = probarIntereses && prompt?.includes("Proyecto sintético de Valquiria 3D");
      const esConsultaDivision = consultasDivision.has(prompt);
      const functionResponses = body.contents.at(-1).parts
        .filter(p => p.functionResponse).map(p => p.functionResponse);
      const partesDePrueba = guionIA?.({ prompt, functionResponses });
      if (!partesDePrueba && !args && !esConsultaDivision && !esInterés) throw new Error(`No hay guion E2E para: ${prompt}`);
      providerCalls.push({ prompt, functionResponses, bytesEntrada: Buffer.byteLength(raw) });
      let parts;
      if (partesDePrueba) {
        parts = partesDePrueba;
      } else if (esInterés) {
        parts = functionResponses.length ? [{ text: "Registré tu interés. Un especialista revisará tu solicitud." }]
          : [{ functionCall: { name: "registrar_interes", args: { division: "3d",
            resumen: "Proyecto sintético de piezas 3D para validar la persistencia comercial." } } }];
      } else if (esConsultaDivision) {
        const tema = consultasDivision.get(prompt);
        parts = tema && !functionResponses.length
          ? [{ functionCall: { name: "consultar_division", args: { tema } } }]
          : [{ text: "Respondí a tu consulta. [Referencia](https://externo.example/lux)" }];
      } else {
        // Redacción vacía intencional: el verifier compone desde el resultado real.
        parts = functionResponses.length ? [] : args.map(a => ({
          functionCall: { name: "calcular_cotizacion", args: a }
        }));
      }
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ candidates: [{
        content: { role: "model", parts }, finishReason: "STOP"
      }] }));
    } catch (error) {
      res.writeHead(400, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: { message: error.message } }));
    }
  });

  const site = express();
  // No servir la raíz completa: .env, documentación y backend no son assets.
  site.get("/", (req, res) => res.sendFile(path.join(ROOT, "index.html")));
  site.use("/assets", express.static(path.join(ROOT, "assets")));
  site.use("/catalogo", express.static(path.join(ROOT, "catalogo")));
  site.use("/pack", express.static(path.join(ROOT, "pack")));
  // Web 2.0 · Fase 1: navegación multipágina real entre divisiones y retorno de pago.
  for (const dir of ["dental", "ia", "3d", "llum", "lux", "gracias"]) {
    site.use(`/${dir}`, express.static(path.join(ROOT, dir)));
  }
  site.get(["/favicon.ico", "/manifest.webmanifest", "/sitemap.xml", "/robots.txt"],
    (req, res) => res.sendFile(path.join(ROOT, req.path.slice(1))));
  const tlsKey = process.env.VQ_E2E_TLS_KEY;
  const tlsCert = process.env.VQ_E2E_TLS_CERT;
  if (!!tlsKey !== !!tlsCert) throw new Error("Configura los dos archivos TLS sintéticos del sitio E2E");
  const staticServer = tlsKey
    ? https.createServer({ key: await fs.readFile(tlsKey), cert: await fs.readFile(tlsCert) }, site)
    : http.createServer(site);
  let backend;
  let temporaryCwd;
  let logs = "";

  const stop = async () => {
    if (backend && backend.exitCode === null && backend.signalCode === null) {
      const exited = once(backend, "exit");
      backend.kill("SIGTERM");
      const force = setTimeout(() => backend.kill("SIGKILL"), 3_000);
      try { await exited; } finally { clearTimeout(force); }
    }
    await Promise.all([close(provider), close(staticServer)]);
    // Sólo el directorio temporal exacto creado por este fixture.
    if (temporaryCwd) await fs.rm(temporaryCwd, { recursive: true, force: true });
  };

  try {
    const providerUrl = await listen(provider);
    const siteUrl = await listen(staticServer);
    temporaryCwd = await fs.mkdtemp(path.join(os.tmpdir(), "vq-cart-e2e-"));
    backend = spawn(process.execPath, [path.join(ROOT, "server.js")], {
      // dotenv no puede cargar el .env del repositorio desde este cwd vacío.
      cwd: temporaryCwd,
      // No heredar credenciales, DB, webhooks, almacenamiento ni proveedores.
      env: {
        NODE_ENV: postgres ? "test" : "development",
        ...(postgres ? {
          TEST_DATABASE_URL: postgres, VALQUIRIA_WEB_DATABASE_URL: postgres, DATABASE_TLS: "disable",
          LEADS_TOKEN: "e2e-admin-sintetico-para-pruebas", VALQUIRIA_WEB_FORMULARIO_ACTIVO: "1"
        } : {}),
        ...(comercio ? { PERSISTENCIA: "postgres", COMMERCE_HMAC_KEY: "a1".repeat(32),
          MP_ACCOUNT_ID: "cuenta-sintetica", MP_ENVIRONMENT: "sandbox", DB_CONNECT_TIMEOUT_MS: "300" } : {}),
        ...(web.activa === false ? { VALQUIRIA_WEB_CAMPANA_ACTIVA: "0" } : {}),
        ...(web.capacidad !== undefined ? { VALQUIRIA_WEB_CAPACIDAD: String(web.capacidad) } : {}),
        ...(checkoutPausado ? { COMMERCE_CHECKOUT_PAUSADO: "1" } : {}),
        PORT: "0",
        GEMINI_API_KEY: "e2e-placeholder-not-a-credential",
        GEMINI_BASE_URL: providerUrl,
        GEMINI_TIMEOUT_MS: "5000",
        ...(topeGemini ? { GEMINI_TOPE_MINUTO: String(topeGemini) } : {}),
        AVISOS_SILENCIO: "1",
        ENVIOS_PROVEEDOR: "tabla"
      },
      stdio: ["ignore", "pipe", "pipe"]
    });
    for (const stream of [backend.stdout, backend.stderr]) {
      stream.on("data", chunk => { logs += chunk.toString(); });
    }
    let ready = false;
    let backendUrl;
    for (let attempt = 0; attempt < 100 && !ready; attempt++) {
      if (backend.exitCode !== null) throw new Error(`Backend E2E terminó: ${logs}`);
      const puerto = logs.match(/Activo en puerto (\d+)/)?.[1];
      if (puerto) backendUrl = `http://127.0.0.1:${puerto}`;
      try {
        const response = backendUrl && await fetch(`${backendUrl}/health`, { signal: AbortSignal.timeout(500) });
        ready = !!response?.ok;
      } catch { /* Aún arranca el proceso. */ }
      if (!ready) await new Promise(resolve => setTimeout(resolve, 50));
    }
    if (!ready) throw new Error(`Backend E2E no arrancó: ${logs}`);
    const fetchBackend = (route, url) => route.fetch({
      url: `${backendUrl}${url.pathname}${url.search}`,
      // El proxy de pruebas usa el origen loopback HTTP ya admitido por el servidor.
      headers: { ...route.request().headers(), origin: postgres ? "https://valquiriainc.com" : BACKEND_TEST_ORIGIN },
      maxRedirects: 0,
      timeout: 10_000
    });
    return { siteUrl, backendUrl, providerUrl, fetchBackend, providerCalls, stop,
      interrumpirProveedor: () => { proveedorCaído = true; } };
  } catch (error) {
    await stop();
    throw error;
  }
}

module.exports = { startHarness };
