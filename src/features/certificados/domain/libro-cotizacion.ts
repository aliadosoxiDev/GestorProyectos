import type { CertificadoRedactado, NumeralCertificado, TablaCertificado } from "@/db/schema";
import { numeroDe, plano, type Dato, type TipoColumna } from "@/features/conversaciones/domain/hoja-calculo";

/**
 * El Excel que llena el proveedor, armado con las tablas de una solicitud de
 * cotización ya redactada. Hugo titula el cuadro distinto en cada solicitud y
 * le escribe filas de IVA y de total: el código lo rehace con las mismas
 * columnas y fórmulas siempre, para poder comparar una oferta con otra.
 */

export type ColumnaLibro = { titulo: string; tipo: TipoColumna; formula?: string; llenar?: boolean; sumar?: boolean };
export type HojaLibro = { nombre: string; titulo: string; instrucciones?: string[]; columnas: ColumnaLibro[]; filas: Dato[][] };
export type LibroCotizacion = { titulo: string; subtitulo: string; hojas: HojaLibro[] };

type ConTabla = NumeralCertificado & { tabla: TablaCertificado };

const limpio = (t: string | undefined) => (t ?? "").replaceAll("**", "").trim();
/** El título de un numeral sin su número ni los dos puntos. */
const sinNumero = (t: string) => limpio(t).replace(/^\d+(\.\d+)*[.)]?\s+/, "").replace(/:$/, "");
/** Vacía, entre corchetes o con una raya: la llena quien recibe el archivo. */
const porLlenar = (t: string | undefined) => /^(\[.*\]|[\s$_.-]*)$/.test(limpio(t));

const ES_VALOR = /\b(valor|precio|costo|tarifa|iva|subtotal|total)\b/;
const ES_PRECIO = /\b(valor|precio|costo|tarifa)\b/;
const ES_MES = /^((numero|cantidad) de )?mes(es)?\b|^(duracion|plazo)\b/;
const ES_CANTIDAD = [/^cant(idad)?\b/, /^((numero|total) de )?(puntos|equipos|unidades|sedes)\b/];
const LA_LLENA_EL_PROVEEDOR = /\b(tecnologia|marca|modelo|ofertad[ao]|ofrecid[ao]|proveedor)\b/;
/** Lo que se cobra una sola vez: va con cantidad 1 si la solicitud no trae otra. */
const GLOBAL = /^(costos? indirectos|gastos|transporte|fletes?|instalacion|estampillas?|imprevistos|polizas?)\b/;
const TRANSPORTE = /^(transporte|fletes?)\b/;
/** "Costos indirectos e IVA": el IVA va en su columna, y en la fila se contaría dos veces. */
const CON_IVA = /\s+(?:e|y|más|con|\+)\s+IVA\b/i;
/** Un guion o nada en Meses: se paga una vez. Entre corchetes es un dato que falta. */
const NO_APLICA = /^(?:[\s.-]*|n\/?a|no aplica)$/i;
const RESUMEN = /^(iva|(sub)?total|valor total|gran total)\b/;

/** "1.600", "14 meses" o "308 puntos" como número. Null si es otra cosa, como "hasta 45 días". */
function numero(texto: string, mes = false): number | null {
  const [, cifra, resto] = /^([\d.,]+)\s*(.*)$/.exec(texto) ?? [];
  if (!cifra || (mes ? resto && !/^mes(es)?$/i.test(resto) : /\d|%/.test(resto))) return null;
  return numeroDe(cifra, "numero");
}

const texto = (t: string): Dato => t ? { texto: t } : null;

const sinRepetir = <T extends { titulo: string }>(columnas: T[]) => columnas.filter((c, i) => columnas.findIndex((o) => plano(o.titulo) === plano(c.titulo)) === i);

/** Los numerales con tabla. Una solicitud de servicios a veces trae la tabla vacía. */
const conTabla = (c: Pick<CertificadoRedactado, "numerales" | "despuesDeFirma">) =>
  [...c.numerales, ...(c.despuesDeFirma ?? [])].filter((n): n is ConTabla => !!n.tabla?.columnas.length && n.tabla.filas.length > 0);

/** Los cuadros donde el proveedor escribe sus precios. Uno con los valores ya puestos es un presupuesto de referencia. */
function cuadros(numerales: readonly ConTabla[]): ConTabla[] {
  return numerales.filter(({ tabla }) => {
    const precios = tabla.columnas.flatMap((c, i) => (ES_PRECIO.test(plano(c)) ? [i] : []));
    return precios.length > 0 && tabla.filas.every((f) => precios.every((i) => porLlenar(f[i])));
  });
}

