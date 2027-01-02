/**
 * El panel de Hugo: escoger el proyecto, ver qué le falta y pedir el llenado de
 * la pantalla que la persona tiene abierta en la MGA. Usa la sesión que ya
 * tiene en Hugo y no ve ninguna contraseña.
 */
(() => {
  const C = globalThis.CargaMga;
  const VERSION = chrome.runtime.getManifest().version;
  const MGA = "https://mga-temp.dnp.gov.co";
  const $ = (id) => document.getElementById(id);

  const ESTADOS = {
    nueva: ["Falta en la MGA", ""],
    sinCostos: ["Está sin costos en la MGA", ""],
    igual: ["Igual", "bien"],
    distinta: ["Distinta, no se toca", "alerta"],
    sobrante: ["Está en la MGA y no en Hugo", "alerta"],
  };

  const e = {
    origen: $("origen").value,
    sesion: "cargando", // cargando | lista | falta | error
    motivo: "",
    proyectos: [],
    versionNueva: "", // la que ofrece Hugo, si es más nueva que esta
    elegido: null, // un proyecto de la lista, o el de un archivo de prueba
    datos: null,
    errorDatos: "",
    pestana: null,
    mga: null, // lo que dice la página: título, proyecto abierto y el capítulo de la pantalla
    vinculos: {}, // id del proyecto en la MGA → id en Hugo, confirmados por la persona
    filas: null,
    comparada: "", // página y proyecto que ya se compararon solos
    estado: ["", ""],
    puerto: null,
  };

  /* ------------------------------- Hugo ------------------------------- */

  class SinSesion extends Error {}

  async function pedir(ruta) {
    let r;
    try {
      r = await fetch(e.origen + ruta, { credentials: "include", redirect: "manual", cache: "no-store" });
    } catch {
      throw new Error("No se pudo conectar con Hugo. Revisa la conexión.");
    }
    // Sin sesión Hugo manda a la pantalla de entrada. No se sigue: aquí no serviría de nada.
    if (r.type === "opaqueredirect") throw new SinSesion();
    if (!r.ok) throw new Error(r.status === 404 ? "Hugo no encontró lo que se pidió. Puede que esta función no esté publicada." : "Hugo respondió con un error. Intenta de nuevo.");
    return r.text();
  }

  async function cargarProyectos() {
    const origen = e.origen;
    e.sesion = "cargando";
    pintar();
    try {
      const { proyectos, extension } = JSON.parse(await pedir("/api/cargue-mga/proyectos"));
      if (origen !== e.origen) return;
      e.versionNueva = C.esMasNueva(extension, VERSION) ? extension : "";
      e.proyectos = proyectos;
      e.sesion = "lista";
      reconocer();
    } catch (error) {
      if (origen !== e.origen) return;
      e.sesion = error instanceof SinSesion ? "falta" : "error";
      e.motivo = error.message;
    }
    pintar();
  }

  const nombreVisible = (p) => p.nombreCorto ?? p.nombre;

  function lugar(p) {
    const municipios = p.municipios ?? [];
    const cuales = municipios.length > 2 ? `${municipios.length} municipios` : municipios.join(" y ");
    return [cuales, p.departamento].filter(Boolean).join(", ");
  }

  async function elegir(proyecto) {
    soltar();
    Object.assign(e, { elegido: proyecto, datos: null, errorDatos: "" });
    pintar();
    try {
      const { datos, errores } = C.leerArchivo(await pedir(`/api/cargue-mga/proyectos/${proyecto.id}`));
      if (e.elegido !== proyecto) return;
      e.datos = datos;
      e.errorDatos = errores.join(" ");
    } catch (error) {
      if (e.elegido !== proyecto) return;
      if (error instanceof SinSesion) e.sesion = "falta";
      e.errorDatos = error.message;
    }
    pintar();
    compararSolo();
  }

  /** Abre solo el proyecto que ya se sabe cuál es: por su ID de la MGA o porque la persona lo confirmó. */
  function reconocer() {
    const id = e.mga?.proyecto.id;
    if (e.elegido || !id || e.sesion !== "lista") return;
    const conocidos = e.proyectos.filter((p) => p.id === e.vinculos[id] || p.idMga === id);
    if (conocidos.length === 1) elegir(conocidos[0]);
  }

  /* ------------------------------- MGA -------------------------------- */

  function esElMismo() {
    if (!e.elegido || !e.mga?.proyecto.id) return false;
    return (
      e.elegido.idMga === e.mga.proyecto.id ||
      e.vinculos[e.mga.proyecto.id] === e.elegido.id ||
      C.normalizar(e.elegido.nombre) === C.normalizar(e.mga.proyecto.nombre)
    );
  }

  /** La pantalla Nuevo proyecto: todavía no hay nada que confirmar, porque el proyecto no existe. */
  const esNuevo = () => e.mga?.capitulo === "nuevoProyecto";
  const sePuedeLlenar = () => Boolean(e.mga?.capitulo && (esNuevo() || esElMismo()) && e.datos?.capitulos[e.mga.capitulo]);

  /** Nuevo proyecto se compara solo: es leer unos campos, sin abrir ventanas. Una vez por página y proyecto. */
  function compararSolo() {
    const cual = `${e.mga?.carga} ${e.elegido?.id}`;
    if (e.puerto || e.comparada === cual || !esNuevo() || !sePuedeLlenar()) return;
    e.comparada = cual;
    trabajar({ accion: "comparar", datos: e.datos });
  }

  async function mirarPestana() {
    if (e.puerto) return;
    const [activa] = await chrome.tabs.query({ active: true, currentWindow: true });
    // `url` solo llega si la pestaña es de un sitio permitido en el manifest.
    const pestana = activa?.url?.startsWith(`${MGA}/`) ? activa : null;
    let mga = null;
    if (pestana) {
      try {
        mga = await chrome.tabs.sendMessage(pestana.id, { tipo: "pantalla" });
      } catch {
        // La página estaba abierta desde antes de instalar o actualizar la extensión.
        mga = { sinConexion: true, proyecto: { id: null, nombre: "" } };
      }
    }
    if (JSON.stringify([e.pestana?.id, e.mga]) !== JSON.stringify([pestana?.id, mga])) soltar();
    Object.assign(e, { pestana, mga });
    reconocer();
    pintar();
    compararSolo();
  }

  /** Olvida la comparación: cambió la página o el proyecto y ya no vale. */
  function soltar() {
    e.filas = null;
    e.estado = ["", ""];
  }

  const cuantas = (...estados) => (e.filas ?? []).filter((f) => estados.includes(f.estado)).length;

  function resumen({ escritas, freno }) {
    const partes = [`${cuantas("igual")} igual${cuantas("igual") === 1 ? "" : "es"}`, `${cuantas("nueva", "sinCostos")} por llenar`];
    if (cuantas("distinta")) partes.push(`${cuantas("distinta")} con otro valor`);
    if (cuantas("sobrante")) partes.push(`${cuantas("sobrante")} que no están en Hugo`);
    const texto = `${partes.join(", ")}.`;
    if (freno) return [`Se paró. ${freno} Llenadas: ${escritas}. ${texto}`, "alerta"];
    if (escritas !== undefined) return [`Listo. ${texto} Revisa y guarda en la MGA.`, "bien"];
    return [texto, ""];
  }

  function trabajar(mensaje) {
    const puerto = chrome.tabs.connect(e.pestana.id, { name: "cargue" });
    e.puerto = puerto;
    const terminar = (estado, filas) => {
      if (e.puerto !== puerto) return;
      e.puerto = null;
      e.filas = filas;
      e.estado = typeof estado === "function" ? estado() : estado;
      puerto.disconnect();
      pintar();
    };
    puerto.onMessage.addListener((m) => {
      if (m.avance) e.estado = [m.avance, ""];
      if (m.fin) return terminar(() => resumen(m.fin), m.fin.filas);
      if (m.error) return terminar([m.error, "alerta"], null);
      pintar();
    });
    puerto.onDisconnect.addListener(() => {
      terminar(["La página de la MGA cambió y se dejó de trabajar. Vuelve a comparar.", "alerta"], null);
      mirarPestana();
    });
    puerto.postMessage(mensaje);
    pintar();
  }

  /* ----------------------------- Pintar ------------------------------- */

  const ver = (id, si) => ($(id).hidden = !si);
  /** Siempre como texto: lo que viene de Hugo o de la MGA nunca se interpreta como HTML. */
  const poner = (id, texto, clase) => {
    $(id).textContent = texto;
    if (clase !== undefined) $(id).className = clase;
  };
  const elemento = (etiqueta, texto, clase = "") => Object.assign(document.createElement(etiqueta), { textContent: texto, className: clase });

  function pintarProyectos() {
    const palabras = C.normalizar($("buscar").value).split(" ").filter(Boolean);
    const visibles = e.proyectos.filter((p) => {
      const donde = C.normalizar([p.nombre, p.nombreCorto, lugar(p), ...(p.municipios ?? []), p.bpin, p.idMga].join(" "));
      return palabras.every((palabra) => donde.includes(palabra));
    });
    $("proyectos").replaceChildren(
      ...visibles.map((p) => {
        const boton = elemento("button", nombreVisible(p));
        boton.append(elemento("small", [lugar(p), p.bpin && `BPIN ${p.bpin}`].filter(Boolean).join(", ") || "Sin municipio ni BPIN"));
        boton.addEventListener("click", () => elegir(p));
        const li = document.createElement("li");
        li.append(boton);
        return li;
      }),
    );
    ver("sin-resultados", visibles.length === 0);
  }

  function pintarMga() {
    const { mga, datos, elegido } = e;
    const nuevo = esNuevo();
    const mismo = nuevo || esElMismo();
    const lista = sePuedeLlenar();
    let aviso = ["", ""];
    if (!mga) aviso = ["Abre el proyecto en la MGA Web y deja esa pestaña a la vista.", "suave"];
    else if (mga.sinConexion) aviso = ["Recarga la página de la MGA para conectarla con Hugo.", "alerta"];
    else if (nuevo) {
      const yaEsta = elegido.idMga ? `el ID MGA ${elegido.idMga}` : elegido.bpin && `el BPIN ${elegido.bpin}`;
      if (yaEsta) aviso = [`Ojo, en Hugo este proyecto ya tiene ${yaEsta}. Si ya está en la MGA, ábrelo en Mis proyectos y no lo crees otra vez.`, "alerta"];
      else if (datos && !lista) aviso = ["Este proyecto no trae los datos para crearlo. Actualiza Hugo.", "alerta"];
    } else if (!mga.proyecto.id) aviso = ["Abre el proyecto con la carpeta de la lista Mis proyectos.", "suave"];
    else if (!mismo) {
      const otroId = elegido.idMga ? ` En Hugo este proyecto tiene el ID MGA ${elegido.idMga} y aquí está abierto el ${mga.proyecto.id}.` : "";
      aviso = [`El nombre no es igual al de Hugo.${otroId} Confirma que es el mismo antes de llenar.`, "alerta"];
    } else if (!mga.capitulo) aviso = ["Hugo todavía no llena esta pantalla. Por ahora solo Nuevo proyecto y Cadena de valor, en Preparación.", "suave"];
    else if (datos && !lista) aviso = ["Es la pantalla correcta, pero a este proyecto le falta información en Hugo.", "alerta"];

    poner("mga-titulo", !mga || mga.sinConexion ? "MGA Web" : mga.titulo || "MGA Web");
    poner("mga-proyecto", mga?.proyecto.nombre ? `Proyecto abierto: ${mga.proyecto.nombre}` : "");
    poner("mga-aviso", ...aviso);
    ver("abrir-mga", !mga);
    ver("confirmar", Boolean(mga?.proyecto.id) && !mismo);
    ver("acciones", lista);
    const faltan = cuantas("nueva", "sinCostos");
    ver("comparar", !e.puerto);
    ver("escribir", !e.puerto && faltan > 0);
    poner("escribir", `Llenar lo que falta (${faltan})`);
    ver("detener", e.puerto);
    poner("estado", ...e.estado);
    const variosGrupos = new Set((e.filas ?? []).map((f) => f.grupo)).size > 1;
    $("resultado").replaceChildren(
      ...(e.filas ?? []).map((f) => {
        const li = elemento("li", variosGrupos ? `${f.grupo} ${f.nombre}` : f.nombre);
        const [texto, clase] = ESTADOS[f.estado];
        li.append(elemento("small", texto, clase));
        if (f.estado === "distinta") li.append(...f.diferencias.map((d) => elemento("small", d, "alerta")));
        return li;
      }),
    );
  }

  function pintar() {
    const { elegido, datos } = e;
    ver("version", e.versionNueva);
    $("recargar").disabled = Boolean(e.puerto);
    poner("version-texto", `Tienes la ${VERSION} y ya está la ${e.versionNueva}.`);
    ver("sesion", !elegido?.deArchivo && e.sesion !== "lista");
    ver("entrar", e.sesion === "falta");
    ver("reintentar", e.sesion === "falta" || e.sesion === "error");
    poner("sesion-titulo", { cargando: "Buscando tus proyectos", falta: "Entra a Hugo", error: "No se pudo abrir Hugo", lista: "" }[e.sesion]);
    poner("sesion-texto", { cargando: "", falta: "Inicia sesión en Hugo en este mismo Chrome y vuelve aquí.", error: e.motivo, lista: "" }[e.sesion]);

    ver("eleccion", !elegido && e.sesion === "lista");
    if (!elegido && e.sesion === "lista") pintarProyectos();

    ver("elegido", elegido);
    ver("mga", elegido);
    $("cambiar").disabled = $("origen").disabled = $("archivo").disabled = Boolean(e.puerto);
    if (!elegido) {
      ver("pendientes", false);
      return;
    }
    poner("elegido-nombre", nombreVisible(elegido));
    poner("elegido-datos", e.errorDatos || (datos ? [lugar(elegido), `Versión: ${datos.proyecto.version}`].filter(Boolean).join(". ") : "Leyendo el proyecto"), e.errorDatos ? "alerta" : "suave");
    pintarMga();
    // Para crear el proyecto no hace falta el modelo ni el presupuesto: se muestra solo lo de esa pantalla.
    const faltan = (esNuevo() ? datos?.capitulos.nuevoProyecto?.faltan : datos?.faltan) ?? [];
    ver("pendientes", faltan.length > 0);
    ver("ver-hugo", !elegido.deArchivo);
    $("faltan").replaceChildren(...faltan.map((f) => elemento("li", f)));
  }

  /* ----------------------------- Eventos ------------------------------ */

  $("buscar").addEventListener("input", pintarProyectos);
  $("reintentar").addEventListener("click", cargarProyectos);
  $("entrar").addEventListener("click", () => chrome.tabs.create({ url: e.origen }));
  $("descargar").addEventListener("click", () => chrome.tabs.create({ url: `${e.origen}/extension-mga#actualizar` }));
  // Chrome vuelve a leer la carpeta. El panel se cierra y se abre de nuevo con el ícono.
  $("recargar").addEventListener("click", () => chrome.runtime.reload());
  $("abrir-mga").addEventListener("click", () => chrome.tabs.create({ url: MGA }));
  $("ver-hugo").addEventListener("click", () => chrome.tabs.create({ url: `${e.origen}/proyectos/${e.elegido.id}` }));
  $("cambiar").addEventListener("click", () => {
    soltar();
    $("archivo").value = "";
    $("errores").replaceChildren();
    Object.assign(e, { elegido: null, datos: null, errorDatos: "", comparada: "" });
    pintar();
  });
  $("confirmar").addEventListener("click", async () => {
    e.vinculos[e.mga.proyecto.id] = e.elegido.id;
    // El de un archivo de prueba vale hasta cerrar el panel, no se recuerda.
    if (!e.elegido.deArchivo) await chrome.storage.local.set({ vinculos: e.vinculos });
    pintar();
  });
  $("comparar").addEventListener("click", () => trabajar({ accion: "comparar", datos: e.datos }));
  $("escribir").addEventListener("click", () => trabajar({ accion: "escribir" }));
  $("detener").addEventListener("click", () => e.puerto?.postMessage({ accion: "detener" }));
  $("origen").addEventListener("change", async () => {
    soltar();
    e.origen = $("origen").value;
    Object.assign(e, { elegido: null, datos: null, errorDatos: "", proyectos: [] });
    await chrome.storage.local.set({ origen: e.origen });
    cargarProyectos();
  });
  $("archivo").addEventListener("change", async () => {
    const archivo = $("archivo").files[0];
    if (!archivo) return;
    const { datos, errores } = C.leerArchivo(await archivo.text());
    $("errores").replaceChildren(...errores.map((texto) => elemento("p", texto, "alerta")));
    if (!datos) return;
    soltar();
    Object.assign(e, { elegido: { id: `archivo:${archivo.name}`, nombre: datos.proyecto.nombre, nombreCorto: null, idMga: null, deArchivo: true }, datos, errorDatos: "" });
    pintar();
    compararSolo();
  });

  chrome.tabs.onActivated.addListener(mirarPestana);
  chrome.tabs.onUpdated.addListener((id, cambio) => cambio.status === "complete" && mirarPestana());
  // Al volver de iniciar sesión en Hugo no hace falta pulsar nada.
  chrome.tabs.onUpdated.addListener((_id, cambio) => cambio.status === "complete" && e.sesion === "falta" && cargarProyectos());

  (async () => {
    const guardado = await chrome.storage.local.get(["origen", "vinculos"]);
    if ([...$("origen").options].some((o) => o.value === guardado.origen)) $("origen").value = e.origen = guardado.origen;
    e.vinculos = guardado.vinculos ?? {};
    pintar();
    await mirarPestana();
    await cargarProyectos();
  })();
})();
