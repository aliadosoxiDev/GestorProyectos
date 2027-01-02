/** El panel que se ve sobre la MGA. Va en un shadow DOM para que los estilos no se mezclen. */
(() => {
  const C = globalThis.CargaMga;
  if (window.top !== window || !C.estaEnCadena() || document.getElementById("carga-mga")) return;

  const ESTADOS = {
    nueva: "Falta en la MGA",
    sinCostos: "Está sin costos",
    igual: "Igual",
    distinta: "Distinta, no se toca",
    sobrante: "No está en el Gestor",
  };

  const anfitrion = document.createElement("div");
  anfitrion.id = "carga-mga";
  const raiz = anfitrion.attachShadow({ mode: "open" });
  raiz.innerHTML = `
    <style>
      :host { all: initial; position: fixed; right: 16px; bottom: 16px; z-index: 2147483000; }
      section { box-sizing: border-box; width: 360px; max-height: 70vh; overflow: auto; padding: 16px; background: #fff;
        color: #1c2430; border: 1px solid #c9d0da; border-radius: 10px; box-shadow: 0 8px 28px rgb(0 0 0 / .18);
        font: 14px/1.45 system-ui, sans-serif; }
      h2 { margin: 0 0 8px; font-size: 15px; }
      p { margin: 8px 0; }
      ul { margin: 8px 0; padding: 0; list-style: none; }
      li { padding: 6px 0; border-top: 1px solid #e6e9ee; }
      small { display: block; color: #55606f; }
      .alerta { color: #a11d1d; }
      button { font: inherit; padding: 7px 12px; margin: 4px 6px 4px 0; border-radius: 7px; border: 1px solid #1f5fa8;
        background: #1f5fa8; color: #fff; cursor: pointer; }
      button.otro { background: #fff; color: #1f5fa8; }
      input[type=file] { font: inherit; max-width: 100%; }
      [hidden] { display: none; }
    </style>
    <section aria-label="Cargar desde el Gestor">
      <h2>Cargar desde el Gestor</h2>
      <input type="file" accept=".json,application/json" aria-label="Archivo del Gestor">
      <div id="proyecto"></div>
      <label id="confirmar" hidden><input type="checkbox"> Es el mismo proyecto</label>
      <div id="acciones">
        <button id="comparar" hidden>Comparar</button>
        <button id="escribir" hidden></button>
        <button id="detener" class="otro" hidden>Detener</button>
      </div>
      <div id="estado" role="status"></div>
      <ul id="lista"></ul>
    </section>`;
  const $ = (id) => raiz.getElementById(id);
  const archivo = raiz.querySelector("input[type=file]");
  const mismo = raiz.querySelector("#confirmar input");

  let datos = null;
  let filas = [];
  let trabajando = false;
  let detener = false;

  /** Siempre como texto: lo que viene del archivo o de la MGA nunca se interpreta como HTML. */
  function parrafo(destino, texto, clase = "") {
    const p = document.createElement("p");
    p.textContent = texto;
    p.className = clase;
    destino.append(p);
  }
  function decir(texto, clase) {
    $("estado").replaceChildren();
    parrafo($("estado"), texto, clase);
  }

  const mismoNombre = () => C.normalizar(C.nombreDelProyecto()) === C.normalizar(datos.proyecto.nombre);
  const porEscribir = () => filas.filter((f) => f.estado === "nueva" || f.estado === "sinCostos").length;

  function pintar() {
    const puede = datos && (mismoNombre() || mismo.checked);
    $("confirmar").hidden = !datos || mismoNombre();
    $("comparar").hidden = !puede || trabajando;
    $("escribir").hidden = !puede || trabajando || porEscribir() === 0;
    $("escribir").textContent = porEscribir() === 1 ? "Escribir la que falta" : `Escribir las ${porEscribir()} que faltan`;
    $("detener").hidden = !trabajando;
    archivo.disabled = mismo.disabled = trabajando;
    $("lista").replaceChildren(
      ...filas.map((f) => {
        const li = document.createElement("li");
        li.textContent = f.actividad.nombre;
        for (const texto of [ESTADOS[f.estado], ...f.diferencias.filter(() => f.estado === "distinta")]) {
          const s = document.createElement("small");
          s.textContent = texto;
          if (f.estado === "distinta" || f.estado === "sobrante") s.className = "alerta";
          li.append(s);
        }
        return li;
      }),
    );
  }

  const control = { avance: (texto) => decir(texto), detenido: () => detener };

  async function trabajar(tarea) {
    trabajando = true;
    detener = false;
    pintar();
    try {
      await tarea();
    } catch (error) {
      filas = [];
      decir(error instanceof C.Freno ? error.message : `Algo falló y no se siguió: ${error.message}`, "alerta");
    } finally {
      trabajando = false;
      pintar();
    }
  }

  function resumen() {
    const cuantas = (estado) => filas.filter((f) => f.estado === estado).length;
    const partes = [`${cuantas("igual")} iguales`, `${porEscribir()} por escribir`, `${cuantas("distinta")} distintas`, `${cuantas("sobrante")} que no están en el Gestor`];
    return partes.join(", ") + ".";
  }

  archivo.addEventListener("change", async () => {
    datos = null;
    filas = [];
    mismo.checked = false;
    $("proyecto").replaceChildren();
    $("estado").replaceChildren();
    const elegido = archivo.files[0];
    if (elegido) {
      const leido = C.leerArchivo(await elegido.text());
      datos = leido.datos;
      for (const error of leido.errores) parrafo($("estado"), error, "alerta");
      if (datos) {
        parrafo($("proyecto"), `Archivo: ${datos.proyecto.nombre}. Versión ${datos.proyecto.version}.`);
        if (!mismoNombre()) parrafo($("proyecto"), `En la MGA está abierto otro nombre: ${C.nombreDelProyecto() || "no se pudo leer"}.`, "alerta");
        for (const falta of datos.faltan ?? []) parrafo($("proyecto"), `Falta en el Gestor: ${falta}`, "alerta");
      }
    }
    pintar();
  });
  mismo.addEventListener("change", pintar);
  $("detener").addEventListener("click", () => {
    detener = true;
  });
  $("comparar").addEventListener("click", () =>
    trabajar(async () => {
      filas = await C.comparar(datos, control);
      decir(resumen());
    }),
  );
  $("escribir").addEventListener("click", () =>
    trabajar(async () => {
      const { escritas, freno } = await C.escribirFaltantes(filas, control);
      detener = false;
      // Se vuelve a leer todo, no solo lo escrito: lo que se muestra al final es lo que hay en la pantalla.
      try {
        filas = await C.comparar(datos, control);
      } catch (error) {
        // El motivo por el que se paró importa más que no haber podido releer.
        throw new C.Freno(`Se escribieron ${escritas} y no se pudo volver a comparar. ${freno ?? ""} ${error.message}`);
      }
      decir(`Se escribieron ${escritas}. ${resumen()} ${freno ? `Se paró: ${freno}` : "Revisa y guarda en la MGA."}`, freno ? "alerta" : "");
    }),
  );

  document.documentElement.append(anfitrion);
  pintar();
})();
