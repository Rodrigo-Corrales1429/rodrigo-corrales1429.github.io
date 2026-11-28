/*
 * WebKit puede conceder Web Locks antes de propagar localStorage entre
 * procesos. IndexedDB guarda sólo la revisión publicada para poder comparar
 * el dato visible con el que dejó el último escritor bajo el mismo lock.
 */
export function crearRevisionesLocales(idb) {
  let apertura;
  function abrir() {
    if (!apertura) apertura = new Promise((resolve, reject) => {
      if (!idb) { reject(new Error('revision_no_disponible')); return; }
      const req = idb.open('vq_revisiones_locales', 1);
      req.onupgradeneeded = () => req.result.createObjectStore('revisiones');
      req.onsuccess = () => resolve(req.result);
      req.onerror = req.onblocked = () => reject(new Error('revision_no_disponible'));
    });
    return apertura;
  }

  async function operar(modo, fn) {
    const db = await abrir();
    return new Promise((resolve, reject) => {
      const tx = db.transaction('revisiones', modo);
      const req = fn(tx.objectStore('revisiones'));
      tx.oncomplete = () => resolve(req.result);
      tx.onabort = tx.onerror = () => reject(new Error('revision_no_disponible'));
    });
  }

  return {
    guardar(clave, revision) { return operar('readwrite', s => s.put(revision, clave)); },
    async leerVigente(clave, leer, revision) {
      const esperada = await operar('readonly', s => s.get(clave));
      let valor = leer();
      if (esperada === undefined) return valor;
      // La espera sólo deja propagar la copia. Nunca se acepta por tiempo transcurrido.
      for (let i = 0; i < 12 && revision(valor) !== esperada; i++) {
        await new Promise(resolve => setTimeout(resolve, 10));
        valor = leer();
      }
      return revision(valor) === esperada ? valor : null;
    }
  };
}