export const tieneCuadroDeCotizacion = (c: Pick<CertificadoRedactado, "numerales" | "despuesDeFirma">) => cuadros(conTabla(c)).length > 0;

const primerTexto = (fila: readonly string[]) => plano(fila.map(limpio).find((v) => /\p{L}/u.test(v) && !porLlenar(v)) ?? "");

function hojaDeCotizacion({ tabla }: ConTabla, { bienes, flete }: { bienes: boolean; flete: boolean }): HojaLibro | null {
  const titulos = tabla.columnas.map((c) => plano(limpio(c)));
  const mes = titulos.findIndex((t) => ES_MES.test(t));
  const cantidad = ES_CANTIDAD.map((p) => titulos.findIndex((t, i) => i !== mes && p.test(t))).find((i) => i >= 0) ?? -1;
  const mensual = mes >= 0 || titulos.some((t) => ES_PRECIO.test(t) && /\bmensual|\bmes\b/.test(t));
  const filas = tabla.filas.filter((f) => {
    const texto = primerTexto(f);
    return texto && !RESUMEN.test(texto);
  });
  if (!filas.length) return null;

  const textos = sinRepetir(
    tabla.columnas.flatMap((c, i) => {
      if (i === mes || i === cantidad || !titulos[i] || ES_VALOR.test(titulos[i])) return [];
      const llenar = LA_LLENA_EL_PROVEEDOR.test(titulos[i]) && filas.every((f) => porLlenar(f[i]));
      return [{ titulo: limpio(c), i, llenar }];
    }),
  );
  const pideMarca = bienes && !textos.some((c) => c.llenar && /\b(marca|modelo)\b/.test(plano(c.titulo)));
  const precio = mensual ? "Valor mensual antes de IVA" : "Valor unitario antes de IVA";
  const columnas: ColumnaLibro[] = [
    ...textos.map(({ titulo, llenar }): ColumnaLibro => ({ titulo, tipo: "texto", llenar })),
    ...(pideMarca ? [{ titulo: "Marca y modelo", tipo: "texto" as const, llenar: true }] : []),
    { titulo: "Cantidad", tipo: "numero" },
    // Un precio por mes sin los meses no da el total: los escribe el proveedor.
    ...(mensual ? [{ titulo: "Meses", tipo: "numero" as const, llenar: mes < 0 }] : []),
    { titulo: precio, tipo: "pesos", llenar: true },
    { titulo: "IVA (%)", tipo: "porcentaje", llenar: true },
    { titulo: "Total antes de IVA", tipo: "pesos", formula: `{Cantidad} * ${mensual ? "{Meses} * " : ""}{${precio}}`, sumar: true },
    { titulo: "Valor del IVA", tipo: "pesos", formula: "{Total antes de IVA} * {IVA (%)}", sumar: true },
    { titulo: "Total con IVA", tipo: "pesos", formula: "{Total antes de IVA} + {Valor del IVA}", sumar: true },
  ];

  return {
    nombre: "Cotización",
    titulo: "Cuadro de cotización",
    instrucciones: [
      "Llene solo las celdas amarillas. Los totales se calculan solos.",
      `Escriba el valor ${mensual ? "mensual" : "unitario"} en pesos colombianos y sin IVA. En la columna de IVA ponga el porcentaje que aplica, o 0 % si está excluido o exento.`,
      ...(mensual ? ["En una fila que se paga una sola vez, con 1 en Meses, escriba el valor de cada unidad."] : []),
      "Si no ofrece un ítem, deje sus celdas en blanco. No agregue, quite ni cambie filas o columnas, para poder comparar las ofertas.",
      ...(flete ? ["Llene primero la hoja Flete por municipio y pase su total a la fila de transporte de esta hoja."] : []),
      "Devuelva este archivo en Excel y una copia en PDF firmada por el representante legal.",
    ],
    columnas,
    filas: filas.map((f) => {
      const global = GLOBAL.test(primerTexto(f));
      const cuanto = (i: number, esMes: boolean): Dato => {
        if (i < 0) return esMes ? null : { numero: 1 };
        const t = limpio(f[i]);
        const n = numero(t, esMes) ?? (global || (esMes && NO_APLICA.test(t)) ? 1 : null);
        return n === null ? texto(t) : { numero: n };
      };
      return [
        ...textos.map(({ i, llenar }) => texto(llenar || (global && porLlenar(f[i])) ? "" : limpio(f[i]).replace(CON_IVA, ""))),
        ...(pideMarca ? [null] : []),
        cuanto(cantidad, false),
        ...(mensual ? [cuanto(mes, true)] : []),
        null, null, null, null, null,
      ];
    }),
  };
}

