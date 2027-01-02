/**
 * Lee y revisa el archivo del Gestor. No toca la página, así que se prueba en
 * Node (`test/extension-mga.test.ts`).
 *
 * Los archivos de la extensión se cargan en orden como scripts clásicos, sin
 * compilar, y comparten `globalThis.CargaMga`. Este lo usan la página y el panel.
 */
(() => {
  const FORMATO = 1;
  const ULTIMO_PERIODO = 30;

  /** Para comparar textos: sin tildes, mayúsculas ni espacios de más. */
  const normalizar = (texto) =>
    String(texto ?? "")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/\s+/g, " ")
      .trim()
      .toLowerCase();

  /** El producto principal lleva esa marca pegada al nombre en la pantalla. */
  const nombreDeProducto = (texto) => normalizar(texto).replace(/\s*\(producto principal del proyecto\)$/, "");

  /** Todo se suma y se compara en centavos enteros, para no arrastrar decimales. */
  const aCentavos = (pesos) => Math.round(pesos * 100);

  /** "$ 1.234.567,89" a centavos. Vacío es 0. Lo que no se entiende es `null`. */
  function centavosDeTexto(texto) {
    const limpio = String(texto ?? "").replace(/[$\s\u00a0]/g, "");
    if (limpio === "") return 0;
    if (!/^(\d{1,3}(\.\d{3})*|\d+)(,\d{1,2})?$/.test(limpio)) return null;
    return aCentavos(Number(limpio.replace(/\./g, "").replace(",", ".")));
  }

  const enPesos = (centavos) =>
    "$ " + (centavos / 100).toLocaleString("es-CO", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

  const esObjeto = (v) => typeof v === "object" && v !== null && !Array.isArray(v);
  const esTexto = (v) => typeof v === "string" && v.trim() !== "";
  const esValor = (v) =>
    typeof v === "number" && Number.isFinite(v) && v >= 0 && Math.abs(v * 100 - Math.round(v * 100)) < 0.001;

  function revisarActividad(actividad, donde, errores) {
    if (!esObjeto(actividad) || !esTexto(actividad.nombre)) {
      errores.push(`${donde}: hay una actividad sin nombre.`);
      return;
    }
    const cual = `${donde}, «${actividad.nombre}»`;
    // El DNP pide no escribirlos en los campos de texto: causan errores.
    if (/["'“”‘’°′″]/.test(actividad.nombre)) errores.push(`${cual}: el nombre lleva comillas o símbolos de grados.`);
    if (!esValor(actividad.total)) errores.push(`${cual}: el total no es un valor en pesos.`);
    if (!Array.isArray(actividad.costos) || actividad.costos.length === 0) {
      errores.push(`${cual}: no trae costos por insumo.`);
      return;
    }
    const casillas = new Set();
    let suma = 0;
    for (const costo of actividad.costos) {
      if (!esObjeto(costo) || !esTexto(costo.insumo) || !esValor(costo.valor)) {
        errores.push(`${cual}: hay un costo sin insumo o sin valor en pesos.`);
        return;
      }
      if (!Number.isInteger(costo.periodo) || costo.periodo < 0 || costo.periodo > ULTIMO_PERIODO) {
        errores.push(`${cual}: el periodo de ${costo.insumo} no está entre 0 y ${ULTIMO_PERIODO}.`);
        return;
      }
      const casilla = `${normalizar(costo.insumo)}|${costo.periodo}`;
      if (casillas.has(casilla)) errores.push(`${cual}: ${costo.insumo} está dos veces en el periodo ${costo.periodo}.`);
      casillas.add(casilla);
      suma += aCentavos(costo.valor);
    }
    if (esValor(actividad.total) && suma !== aCentavos(actividad.total)) {
      errores.push(`${cual}: los insumos suman ${enPesos(suma)} y el total dice ${enPesos(aCentavos(actividad.total))}.`);
    }
  }

  /** La pantalla Nuevo proyecto. Lo que Hugo no sabe llega en null, y dice qué es. */
  function nuevoProyectoSeEntiende(n) {
    const textoONada = (v) => v === null || esTexto(v);
    return (
      esObjeto(n) &&
      [n.tipoInversion, n.tipologia].every(esTexto) &&
      [n.proceso, n.objeto].every(textoONada) &&
      (n.producto === null || (esObjeto(n.producto) && /^\d{7}$/.test(n.producto.codigo) && esTexto(n.producto.nombre))) &&
      Array.isArray(n.localizaciones) &&
      n.localizaciones.every((l) => esObjeto(l) && esTexto(l.region) && esTexto(l.departamento) && textoONada(l.municipio)) &&
      Array.isArray(n.faltan) &&
      n.faltan.every(esTexto)
    );
  }

  /** Devuelve `{ datos, errores }`. Con un solo error no hay datos: no se llena a medias. */
  function leerArchivo(texto) {
    let datos;
    try {
      datos = JSON.parse(texto);
    } catch {
      return { datos: null, errores: ["El archivo no se puede leer. Descárgalo otra vez del Gestor."] };
    }
    if (!esObjeto(datos)) return { datos: null, errores: ["El archivo no es un cargue del Gestor."] };
    if (datos.formato !== FORMATO) {
      return {
        datos: null,
        errores: [`Esta extensión lee el formato ${FORMATO} y el archivo trae ${datos.formato ?? "ninguno"}. Hay que actualizar una de las dos partes.`],
      };
    }
    const errores = [];
    if (!esObjeto(datos.proyecto) || !esTexto(datos.proyecto.nombre)) errores.push("El archivo no dice de qué proyecto es.");
    if (!esObjeto(datos.proyecto) || !esTexto(datos.proyecto.version)) errores.push("El archivo no dice qué versión del proyecto trae.");

    if (datos.faltan !== undefined && !(Array.isArray(datos.faltan) && datos.faltan.every(esTexto))) {
      errores.push("La lista de lo que falta no se puede leer.");
    }
    // Los archivos de antes de la versión 0.4.0 no lo traen.
    if (datos.capitulos?.nuevoProyecto !== undefined && !nuevoProyectoSeEntiende(datos.capitulos.nuevoProyecto)) {
      errores.push("Los datos para crear el proyecto no se pueden leer.");
    }
    // Hugo manda la cadena en null cuando todavía no se puede llenar, y dice por qué.
    if (datos.capitulos?.cadenaDeValor === null && errores.length === 0 && datos.faltan?.length > 0) return { datos, errores };

    const productos = datos.capitulos?.cadenaDeValor?.productos;
    if (!Array.isArray(productos) || productos.length === 0) {
      errores.push("El archivo no trae la cadena de valor.");
      return { datos: null, errores };
    }
    const numeros = new Set();
    for (const producto of productos) {
      if (!esObjeto(producto) || !/^\d+\.\d+$/.test(producto.numero ?? "") || !esTexto(producto.nombre)) {
        errores.push("Hay un producto sin número o sin nombre.");
        continue;
      }
      const donde = `Producto ${producto.numero}`;
      if (numeros.has(producto.numero)) errores.push(`${donde}: está dos veces.`);
      numeros.add(producto.numero);
      if (!Array.isArray(producto.actividades) || producto.actividades.length === 0) {
        errores.push(`${donde}: no trae actividades.`);
        continue;
      }
      const nombres = new Set();
      for (const actividad of producto.actividades) {
        revisarActividad(actividad, donde, errores);
        const nombre = normalizar(actividad?.nombre);
        if (nombre && nombres.has(nombre)) errores.push(`${donde}: «${actividad.nombre}» está dos veces.`);
        nombres.add(nombre);
      }
    }
    return errores.length ? { datos: null, errores } : { datos, errores };
  }

  /**
   * Compara los costos de una actividad del archivo con los leídos en la MGA
   * (`[{ insumo, periodo, centavos }]`). Devuelve una frase por diferencia.
   */
  function diferenciasDeCostos(costos, leidos) {
    const clave = (c) => `${normalizar(c.insumo)}|${c.periodo}`;
    const enMga = new Map(leidos.filter((c) => c.centavos !== 0).map((c) => [clave(c), c]));
    const diferencias = [];
    for (const costo of costos) {
      const esperado = aCentavos(costo.valor);
      const centavos = enMga.get(clave(costo))?.centavos ?? 0;
      enMga.delete(clave(costo));
      if (centavos !== esperado) {
        diferencias.push(`${costo.insumo}, periodo ${costo.periodo}: la MGA tiene ${enPesos(centavos)} y el Gestor ${enPesos(esperado)}`);
      }
    }
    for (const c of enMga.values()) {
      diferencias.push(`${c.insumo}, periodo ${c.periodo}: la MGA tiene ${enPesos(c.centavos)} y el Gestor no lo trae`);
    }
    return diferencias;
  }

  /** "0.10.0" es más nueva que "0.9.1". Si alguna no se entiende, no se avisa nada. */
  function esMasNueva(otra, esta) {
    if (![otra, esta].every((v) => /^\d+(\.\d+)*$/.test(v ?? ""))) return false;
    const [a, b] = [otra, esta].map((v) => v.split(".").map(Number));
    for (let i = 0; i < Math.max(a.length, b.length); i++) {
      if ((a[i] ?? 0) !== (b[i] ?? 0)) return (a[i] ?? 0) > (b[i] ?? 0);
    }
    return false;
  }

  globalThis.CargaMga = { esMasNueva, normalizar, nombreDeProducto, aCentavos, centavosDeTexto, enPesos, leerArchivo, diferenciasDeCostos };
})();
