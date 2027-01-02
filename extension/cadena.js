/** Cadena de valor (Preparación, PE05): lee lo que hay, lo compara y escribe lo que falta. */
(() => {
  const C = globalThis.CargaMga;
  const { Freno } = C;

  const estaAqui = () => /\/Preparation\/PE05\b/i.test(location.pathname);

  const tablaDeCostos = () => C.visibles("#inputsGrid")[0] ?? null;
  const campoDeNombre = () => C.visibles("#txtActivityName")[0] ?? null;
  const columna = (celda) => (celda.getAttribute("aria-describedby") ?? "").replace("inputsGrid_", "");

  function leerProductos() {
    return C.visibles('[id^="product-"]').map((caja) => ({
      caja,
      numero: caja.id.replace("product-", ""),
      nombre: caja.querySelector(".product-name")?.innerText.trim() ?? "",
      actividades: C.visibles('[id^="activity-"]', caja).map((c) => ({
        caja: c,
        nombre: c.querySelector(".activity-name")?.innerText.trim() ?? "",
        centavos: C.centavosDeTexto(c.innerText.match(/\$\s*[\d.,]+/)?.[0]),
      })),
    }));
  }

  /** Vuelve a buscar la caja cada vez: la MGA redibuja la cadena después de cada cambio. */
  function ubicarProducto(producto) {
    const enPantalla = leerProductos().find((p) => p.numero === producto.numero);
    if (!enPantalla) throw new Freno(`La MGA no tiene el producto ${producto.numero}, «${producto.nombre}».`);
    if (C.nombreDeProducto(enPantalla.nombre) !== C.nombreDeProducto(producto.nombre)) {
      throw new Freno(`El producto ${producto.numero} es «${enPantalla.nombre}» en la MGA y «${producto.nombre}» en el Gestor.`);
    }
    return enPantalla;
  }

  function ubicarActividad(producto, nombre) {
    const iguales = ubicarProducto(producto).actividades.filter((a) => C.normalizar(a.nombre) === C.normalizar(nombre));
    if (iguales.length > 1) throw new Freno(`«${nombre}» está ${iguales.length} veces en el producto ${producto.numero} de la MGA.`);
    return iguales[0] ?? null;
  }

  const filasDeCostos = () => [...(tablaDeCostos()?.rows ?? [])].filter((f) => f.id);

  function leerCostos() {
    return filasDeCostos().flatMap((fila) => {
      const celdas = [...fila.cells];
      const insumo = celdas.find((c) => columna(c) === "InputType")?.innerText.trim() ?? "";
      return celdas
        .filter((c) => /^Periodo\d+$/.test(columna(c)))
        .map((c) => {
          const centavos = C.centavosDeTexto(c.innerText);
          if (centavos === null) throw new Freno(`No se entiende el valor de ${insumo}: «${c.innerText.trim()}».`);
          return { insumo, periodo: Number(columna(c).slice(7)), centavos };
        })
        .filter((c) => c.centavos !== 0);
    });
  }

  async function abrirCostos(producto, actividad) {
    if (tablaDeCostos() || campoDeNombre()) throw new Freno("Hay una ventana abierta en la MGA. Ciérrala y vuelve a comparar.");
    const enPantalla = ubicarActividad(producto, actividad.nombre);
    if (!enPantalla) throw new Freno(`No aparece «${actividad.nombre}» en la MGA.`);
    C.boton("Programar costos", enPantalla.caja).click();
    // La ventana dice de qué actividad es. Sin comprobarlo, un costo podría caer en otra.
    await C.hasta(() => {
      if (!filasDeCostos().length) return false;
      let caja = tablaDeCostos();
      while (caja && !/Actividad\s*:/.test(caja.innerText)) caja = caja.parentElement;
      return C.normalizar(caja?.innerText).includes(C.normalizar(actividad.nombre));
    }, `abrir los costos de «${actividad.nombre}»`);
    await C.esperar(120);
  }

  async function cancelarVentana() {
    if (!tablaDeCostos() && !campoDeNombre()) return;
    C.boton("Cancelar").click();
    await C.hasta(() => !tablaDeCostos() && !campoDeNombre(), "cerrar la ventana");
    await C.esperar(120);
  }

  /**
   * Compara sin escribir. Cada actividad queda en uno de estos estados:
   * `nueva` (no está), `sinCostos` (está en cero), `igual`, `distinta` (trae
   * otros costos y no se toca) o `sobrante` (está en la MGA y no en el archivo).
   */
  async function comparar(datos, { avance, detenido }) {
    await C.hasta(() => leerProductos().length, "mostrar la cadena de valor", 15000);
    const productos = datos.capitulos.cadenaDeValor.productos;
    const filas = [];
    for (const producto of productos) {
      const enPantalla = ubicarProducto(producto);
      for (const actividad of producto.actividades) {
        if (detenido()) throw new Freno("Detenido antes de terminar de comparar.");
        avance(`Comparando «${actividad.nombre}»`);
        const fila = { producto, actividad, diferencias: [] };
        filas.push(fila);
        const existente = ubicarActividad(producto, actividad.nombre);
        if (!existente) {
          fila.estado = "nueva";
          continue;
        }
        await abrirCostos(producto, actividad);
        const leidos = leerCostos();
        await cancelarVentana();
        fila.diferencias = C.diferenciasDeCostos(actividad.costos, leidos);
        fila.estado = fila.diferencias.length === 0 ? "igual" : leidos.length === 0 ? "sinCostos" : "distinta";
      }
      const delArchivo = new Set(producto.actividades.map((a) => C.normalizar(a.nombre)));
      for (const a of enPantalla.actividades) {
        if (!delArchivo.has(C.normalizar(a.nombre))) {
          filas.push({ producto, actividad: { nombre: a.nombre }, estado: "sobrante", diferencias: [] });
        }
      }
    }
    const numeros = new Set(productos.map((p) => p.numero));
    for (const p of leerProductos()) {
      if (!numeros.has(p.numero)) filas.push({ producto: p, actividad: { nombre: `Todo el producto «${p.nombre}»` }, estado: "sobrante", diferencias: [] });
    }
    return filas;
  }

  async function crearActividad(producto, actividad) {
    C.boton("Adicionar actividad", ubicarProducto(producto).caja).click();
    const campo = await C.hasta(campoDeNombre, `abrir la actividad «${actividad.nombre}»`);
    C.escribir(campo, actividad.nombre);
    C.boton("Aceptar").click();
    await C.hasta(() => !campoDeNombre() && ubicarActividad(producto, actividad.nombre), `crear «${actividad.nombre}»`);
    await C.esperar(120);
  }

  async function escribirCasilla({ insumo, periodo, valor }) {
    const filas = filasDeCostos().filter((f) =>
      [...f.cells].some((c) => columna(c) === "InputType" && C.normalizar(c.innerText) === C.normalizar(insumo)),
    );
    if (filas.length !== 1) throw new Freno(`La MGA no ofrece el insumo «${insumo}». Hay que decidir en cuál va.`);
    const celda = [...filas[0].cells].find((c) => columna(c) === `Periodo${periodo}`);
    if (!celda) throw new Freno(`La MGA no muestra el periodo ${periodo}.`);
    celda.click();
    const campo = await C.hasta(() => celda.querySelector("input"), `abrir la casilla de ${insumo}`, 3000);
    campo.value = String(valor).replace(".", ",");
    C.avisar(campo, "change");
    C.enter(campo);
    await C.hasta(() => !celda.querySelector("input"), `cerrar la casilla de ${insumo}`, 3000);
  }

  async function escribirCostos(producto, actividad) {
    await abrirCostos(producto, actividad);
    // Entre comparar y escribir alguien pudo llenarla a mano. Eso no se pisa.
    if (leerCostos().length) throw new Freno(`«${actividad.nombre}» ya tiene costos en la MGA. Vuelve a comparar.`);
    for (const costo of actividad.costos) if (costo.valor > 0) await escribirCasilla(costo);
    const diferencias = C.diferenciasDeCostos(actividad.costos, leerCostos());
    if (diferencias.length) throw new Freno(`«${actividad.nombre}» no quedó igual. ${diferencias.join(". ")}.`);
    C.boton("Aceptar").click();
    const total = C.aCentavos(actividad.total);
    await C.hasta(
      () => !tablaDeCostos() && ubicarActividad(producto, actividad.nombre)?.centavos === total,
      `dejar «${actividad.nombre}» en ${C.enPesos(total)}`,
    );
    await C.esperar(120);
  }

  /** Escribe solo `nueva` y `sinCostos`. Ante la primera sorpresa cierra la ventana sin aceptar y para. */
  async function escribirFaltantes(filas, { avance, detenido }) {
    let escritas = 0;
    for (const fila of filas) {
      if (fila.estado !== "nueva" && fila.estado !== "sinCostos") continue;
      if (detenido()) return { escritas, freno: "Detenido por ti." };
      avance(`Escribiendo «${fila.actividad.nombre}»`);
      try {
        if (fila.estado === "nueva") await crearActividad(fila.producto, fila.actividad);
        await escribirCostos(fila.producto, fila.actividad);
        escritas++;
      } catch (error) {
        if (!(error instanceof Freno)) throw error;
        const aviso = C.ventanaDeAviso();
        // Si tampoco se puede cancelar, la ventana queda abierta y el mensaje ya dice dónde paró.
        await cancelarVentana().catch(() => {});
        return { escritas, freno: aviso ? `${error.message} La MGA dice: ${aviso}` : error.message };
      }
    }
    return { escritas, freno: null };
  }

  const mostrar = ({ producto, actividad, estado, diferencias }) => ({ grupo: producto.numero, nombre: actividad.nombre, estado, diferencias });

  C.pantallas.cadenaDeValor = { estaAqui, comparar, escribirFaltantes, mostrar };
})();
