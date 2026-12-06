-- Aditiva. Conserva las filas existentes y clasifica formularios ya captados.
ALTER TABLE leads ADD COLUMN source text NOT NULL DEFAULT 'legacy'
  CHECK (source IN ('legacy', 'web', 'advisor'));
ALTER TABLE leads ADD COLUMN division text;
ALTER TABLE leads ADD COLUMN public_folio text UNIQUE;

UPDATE leads SET source = 'web'
WHERE starts_with(summary, 'VALQUIRIA WEB — NUEVO PROSPECTO' || chr(10));

CREATE INDEX leads_source_recientes ON leads (source, created_at DESC, id DESC);
