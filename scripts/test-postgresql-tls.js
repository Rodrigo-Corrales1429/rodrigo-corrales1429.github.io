"use strict";

// Matriz sin red para ejecutar por separado o antes del ensayo con PostgreSQL 18.
const assert = require("node:assert/strict");
const { Client } = require("pg");
const { poolConfig } = require("../db/pool");

const internalHost = "dpg-sintetico-a";
const parameters = {
  url: `postgresql://prueba@${internalHost}/sintetica`, environment: "production",
  tls: "render-internal", render: "true", renderServiceId: "srv-sintetico",
  approvedServiceId: "srv-sintetico", renderInternalHost: internalHost
};

function verifyConfiguration() {
  const internal = new Client(poolConfig(parameters));
  assert.deepEqual(internal.ssl, { rejectUnauthorized: false, minVersion: "TLSv1.2" });
  assert.equal(internal.host, internalHost);
  assert.equal(internal.port, 5432);
  for (const change of [
    { environment: "development" }, { environment: undefined }, { render: "false" }, { renderServiceId: "" },
    { renderInternalHost: undefined }, { renderInternalHost: "dpg-otra-a" }, { caFile: "no-debe-leerse" },
    { renderServiceId: "srv-preview" }, { approvedServiceId: undefined },
    { url: `postgresql://prueba@${internalHost}:15432/sintetica` },
    { url: `postgresql://prueba@${internalHost}/sintetica?application_name=otro` }
  ]) assert.throws(() => poolConfig({ ...parameters, ...change }));
  for (const host of ["127.0.0.1", "localhost", "dpg-otro-a.example", "::1"]) {
    assert.throws(() => poolConfig({ ...parameters, renderInternalHost: host,
      url: `postgresql://prueba@${host.includes(":") ? `[${host}]` : host}/sintetica` }));
  }
  const defaults = new Client(poolConfig({ ...parameters, tls: undefined }));
  assert.equal(defaults.ssl.rejectUnauthorized, true);
  const url = `${parameters.url}?sslmode=disable`;
  assert.equal(new Client({ connectionString: url, ssl: { rejectUnauthorized: true } }).ssl, false);
  for (const tls of [undefined, "render-internal"]) assert.throws(() => poolConfig({ ...parameters, url, tls }));
  console.log("PASS configuración del destino, puerto fijo, alcance por proceso, verify-full predeterminado y precedencia SSL del driver");
}

if (require.main === module) verifyConfiguration();
module.exports = { parameters, verifyConfiguration };