/** Las fichas técnicas en una hoja, con lo que ofrece el proveedor frente a cada mínimo. */
function hojaDeFichas(numerales: readonly ConTabla[]): HojaLibro | null {
  let elemento = "";
  const filas = numerales.flatMap((n) => {
    const titulos = n.tabla.columnas.map(plano);
    const caracteristica = titulos.findIndex((t) => /^caracteristica|^requisito|^componente/.test(t));
    const minimo = titulos.findIndex((t) => /especificacion|minim/.test(t));
    if (caracteristica < 0 || minimo < 0 || caracteristica === minimo) return [];
    elemento = sinNumero(n.titulo) || elemento;
    return n.tabla.filas.map((f) => [elemento, limpio(f[caracteristica]), limpio(f[minimo]), "", ""]);
  });
  if (!filas.length) return null;
  return {
    nombre: "Ficha técnica",
    titulo: "Ficha técnica mínima y lo que ofrece",
    instrucciones: ["Frente a cada mínimo escriba lo que trae el equipo o servicio que ofrece y si cumple.", "Anexe la ficha técnica del fabricante con marca, modelo y fotografías."],
    columnas: [
      { titulo: "Elemento", tipo: "texto" },
      { titulo: "Característica", tipo: "texto" },
      { titulo: "Especificación mínima", tipo: "texto" },
      { titulo: "Especificación ofrecida", tipo: "texto", llenar: true },
      { titulo: "Cumple (Sí o No)", tipo: "texto", llenar: true },
    ],
    filas: filas.map((f) => f.map(texto)),
  };
}

const esMunicipio = (t: string) => /^municipio\b/.test(plano(t));
const esTotal = (f: readonly string[]) => f.some((v) => /^total\b/.test(plano(limpio(v))));

/** Una tabla por municipio o por sede, sin su fila de total y con las cantidades como número. */
function distribucion({ tabla, titulo }: ConTabla) {
  const filas = tabla.filas.filter((f) => !esTotal(f)).map((f) => tabla.columnas.map((_, i) => limpio(f[i])));
  const numericas = tabla.columnas.map((c, i) => !/dane|codigo|latitud|longitud|coordenada/.test(plano(c)) && filas.length > 0 && filas.some((f) => f[i]) && filas.every((f) => !f[i] || numero(f[i]) !== null));
  // Un Excel no admite dos columnas con el mismo título.
  const titulos = tabla.columnas.map(limpio);
  const columnas = titulos.map((t, i) => (titulos.findIndex((o) => plano(o) === plano(t)) === i && t ? t : `${t || "Columna"} ${i + 1}`));
  return { titulo: sinNumero(titulo), columnas, numericas, filas };
}
type Distribucion = ReturnType<typeof distribucion>;

/**
 * Las relaciones de sedes en una sola, con una columna de cantidad por ítem.
 * El código DANE no basta para reconocer una sede: a veces es el de la institución.
 */
function unirSedes(tablas: readonly Distribucion[]): Distribucion[] {
  const claves = (d: Distribucion) => d.columnas.filter((_, i) => !d.numericas[i]).map(plano);
  const cantidades = (d: Distribucion) => d.columnas.filter((_, i) => d.numericas[i]);
  const [primera, ...resto] = tablas;
  const todas = tablas.flatMap(cantidades).map(plano);
  const iguales = resto.every((d) => [...claves(d)].sort().join("|") === [...claves(primera)].sort().join("|"));
  if (!resto.length || !iguales || new Set(todas).size !== todas.length) return [...tablas];

  const orden = claves(primera);
  const textos = primera.columnas.filter((_, i) => !primera.numericas[i]);
  const filas = new Map<string, string[]>();
  let desde = textos.length;
  for (const d of tablas) {
    const cuantas = d.columnas.flatMap((_, i) => (d.numericas[i] ? [i] : []));
    for (const f of d.filas) {
      const texto = orden.map((c) => f[d.columnas.findIndex((o) => plano(o) === c)]);
      const base = texto.map(plano).join("|");
      // Dos filas iguales en la misma relación son dos entregas: no se pisan.
      let clave = base;
      for (let k = 2; filas.get(clave)?.slice(desde, desde + cuantas.length).some(Boolean); k++) clave = `${base}#${k}`;
      const fila = filas.get(clave) ?? [...texto, ...todas.map(() => "")];
      cuantas.forEach((i, k) => (fila[desde + k] = f[i]));
      filas.set(clave, fila);
    }
    desde += cuantas.length;
  }
  const columnas = [...textos, ...tablas.flatMap(cantidades)];
  const municipio = columnas.findIndex(esMunicipio);
  return [
    {
      titulo: "Relación de sedes",
      columnas,
      numericas: columnas.map((_, i) => i >= textos.length),
      filas: [...filas.values()].sort((a, b) => a[municipio].localeCompare(b[municipio], "es")),
    },
  ];
}

