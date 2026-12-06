"use strict";

const crypto = require("node:crypto");
const { withTransaction } = require("../db/transaction");

async function auditarAlta(client, id, source) {
  await client.query(`INSERT INTO audit_events (id, entity_type, entity_id, new_state, actor, reason)
    VALUES ($1,'lead',$2,'new','system',$3)`, [crypto.randomUUID(), id, source]);
}

async function verificarEscritura(pool) {
  const { rows } = await pool.query(`SELECT
    has_table_privilege('leads', 'SELECT') AND has_table_privilege('leads', 'INSERT')
    AND has_table_privilege('audit_events', 'INSERT') AS apto,
    (SELECT source FROM leads LIMIT 1) AS ejemplo`);
  if (!rows[0]?.apto) throw new Error("escritura_leads_no_disponible");
}

function presentar(row) {
  return { id: row.public_folio, fecha: row.created_at, division: row.division,
    resumen: row.summary, nombre: row.contact_name,
    contacto: [row.contact_phone, row.contact_email].filter(Boolean).join(" · ") || null,
    urgencia: row.urgency };
}

async function registrar(pool, lead, { clave, webHook, aviso }) {
  return withTransaction(pool, async client => {
    const { rows } = await client.query(`INSERT INTO leads
      (id,legacy_source_key,public_folio,source,division,contact_name,contact_phone,contact_email,summary,urgency)
      VALUES ($1,$2,$3,'advisor',$4,$5,$6,$7,$8,$9)
      ON CONFLICT (legacy_source_key) DO NOTHING RETURNING *`,
    [crypto.randomUUID(), clave, lead.id, lead.division, lead.nombre, lead.telefono,
      lead.correo, lead.resumen, lead.urgencia]);
    const guardado = rows[0];
    if (!guardado) {
      const existente = await client.query("SELECT * FROM leads WHERE legacy_source_key=$1 AND source='advisor'", [clave]);
      if (!existente.rows[0]) throw new Error("interes_no_confirmado");
      return presentar(existente.rows[0]);
    }

    await auditarAlta(client, guardado.id, lead.telefono || lead.correo ? "advisor_contacto_autorizado" : "advisor");
    const canales = [webHook && "leads_webhook", aviso && "notice"].filter(Boolean);
    for (const canal of canales) {
      await client.query(`INSERT INTO outbox
        (id,lead_id,entity_version,event_type,channel,dedupe_key,event_data)
        VALUES ($1,$2,1,'lead',$3,$4,$5)`, [crypto.randomUUID(), guardado.id, canal,
        `lead:${guardado.id}:${canal}`, { folio: lead.id, division: lead.division, urgencia: lead.urgencia }]);
    }
    return presentar(guardado);
  });
}

async function listar(pool) {
  const { rows } = await pool.query(`SELECT * FROM leads
    WHERE source='advisor' ORDER BY created_at DESC,id DESC LIMIT 200`);
  return rows.map(presentar);
}

module.exports = { auditarAlta, verificarEscritura, registrar, listar, presentar };
