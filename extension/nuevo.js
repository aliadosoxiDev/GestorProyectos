/**
 * Nuevo proyecto (/project/CreateNewProject): proceso, objeto, localizaciones,
 * tipo de inversión, tipología y producto principal. Solo llena lo vacío. El
 * proyecto lo crea la persona con el botón de la MGA.
 */
(() => {
  const C = globalThis.CargaMga;
  const { Freno } = C;
  const $ = (id) => document.getElementById(id);

  const estaAqui = () => /^\/project\/CreateNewProject\b/i.test(location.pathname);

  /** Como se verá el código del producto en la MGA, para reconocerlo si Hugo lo nombra distinto. */
  const nombreEnMga = new Map();

  const campoDeLista = (id, nombre, valor) => ({
    nombre,
    valor,
    leer: () => C.elegida($(id)),
    escribir: () => C.escoger($(id), valor),
  });

  /* -------------------------- Localización --------------------------- */

  const lugar = ({ departamento, municipio }) => [municipio, departamento].filter(Boolean).join(", ");
  const claveDeLugar = (l) => [l.region, l.departamento, l.municipio].map(C.normalizar).join("|");

  function lugaresALaVista() {
    const filas = [...$("projectLocalizationGrid").rows].filter((f) => f.id);
    return filas.map((fila) => {
      const celda = (nombre) => [...fila.cells].find((c) => c.getAttribute("aria-describedby") === `projectLocalizationGrid_${nombre}`)?.innerText.trim() ?? "";
      return { region: celda("RegionName"), departamento: celda("DepartmentName"), municipio: celda("MunicipalityName") };
    });
  }

  /** La tabla muestra diez por página: hay que recorrerlas todas, y se deja en la primera. */
  async function leerLugares() {
    const tabla = $("projectLocalizationGridPager");
    const pagina = () => Number(tabla.querySelector("input").value);
    const paginas = Number(tabla.querySelector('[id^="sp_1_"]').textContent);
    const ir = async (flecha, destino) => {
      tabla.querySelector(`[id^="${flecha}_"]`).click();
      await C.hasta(() => pagina() === destino, "pasar de página en Localización");
    };
    if (pagina() > 1) await ir("first", 1);
    const lugares = lugaresALaVista();
    while (pagina() < paginas) {
      await ir("next", pagina() + 1);
      lugares.push(...lugaresALaVista());
    }
    if (pagina() > 1) await ir("first", 1);
    return lugares;
  }
  const esta = (l, lugares) => lugares.some((x) => claveDeLugar(x) === claveDeLugar(l));
  const estaElLugar = async (l) => esta(l, lugaresALaVista()) || esta(l, await leerLugares());

  /** El formulario que se abre con Adicionar. Su Cancelar no es el de la pantalla, que descarta el proyecto. */
  function formularioDeLugar() {
    if (!C.seVe($("ddlRegion").closest(".selectricWrapper"))) return null;
    let caja = $("ddlRegion").parentElement;
    while (caja && !C.visibles("button", caja).some((b) => C.normalizar(b.innerText) === "aceptar")) caja = caja.parentElement;
    return caja;
  }

  async function agregarLugar(l) {
    C.pulsar(C.boton("Adicionar"));
    const formulario = await C.hasta(formularioDeLugar, "abrir la localización");
    await C.escoger($("ddlRegion"), l.region);
    await C.escoger($("ddlDepartment"), l.departamento);
    if (l.municipio) await C.escoger($("ddlMunicipality"), l.municipio);
    C.boton("Aceptar", formulario).click();
    await C.hasta(async () => !formularioDeLugar() && (await estaElLugar(l)), `agregar ${lugar(l)}`);
  }

  /* ------------------------ Producto principal ------------------------ */

  const buscador = () => C.visibles("#mainProductSelection-modal")[0] ?? null;
  /**
   * La ventana se desvanece al cerrar. Abrirla antes de que acabe deja a la MGA
   * con el fondo puesto y sin ventana, hasta recargar.
   */
  const buscadorCerrado = () => !buscador() && !document.querySelector(".modal-backdrop");
  const celdaDeProducto = (fila, nombre) => [...fila.cells].find((c) => c.getAttribute("aria-describedby") === `mainProductSelectionGrid_${nombre}`)?.innerText.trim() ?? "";

  async function escogerProducto({ codigo, nombre }) {
    await C.hasta(buscadorCerrado, "cerrar la ventana anterior");
    C.pulsar($("openMainProdcutoDialodButton"));
    const ventana = await C.hasta(buscador, "abrir el buscador de productos");
    // Los dos primeros números del código son el sector, y así identifica la MGA cada opción.
    const sector = [...$("sectorProduct").options].find((o) => o.value === String(Number(codigo.slice(0, 2))));
    if (!sector) throw new Freno(`La MGA no tiene el sector del producto ${codigo}.`);
    await C.escoger($("sectorProduct"), sector.text);
    const filas = () => [...$("mainProductSelectionGrid").rows].filter((f) => f.id);
    await C.hasta(() => filas().length > 0, `mostrar los productos de ${sector.text}`, 15000);
    const filtro = $("gs_codigo");
    C.escribir(filtro, codigo);
    C.enter(filtro);
    const fila = await C.hasta(
      () => filas().length === 1 && celdaDeProducto(filas()[0], "codigo") === codigo && filas()[0],
      `encontrar el producto ${codigo}, «${nombre}»`,
      15000,
    );
    nombreEnMga.set(codigo, celdaDeProducto(fila, "Name"));
    [...fila.cells].find((c) => C.seVe(c) && c.innerText.trim()).click();
    await C.hasta(() => fila.getAttribute("aria-selected") === "true", "marcar el producto");
    C.boton("Aceptar", ventana).click();
    await C.hasta(() => buscadorCerrado() && $("InputProductName").value.trim(), "poner el producto principal");
  }

  /** Cierra lo que haya quedado abierto sin aceptar. Nunca toca el Cancelar de la pantalla. */
  async function cerrarVentanas() {
    const ventana = buscador();
    if (ventana) {
      C.boton("Cancelar", ventana).click();
      await C.hasta(buscadorCerrado, "cerrar el buscador");
    }
    const formulario = formularioDeLugar();
    if (formulario) {
      C.boton("Cancelar", formulario).click();
      await C.hasta(() => !formularioDeLugar(), "cerrar la localización");
    }
  }

  /* ------------------------ Comparar y llenar ------------------------- */

  /** En el orden en que se llenan: la tipología depende del tipo de inversión. */
  function campos(n) {
    const lista = [];
    if (n.proceso) lista.push(campoDeLista("process", "Proceso", n.proceso));
    if (n.objeto) {
      lista.push({ nombre: "Objeto", valor: n.objeto, leer: () => $("InputObjective").value.trim(), escribir: async () => C.escribir($("InputObjective"), n.objeto) });
    }
    for (const l of n.localizaciones) {
      lista.push({ nombre: "Localización", valor: lugar(l), leer: async () => ((await estaElLugar(l)) ? lugar(l) : ""), escribir: () => agregarLugar(l) });
    }
    lista.push(campoDeLista("ProjectInvestmentType", "Tipo de inversión", n.tipoInversion), campoDeLista("TypeOfProject", "Tipología", n.tipologia));
    if (n.producto) {
      const { codigo, nombre } = n.producto;
      lista.push({
        nombre: "Producto principal",
        valor: nombre,
        leer: () => $("InputProductName").value.trim(),
        es: (leido) => [nombre, nombreEnMga.get(codigo)].some((x) => C.normalizar(x) === C.normalizar(leido)),
        escribir: () => escogerProducto(n.producto),
      });
    }
    return lista;
  }

  async function mirar(campo) {
    const leido = await campo.leer();
    const igual = campo.es ? campo.es(leido) : C.normalizar(leido) === C.normalizar(campo.valor);
    if (!leido) return { campo, estado: "nueva", diferencias: [] };
    return igual ? { campo, estado: "igual", diferencias: [] } : { campo, estado: "distinta", diferencias: [`La MGA tiene: ${leido}`] };
  }

  async function comparar(datos) {
    const n = datos.capitulos.nuevoProyecto;
    await C.hasta(() => $("process")?.options.length > 1 && $("projectLocalizationGrid"), "mostrar las listas del formulario. Recarga la página", 15000);
    const filas = [];
    for (const campo of campos(n)) filas.push(await mirar(campo));
    const deHugo = new Set(n.localizaciones.map(claveDeLugar));
    for (const l of await leerLugares()) {
      if (!deHugo.has(claveDeLugar(l))) filas.push({ campo: { nombre: "Localización", valor: lugar(l) }, estado: "sobrante", diferencias: [] });
    }
    return filas;
  }

  async function escribirFaltantes(filas, { avance, detenido }) {
    let escritas = 0;
    if (buscador() || formularioDeLugar()) return { escritas, freno: "Hay una ventana abierta en la MGA. Ciérrala y vuelve a comparar." };
    for (const { campo, estado } of filas) {
      if (estado !== "nueva") continue;
      if (detenido()) return { escritas, freno: "Detenido por ti." };
      avance(`Llenando ${campo.nombre}: ${campo.valor}`);
      try {
        // Entre comparar y llenar alguien pudo escribirlo a mano. Eso no se pisa.
        if (await campo.leer()) throw new Freno(`${campo.nombre} ya tiene un valor en la MGA. Vuelve a comparar.`);
        await campo.escribir();
        if ((await mirar(campo)).estado !== "igual") throw new Freno(`${campo.nombre} no quedó como en Hugo.`);
        escritas++;
      } catch (error) {
        if (!(error instanceof Freno)) throw error;
        const aviso = C.ventanaDeAviso();
        await cerrarVentanas().catch(() => {});
        return { escritas, freno: aviso ? `${error.message} La MGA dice: ${aviso}` : error.message };
      }
    }
    return { escritas, freno: null };
  }

  const mostrar = ({ campo, estado, diferencias }) => ({ grupo: "", nombre: `${campo.nombre}: ${campo.valor}`, estado, diferencias });

  C.pantallas.nuevoProyecto = { estaAqui, comparar, escribirFaltantes, mostrar };
})();