const hojaDeDistribucion = (nombre: string, d: Distribucion): HojaLibro => ({
  nombre,
  titulo: d.titulo || "Lugares de entrega",
  columnas: d.columnas.map((titulo, i): ColumnaLibro => ({ titulo, tipo: d.numericas[i] ? "numero" : "texto", sumar: d.numericas[i] })),
  filas: d.filas.map((f) => f.map((v, i) => {
    const n = d.numericas[i] ? numero(v) : null;
    return n === null ? texto(v) : { numero: n };
  })),
});

function hojaDeFlete(lugares: readonly Distribucion[], porSede: boolean): HojaLibro {
  const sedes = new Map<string, { nombre: string; claves: Set<string> }>();
  for (const d of lugares) {
    const municipio = d.columnas.findIndex(esMunicipio);
    for (const f of d.filas) {
      const m = sedes.get(plano(f[municipio])) ?? { nombre: f[municipio], claves: new Set<string>() };
      m.claves.add(f.filter((_, i) => !d.numericas[i]).map(plano).join("|"));
      sedes.set(plano(f[municipio]), m);
    }
  }
  const filas = [...sedes.values()].sort((a, b) => a.nombre.localeCompare(b.nombre, "es"));
  return {
    nombre: "Flete por municipio",
    titulo: "Transporte e instalación por municipio",
    instrucciones: ["Escriba lo que cuesta llevar e instalar todo lo que ofrece en las sedes de cada municipio, en pesos y sin IVA.", "Pase el total a la fila de transporte de la hoja Cotización."],
    columnas: [
      { titulo: "Municipio", tipo: "texto" },
      ...(porSede ? [{ titulo: "Sedes", tipo: "numero" as const, sumar: true }] : []),
      { titulo: "Transporte e instalación antes de IVA", tipo: "pesos", llenar: true, sumar: true },
    ],
    filas: filas.map((m) => [texto(m.nombre), ...(porSede ? [{ numero: m.claves.size }] : []), null]),
  };
}

const DATOS_OFERTA = [
  "Razón social del proveedor", "NIT", "Representante legal", "Persona de contacto", "Correo electrónico", "Teléfono", "Fecha de la cotización",
  "Vigencia de la oferta (mínimo doce meses)", "Forma de pago", "Tiempo de entrega", "Garantía",
];

/** El libro para el proveedor, o null si la solicitud no trae un cuadro para poner precios. */
export function libroCotizacion({ contenido, ambito, proyecto }: { contenido: Pick<CertificadoRedactado, "numerales" | "despuesDeFirma">; ambito: string; proyecto: string }): LibroCotizacion | null {
  const numerales = conTabla(contenido);
  const conPrecio = cuadros(numerales);
  const fichas = hojaDeFichas(numerales);

  // El detalle por sede ya dice cuánto va a cada municipio: los cuadros por municipio solo van si no lo hay.
  const lugares = numerales.filter((n) => !conPrecio.includes(n) && n.tabla.columnas.some(esMunicipio)).map(distribucion).filter((d) => d.filas.length > 0);
  const deSedes = lugares.filter((d) => d.columnas.some((c) => /\bdane\b/.test(plano(c))));
  const entregas = deSedes.length ? unirSedes(deSedes) : lugares;
  const transporte = conPrecio.some(({ tabla }) => tabla.filas.some((f) => TRANSPORTE.test(primerTexto(f))));
  const flete = transporte && entregas.length > 0 ? hojaDeFlete(entregas, deSedes.length > 0) : null;

  const cotizacion = conPrecio.flatMap((n) => hojaDeCotizacion(n, { bienes: !!fichas, flete: !!flete }) ?? []);
  if (!cotizacion.length) return null;
  return {
    titulo: `Cotización. ${ambito}`,
    subtitulo: proyecto,
    hojas: [
      ...cotizacion,
      ...(flete ? [flete] : []),
      ...(fichas ? [fichas] : []),
      ...entregas.map((d) => hojaDeDistribucion(deSedes.length ? "Sedes" : "Municipios", d)),
      {
        nombre: "Datos de la oferta",
        titulo: "Datos de la oferta",
        columnas: [{ titulo: "Dato", tipo: "texto" }, { titulo: "Respuesta del proveedor", tipo: "texto", llenar: true }],
        filas: DATOS_OFERTA.map((d) => [texto(d), null]),
      },
    ],
  };
}
