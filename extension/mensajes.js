/**
 * Une la página de la MGA con el panel lateral. El panel decide y muestra, y
 * aquí se lee y se escribe. Si el panel se cierra, se deja de escribir.
 */
(() => {
  const C = globalThis.CargaMga;
  if (window.top !== window) return;

  /** La última comparación de esta página. Escribir parte de ella, y se pierde al recargar. */
  let comparacion = null;
  let trabajando = false;

  /** Cambia en cada carga: así el panel sabe que se recargó y olvida lo que mostraba. */
  const carga = crypto.randomUUID();

  /** El capítulo de esta pantalla, o null si todavía no se sabe llenar. */
  const capitulo = () => Object.keys(C.pantallas).find((nombre) => C.pantallas[nombre].estaAqui()) ?? null;

  const pantalla = () => ({
    carga,
    titulo: document.title.split(" - ")[0].trim(),
    proyecto: { id: new URLSearchParams(location.search).get("ProjectId"), nombre: C.nombreDelProyecto() },
    capitulo: capitulo(),
  });

  chrome.runtime.onMessage.addListener((mensaje, _quien, responder) => {
    if (mensaje?.tipo === "pantalla") responder(pantalla());
  });

  chrome.runtime.onConnect.addListener((puerto) => {
    if (puerto.name !== "cargue") return;
    let detener = false;
    let abierto = true;
    puerto.onDisconnect.addListener(() => {
      detener = true;
      abierto = false;
    });
    const decir = (mensaje) => abierto && puerto.postMessage(mensaje);
    const control = { avance: (texto) => decir({ avance: texto }), detenido: () => detener };

    async function comparar(datos) {
      comparacion = null;
      const llenador = C.pantallas[capitulo()];
      if (!llenador) throw new C.Freno("Hugo no llena esta pantalla.");
      const filas = await llenador.comparar(datos, control);
      comparacion = { datos, filas, llenador };
      return { filas: filas.map(llenador.mostrar) };
    }

    async function escribir() {
      if (!comparacion) throw new C.Freno("Primero hay que comparar.");
      const { datos, filas, llenador } = comparacion;
      const { escritas, freno } = await llenador.escribirFaltantes(filas, control);
      detener = !abierto;
      try {
        // Se vuelve a leer todo, no solo lo escrito: al final se muestra lo que hay en la pantalla.
        return { ...(await comparar(datos)), escritas, freno };
      } catch (error) {
        // El motivo por el que se paró importa más que no haber podido releer.
        throw new C.Freno(`Se escribieron ${escritas} y no se pudo volver a comparar. ${freno ?? ""} ${error.message}`);
      }
    }

    puerto.onMessage.addListener(async (mensaje) => {
      if (mensaje.accion === "detener") {
        detener = true;
        return;
      }
      if (trabajando) return decir({ error: "Ya hay un cargue en curso en esta página." });
      trabajando = true;
      detener = false;
      try {
        decir({ fin: mensaje.accion === "escribir" ? await escribir() : await comparar(mensaje.datos) });
      } catch (error) {
        comparacion = null;
        decir({ error: error instanceof C.Freno ? error.message : `Algo falló y no se siguió: ${error.message}` });
      } finally {
        trabajando = false;
      }
    });
  });
})();
