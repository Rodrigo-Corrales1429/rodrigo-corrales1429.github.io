// Draco no instala un handler de error en sus workers. Rechazar sus tareas
// permite que GLTFLoader active el fallback existente en vez de quedar colgado.
const protegidos = new WeakSet();
export function protegerWorkerDraco(worker, retirar) {
  if (protegidos.has(worker)) return worker;
  protegidos.add(worker);
  worker.addEventListener('error', event => {
    const error = new Error('Decodificador 3D no disponible');
    for (const callback of Object.values(worker._callbacks || {})) callback.reject(error);
    retirar(worker);
    worker.terminate();
    // El error ya tiene una salida controlada por GLTFLoader/pedirMalla.
    event.preventDefault();
  });
  return worker;
}
