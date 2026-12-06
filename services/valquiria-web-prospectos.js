"use strict";

const { minimizar, sinTarjetas } = require("../assets/js/pii-comercial.js");
const { oferta } = require("./valquiria-web");
const { withTransaction } = require("../db/transaction");
const { auditarAlta, verificarEscritura } = require("./intereses");

const etiqueta = "VALQUIRIA WEB — NUEVO PROSPECTO";
const prefijo = etiqueta + "\n";
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const paquetes = new Set(["orientacion", ...oferta().planes.map(plan => plan.id)]);
const correo = /^[^\s@<>]+@[^\s@<>.]+(?:\.[^\s@<>.]+)+$/;
const teléfono = /^(?:\+?52[\s.-]*)?(?:\(\d{2,3}\)|\d)[\d\s.-]*$/;
const rutasCampo = ["nombre", "negocio", "giro", "contacto", "paquete", "descripcion", "sitio", "clave", "consentimiento"];

function textoSeguro(text, max, min = 1) {
  if (typeof text !== "string" || text.length > max) return null;
  if (/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F\u202A-\u202E\u2066-\u2069]/u.test(text)) return null;
  const normal = text.trim().replace(/\s+/gu, " ");
  return normal.length >= min && sinTarjetas(normal) === normal ? normal : null;
}

function validar(body) {
  if (!body || Array.isArray(body) || typeof body !== "object" || Object.keys(body).some(k => !rutasCampo.includes(k))) {
    return { error: "Revisa los datos de la solicitud." };
  }
  if (body.sitio !== "" || typeof body.clave !== "string" || !uuid.test(body.clave)) {
    return { error: "No se pudo validar la solicitud. Recarga la página e intenta de nuevo." };
  }
  const { nombre, negocio, giro, descripcion, contacto } = {
    nombre: textoSeguro(body.nombre, 80), negocio: textoSeguro(body.negocio, 100),
    giro: textoSeguro(body.giro, 100), descripcion: textoSeguro(body.descripcion, 800, 10),
    contacto: textoSeguro(body.contacto, 120)
  };
  if (!nombre || !negocio || !giro || !descripcion || !paquetes.has(body.paquete)) {
    return { error: "Completa todos los campos y describe el proyecto en al menos 10 caracteres. Evita incluir datos financieros." };
  }
  if (body.consentimiento !== true) return { campo: "consentimiento", error: "Acepta el aviso de privacidad para continuar." };
  const dígitos = contacto?.replace(/\D/g, "");
  const esTeléfono = contacto && teléfono.test(contacto) &&
    (dígitos.length === 10 || (dígitos.length === 12 && dígitos.startsWith("52")));
  const esCorreo = contacto && correo.test(contacto);
  if (!esTeléfono && !esCorreo) return { campo: "contacto", error: "Escribe un WhatsApp mexicano con 10 dígitos o un correo válido." };
  const resumen = prefijo + JSON.stringify({
    negocio: minimizar(negocio), giro: minimizar(giro), descripcion: minimizar(descripcion),
    paquete: body.paquete, consentimiento: "formulario-web-v1"
  });
  return { id: body.clave.toLowerCase(), nombre, resumen,
    teléfono: esTeléfono ? (dígitos.length === 10 ? "52" + dígitos : dígitos) : null,
    correo: esCorreo ? contacto : null };
}

async function guardar(pool, lead) {
  const datos = [lead.id, lead.nombre, lead.teléfono, lead.correo, lead.resumen];
  return withTransaction(pool, async client => {
    const creado = (await client.query(`INSERT INTO leads (id, contact_name, contact_phone, contact_email, summary, source)
      VALUES ($1, $2, $3, $4, $5, 'web') ON CONFLICT (id) DO NOTHING RETURNING id`, datos)).rowCount === 1;
    if (creado) {
      await auditarAlta(client, lead.id, "web");
      return { creado };
    }
    const existente = (await client.query(`SELECT id FROM leads WHERE id=$1 AND contact_name=$2
      AND contact_phone IS NOT DISTINCT FROM $3 AND contact_email IS NOT DISTINCT FROM $4 AND summary=$5 AND source='web'`, datos)).rowCount === 1;
    return existente ? { creado: false } : { conflicto: true };
  });
}

async function listar(pool) {
  const { rows } = await pool.query(`SELECT id, contact_name, contact_phone, contact_email, summary, state, created_at
    FROM leads WHERE source='web' ORDER BY created_at DESC, id DESC LIMIT 50`);
  return rows.map(({ summary, ...datos }) => {
    try {
      if (summary.startsWith(prefijo)) {
        const { negocio, giro, descripcion, paquete, consentimiento } = JSON.parse(summary.slice(prefijo.length));
        return { ...datos, negocio, giro, descripcion, paquete, consentimiento };
      }
    } catch { /* La fila histórica sigue visible para revisión. */ }
    return { ...datos, descripcion: "Resumen histórico pendiente de revisión." };
  });
}

function abrirBandeja(url) {
  const { createPool } = require("../db/pool");
  const { testDatabaseUrl, assertDisposableTestDatabase } = require("../db/test-target");
  const prueba = process.env.NODE_ENV === "test";
  const pool = createPool({
    url: prueba ? testDatabaseUrl() : url,
    tls: process.env.VALQUIRIA_WEB_DATABASE_TLS ?? process.env.DATABASE_TLS,
    caFile: process.env.VALQUIRIA_WEB_DATABASE_CA_FILE ?? process.env.DATABASE_CA_FILE,
    poolMax: 2
  });
  async function destinoVerificado() {
    if (prueba) await assertDisposableTestDatabase(pool);
    return pool;
  }
  return {
    ready: async () => verificarEscritura(await destinoVerificado()),
    guardarProspectoWeb: async lead => guardar(await destinoVerificado(), lead),
    listarProspectosWeb: async () => listar(await destinoVerificado()),
    close: () => pool.end()
  };
}

module.exports = { etiqueta, validar, guardar, listar, abrirBandeja };
