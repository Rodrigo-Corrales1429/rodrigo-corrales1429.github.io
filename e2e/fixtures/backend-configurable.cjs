"use strict";

// Proceso hijo de integración. Sólo la prueba local controla la configuración por IPC.
process.on("message", habilitar => {
  if (habilitar === true) process.env.MP_ACCESS_TOKEN = "fixture-only";
  else if (habilitar === false) delete process.env.MP_ACCESS_TOKEN;
  process.send({ habilitado: !!process.env.MP_ACCESS_TOKEN });
});
require("../../server.js");
