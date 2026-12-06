"use strict";

// Inicia su propio PostgreSQL con datos y certificados sintéticos. No lee DATABASE_URL.
const assert = require("node:assert/strict");
const { execFileSync } = require("node:child_process");
const { randomBytes } = require("node:crypto");
const fs = require("node:fs");
const net = require("node:net");
const os = require("node:os");
const path = require("node:path");
const { performance } = require("node:perf_hooks");
const { Pool } = require("pg");
const { poolConfig } = require("../db/pool");
const { parameters, verifyConfiguration } = require("./test-postgresql-tls");

async function freePort() {
  const server = net.createServer();
  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const { port } = server.address();
      server.close(error => error ? reject(error) : resolve(port));
    });
  });
}

async function main() {
  verifyConfiguration();
  const port = await freePort();
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "vq-tls-"));
  const file = name => path.join(dir, name);
  const write = (name, value) => fs.writeFileSync(file(name), value, { mode: 0o600 });
  const pg = name => path.join(process.env.PG_BIN || "", name);
  function run(cmd, args) {
    return execFileSync(cmd, args, { cwd: dir, env: { PATH: process.env.PATH, LC_ALL: "C" },
      stdio: ["ignore", "pipe", "pipe"], timeout: 30000, encoding: "utf8" });
  }
  const openssl = args => run("openssl", args);
  const password = randomBytes(24).toString("hex");
  const url = `postgresql://fixture:${password}@localhost:${port}/postgres`;
  let running = false;
  function start(cert) {
    if (cert) fs.copyFileSync(file(cert), file("cluster/server.crt"));
    run(pg("pg_ctl"), ["-D", "cluster", "-l", file("postgres.log"), "-w", "start", "-o",
      `-p ${port} -c listen_addresses=localhost -c unix_socket_directories='' -c ssl=${cert ? "on" : "off"}`]);
    running = true;
  }
  function stop(mode = "fast") {
    run(pg("pg_ctl"), ["-D", "cluster", "-w", "stop", "-m", mode]);
    running = false;
  }
  async function query(config, sql = "SELECT 1") {
    const pool = new Pool(config);
    try { return (await pool.query(sql)).rows; }
    finally { await pool.end(); }
  }
  try {
    const version = run(pg("postgres"), ["--version"]).trim();
    assert.match(version, /PostgreSQL\) 18\./);
    console.log(version);
    write("password", password + "\n");
    run(pg("initdb"), ["-D", "cluster", "-U", "fixture", "--no-locale", "--auth-local=trust",
      "--auth-host=scram-sha-256", "--pwfile=password"]);
    openssl(["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-keyout", "ca.key", "-out", "ca.crt",
      "-days", "2", "-subj", "/CN=Valquiria test CA"]);
    openssl(["req", "-newkey", "rsa:2048", "-nodes", "-keyout", "cluster/server.key", "-out", "server.csr", "-subj", "/CN=localhost"]);
    openssl(["req", "-new", "-x509", "-key", "cluster/server.key", "-out", "self.crt", "-days", "2", "-subj", "/CN=localhost"]);
    write("index", "");
    write("serial", "01\n");
    write("authority.cnf", `[ca]
default_ca = local
[local]
database = index
new_certs_dir = .
serial = serial
private_key = ca.key
certificate = ca.crt
default_md = sha256
default_days = 2
policy = names
unique_subject = no
[names]
commonName = supplied
[valid]
subjectAltName = DNS:localhost
extendedKeyUsage = serverAuth
[wrong]
subjectAltName = DNS:other.invalid
extendedKeyUsage = serverAuth
`);
    function sign(out, extension, extra = []) {
      openssl(["ca", "-batch", "-notext", "-config", "authority.cnf", "-in", "server.csr", "-out", out,
        "-extensions", extension, ...extra]);
    }
    sign("valid.crt", "valid");
    sign("wrong.crt", "wrong");
    sign("expired.crt", "valid", ["-startdate", "200101000000Z", "-enddate", "210101000000Z"]);
    fs.chmodSync(file("cluster/server.key"), 0o600);
    const strict = poolConfig({ url, environment: "production", caFile: file("ca.crt"), connectTimeoutMs: 750, poolMax: 1 });
    // La guarda de DNS se prueba aparte. Aquí se ensaya exclusivamente el transporte con PostgreSQL local.
    const privateTransport = { ...strict, ssl: poolConfig(parameters).ssl };
    const sslQuery = "SELECT ssl,version FROM pg_stat_ssl WHERE pid=pg_backend_pid()";
    start("valid.crt");
    const [encrypted] = await query(strict, sslQuery);
    assert.equal(encrypted.ssl, true);
    assert.match(encrypted.version, /^TLSv1\.[23]$/);
    console.log("PASS certificado y nombre válidos, pg_stat_ssl", encrypted.version);
    await assert.rejects(() => query({ ...strict, connectionString: url.replace(password, "incorrecta") }), { code: "28P01" });
    console.log("PASS credenciales inválidas rechazadas");
    for (const [tag, config] of [["verify-full", strict], ["render-internal", privateTransport]]) {
      const samples = [];
      for (let i = 0; i < 12; i++) {
        const begin = performance.now();
        await query(config, sslQuery);
        samples.push(performance.now() - begin);
      }
      samples.sort((a, b) => a - b);
      console.log(`Latencia local ${tag}, conexión + SELECT n=12, p50=${samples[5].toFixed(1)} ms, p95=${samples[11].toFixed(1)} ms`);
    }
    const limited = new Pool(strict);
    limited.on("error", () => {}); // El servidor desechable se interrumpe deliberadamente.
    try {
      const held = await limited.connect();
      try {
        await assert.rejects(limited.connect(), /timeout/i);
        console.log("PASS pool agotado, espera limitada");
      } finally { held.release(); }
      await limited.query("CREATE TABLE tls_probe (id integer PRIMARY KEY)");
      await limited.query("INSERT INTO tls_probe VALUES (1)");
      stop("immediate");
      await assert.rejects(limited.query("SELECT 1"));
      start("valid.crt");
      assert.equal((await limited.query("SELECT id FROM tls_probe")).rows[0].id, 1);
      console.log("PASS desconexión, reinicio inmediato y recuperación del dato confirmado");
    } finally { await limited.end(); }
    stop();
    for (const [cert, code] of [["wrong.crt", "ERR_TLS_CERT_ALTNAME_INVALID"], ["expired.crt", "CERT_HAS_EXPIRED"],
      ["self.crt", "DEPTH_ZERO_SELF_SIGNED_CERT"]]) {
      start(cert);
      await assert.rejects(() => query(strict), { code });
      if (cert === "self.crt") assert.equal((await query(privateTransport, sslQuery))[0].ssl, true);
      console.log("PASS", code, cert === "self.crt" ? "(excepción cifrada confirmada en pg_stat_ssl)" : "");
      stop();
    }
    start(null);
    for (const config of [strict, privateTransport]) {
      await assert.rejects(() => query(config), /does not support SSL/);
    }
    console.log("PASS ambos clientes rechazan un servidor que sólo ofrece texto plano");
  } finally {
    if (running) stop();
    console.log("Directorio privado del ensayo", dir);
  }
}

main().catch(error => {
  const label = typeof error.code === "string" && /^[A-Z0-9_]{1,48}$/.test(error.code) ? error.code : error.name;
  console.error("Ensayo TLS fallido", label, error instanceof assert.AssertionError ? error.operator : "");
  process.exitCode = 1;
});
