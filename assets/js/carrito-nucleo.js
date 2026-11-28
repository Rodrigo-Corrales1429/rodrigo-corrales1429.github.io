export const LLAVE_CARRITO = 'vq_carrito_v2';
export const MARCA_CARRITO = 'vq_carrito_v2_iniciado';
const LLAVE_HISTORICA = 'vq_carrito_v1';
const esHistorico = valor => typeof valor === 'string' && valor.startsWith('historico:');
const requiereRevision = estado => ['corrupto', 'eliminado', 'desfasado'].includes(estado);

export function cantidadValida(valor) {
  const n = typeof valor === 'string' && /^\s*\d+\s*$/.test(valor) ? Number(valor) : valor;
  return Number.isSafeInteger(n) && n > 0 ? n : null;
}

/* Un solo registro contiene líneas y revisión. Web Locks serializa escritores
   del mismo origen. Sin lock o tras un error de almacenamiento, el documento
   continúa con una copia privada y nunca escribe ni vuelve a adoptar la antigua. */
export function crearNucleoCarrito({ almacen, bloquear, revisiones, esSku, tope, identidad = () => crypto.randomUUID() }) {
  if (!cantidadValida(tope)) throw new Error('Tope de carrito inválido');
  let estado = { revision: 'vacio', lineas: [], conciliaciones: [] };
  let persistente = !!almacen && typeof bloquear === 'function';
  let inicializado = false;
  let disponibilidad = almacen ? 'inicial' : 'inaccesible';
  let vistoV2 = false;

  function leer() {
    let crudo, marca, historico;
    try {
      if (!almacen) return { tipo: 'inaccesible' };
      crudo = almacen.getItem(LLAVE_CARRITO);
      marca = almacen.getItem(MARCA_CARRITO);
      if (crudo === null) {
        if (marca !== null || vistoV2) return { tipo: 'eliminado' };
        crudo = almacen.getItem(LLAVE_HISTORICA);
        if (crudo === null) return { tipo: 'inicial' };
        historico = true;
      } else {
        vistoV2 = true;
      }
    } catch { return { tipo: 'inaccesible' }; }
    let datos;
    try { datos = JSON.parse(crudo); } catch { return { tipo: 'corrupto' }; }

    if (historico) {
      if (!Array.isArray(datos)) return { tipo: 'corrupto' };
      const m = new Map();
      for (const it of datos) {
        const cantidad = cantidadValida(it?.cantidad);
        if (!it || !esSku(it.sku) || !cantidad) return { tipo: 'corrupto' };
        m.set(it.sku, Math.min(tope, (m.get(it.sku) || 0) + cantidad));
      }
      return { tipo: 'historico', datos: { revision: 'v1_pendiente',
        lineas: [...m].map(([sku, cantidad]) => ({ sku, cantidad })), conciliaciones: [] } };
    }
    if (!datos || typeof datos.revision !== 'string' || !Array.isArray(datos.lineas) ||
        !Array.isArray(datos.conciliaciones)) return { tipo: 'corrupto' };
    const skus = new Set();
    for (const l of datos.lineas) {
      if (!l || !esSku(l.sku) || skus.has(l.sku) || !cantidadValida(l.cantidad) ||
          typeof l.cantidad !== 'number' || l.cantidad > tope || typeof l.origen !== 'string') return { tipo: 'corrupto' };
      skus.add(l.sku);
    }
    return { tipo: 'migrado', datos };
  }

  function sincronizar(prelectura) {
    if (!inicializado || persistente) {
      inicializado = true;
      const leido = prelectura || leer();
      const anterior = disponibilidad;
      disponibilidad = leido.tipo;
      if (leido.tipo === 'inaccesible') persistente = false;
      if (leido.datos && (leido.datos.revision !== estado.revision || leido.tipo === 'historico')) {
        estado = leido.datos;
        return true;
      }
      return anterior !== disponibilidad;
    }
    return false;
  }

  const lista = () => estado.lineas.map(({ sku, cantidad }) => ({ sku, cantidad }));
  const snapshot = () => ({
    revision: estado.revision,
    items: lista(),
    lineas: estado.lineas.map(l => ({ ...l })),
    persistente: persistente && disponibilidad !== 'historico' && !requiereRevision(disponibilidad),
    disponibilidad
  });

  function marcar() {
    if (almacen.getItem(MARCA_CARRITO) !== '1') almacen.setItem(MARCA_CARRITO, '1');
    vistoV2 = true;
  }

  async function guardar(lineas, conciliaciones = estado.conciliaciones, exigePersistencia = false) {
    const nuevo = { revision: identidad(), lineas, conciliaciones };
    if (persistente) {
      try {
        // El marcador primero. Una interrupción deja un caso por revisar, nunca permiso para releer v1.
        marcar();
        if (revisiones) await revisiones.guardar(LLAVE_CARRITO, nuevo.revision);
        almacen.setItem(LLAVE_CARRITO, JSON.stringify(nuevo));
        disponibilidad = 'migrado';
      } catch {
        persistente = false;
        if (!requiereRevision(disponibilidad)) disponibilidad = 'solo_memoria';
      }
    }
    if (exigePersistencia && !persistente) return false;
    estado = nuevo;
    return true;
  }

  async function enSeccionCritica(trabajo) {
    let entro = false;
    const ejecutar = async () => {
      entro = true;
      if (persistente && revisiones) {
        try {
          const leido = await revisiones.leerVigente(LLAVE_CARRITO, leer,
            r => r.tipo === 'migrado' ? r.datos.revision : undefined);
          const visible = leido || leer();
          sincronizar(leido || (requiereRevision(visible.tipo) ? visible : { tipo: 'desfasado' }));
        } catch {
          sincronizar({ tipo: 'inaccesible' });
        }
      } else sincronizar();
      if (persistente) {
        if (disponibilidad === 'historico' || (disponibilidad === 'migrado' &&
            (esHistorico(estado.revision) || estado.lineas.some(l => esHistorico(l.origen))))) {
          await guardar(estado.lineas.map(l => !l.origen || esHistorico(l.origen) ? { ...l, origen: identidad() } : l));
        } else if (disponibilidad === 'migrado') {
          try { marcar(); }
          catch { persistente = false; disponibilidad = 'solo_memoria'; }
        }
      }
      return trabajo();
    };
    if (!persistente) return ejecutar();
    try { return await bloquear(ejecutar); }
    catch (error) {
      if (entro) throw error;
      persistente = false;
      return ejecutar();
    }
  }

  function preparar(ops) {
    if (!Array.isArray(ops) || !ops.length || ops.length > 20) return null;
    const normalizadas = [];
    for (const op of ops) {
      if (op?.tipo === 'reemplazar') {
        if (!Array.isArray(op.items) || op.items.length > 20) return null;
        const m = new Map();
        for (const it of op.items) {
          const cantidad = typeof it?.cantidad === 'number' ? cantidadValida(it.cantidad) : null;
          if (!it || !esSku(it.sku) || !cantidad) return null;
          const total = (m.get(it.sku) || 0) + cantidad;
          if (total > tope) return null;
          m.set(it.sku, total);
        }
        normalizadas.push({ tipo: op.tipo, items: m });
        continue;
      }
      if (!op || !esSku(op.sku) || !['agregar', 'fijar', 'restar', 'quitar'].includes(op.tipo)) return null;
      const cantidad = op.tipo === 'quitar' || (op.tipo === 'fijar' && op.cantidad === 0)
        ? 0 : (typeof op.cantidad === 'number' ? cantidadValida(op.cantidad) : null);
      if (cantidad === null || cantidad > tope) return null;
      normalizadas.push({ ...op, cantidad });
    }
    return normalizadas;
  }

  function aplicar(ops, revision) {
    return enSeccionCritica(async () => {
      const antes = snapshot();
      const fallar = motivo => ({ ok: false, aplicado: false, motivo, antes, despues: antes, detalles: [] });
      if (requiereRevision(disponibilidad)) return fallar('carrito_por_revisar');
      if (revision !== undefined && revision !== antes.revision) return fallar('revision');
      const plan = preparar(ops);
      if (!plan) return fallar('cantidad_o_sku');

      const m = new Map(estado.lineas.map(l => [l.sku, l]));
      const detalles = [];
      function fijar(sku, cantidad) {
        if (!cantidad) { m.delete(sku); return; }
        const anterior = m.get(sku);
        if (anterior?.cantidad === cantidad) return;
        const origen = anterior && cantidad > anterior.cantidad ? anterior.origen : identidad();
        m.set(sku, { sku, cantidad, origen });
      }
      for (const op of plan) {
        if (op.tipo === 'reemplazar') {
          for (const [sku] of m) if (!op.items.has(sku)) fijar(sku, 0);
          for (const [sku, cantidad] of op.items) fijar(sku, cantidad);
          continue;
        }
        const anterior = m.get(op.sku)?.cantidad || 0;
        const total = {
          agregar: Math.min(tope, anterior + op.cantidad),
          restar: Math.max(0, anterior - op.cantidad),
          fijar: op.cantidad,
          quitar: 0
        }[op.tipo];
        fijar(op.sku, total);
        const aplicada = Math.abs(total - anterior);
        detalles.push({ sku: op.sku, tipo: op.tipo, total, solicitada: op.cantidad, aplicada,
          motivo: op.tipo === 'agregar' && aplicada < op.cantidad ? 'tope' : null });
      }
      const lineas = [...m.values()];
      const aplicado = lineas.length !== estado.lineas.length || lineas.some((l, i) => l !== estado.lineas[i]);
      if (aplicado) await guardar(lineas);
      const motivo = detalles.find(it => it.motivo)?.motivo || null;
      return { ok: !motivo, aplicado, motivo, antes, despues: snapshot(), detalles };
    });
  }

  function conciliar(folio, compra) {
    return enSeccionCritica(async () => {
      if (requiereRevision(disponibilidad)) return { aplicada: false, revisar: true };
      if (estado.conciliaciones.includes(folio)) return { aplicada: false, revisar: false };
      if (!persistente || !compra?.persistente || !Array.isArray(compra.lineas) ||
          !compra.lineas.length || esHistorico(compra.revision)) return { aplicada: false, revisar: true };

      const pagadas = new Map();
      for (const l of compra.lineas) {
        if (!l || !esSku(l.sku) || pagadas.has(l.sku) || !Number.isSafeInteger(l.cantidad) ||
            l.cantidad <= 0 || typeof l.origen !== 'string' || esHistorico(l.origen)) return { aplicada: false, revisar: true };
        pagadas.set(l.sku, l);
      }
      let revisar = false;
      let aplicada = false;
      const lineas = [];
      for (const l of estado.lineas) {
        const pagada = pagadas.get(l.sku);
        if (!pagada) { lineas.push(l); continue; }
        // Sólo una adición conserva el origen. Reducción y recreación cambian
        // ese origen, pues ya no sabemos qué unidades siguen siendo las de la compra.
        if (l.origen !== pagada.origen || l.cantidad < pagada.cantidad) {
          revisar = true;
          lineas.push(l);
          continue;
        }
        aplicada = true;
        const cantidad = l.cantidad - pagada.cantidad;
        if (cantidad) lineas.push({ ...l, cantidad, origen: identidad() });
      }
      const conciliaciones = [...estado.conciliaciones.slice(-127), folio];
      if (!await guardar(lineas, conciliaciones, true)) return { aplicada: false, revisar: true };
      return { aplicada, revisar };
    });
  }

  return {
    sincronizar, lista, snapshot, aplicar, conciliar,
    prepararSnapshot: () => enSeccionCritica(snapshot),
    reiniciar: () => enSeccionCritica(() => requiereRevision(disponibilidad) && guardar([], [], true)),
    get porRevisar() { return requiereRevision(disponibilidad); },
    get persistente() { return persistente; },
    piezas() { return estado.lineas.reduce((n, l) => n + l.cantidad, 0); }
  };
}
