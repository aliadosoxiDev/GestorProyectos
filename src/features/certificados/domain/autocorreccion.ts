import type { CertificadoRedactado, FichaMaestra, NumeralCertificado, TablaCertificado, TablaDeDatos } from "@/db/schema";
import { claveEncabezado } from "@/lib/libros";
import type { TipoCertificado } from "./catalogo";
import { columnaDane } from "./consolidar";
import { CANTIDAD, cruzarConAnexo } from "./cruce";
import { faltaIdMga } from "./ficha-maestra";
import { campoIdentidad, claveIdentidad, revisarIdentidad } from "./revision";

/**
 * Las sedes o activos del anexo que le tocan a un documento, armadas por el
 * código: las de su municipio, o todas en un documento de todo el proyecto.
 * Con ellas se revisa y se corrige el documento antes de guardar su Word.
 */
export type SedesDeReferencia = TablaCertificado;

const buscar = (titulos: readonly string[], patron: RegExp, excluir = -1) =>
  titulos.findIndex((t, i) => i !== excluir && patron.test(claveEncabezado(t).replaceAll("_", " ")));

/** La tabla de sedes del anexo para el documento. Null si el anexo no permite armarla. */
export function especificacionSedes(titulos: readonly string[], alcance: TipoCertificado["alcance"]): TablaDeDatos | null {
  if (alcance === "grupo" || alcance === "secretaria") return null;
  const municipio = buscar(titulos, /^municipio\b/);
  if (alcance === "municipio" && municipio < 0) return null;
  const dane = columnaDane(titulos);
  const institucion = buscar(titulos, /^(institucion|establecimiento)/);
  const sede = buscar(titulos, /^(nombre (de (la )?)?)?sede\b/, dane);
  const valor = (i: number) => (i >= 0 ? [{ tipo: "valor" as const, titulo: titulos[i], columna: titulos[i], valores: null }] : []);
  return {
    origen: null,
    filtro: alcance === "municipio" ? [{ columna: titulos[municipio], valores: ["{ambito}"] }] : [],
    agruparPor: [],
    ordenarPor: [],
    columnas: [{ tipo: "numero", titulo: "No.", columna: null, valores: null }, ...valor(municipio), ...valor(institucion), ...valor(sede), ...valor(dane)],
    total: false,
  };
}

type Documento = {
  ficha: FichaMaestra;
  tipo: TipoCertificado;
  ambito: string;
  nombre: string;
  contenido: CertificadoRedactado;
  sedes: SedesDeReferencia | null;
};

const conIdentidad = (tipo: TipoCertificado) => tipo.id !== "etnico" && tipo.id !== "cotizacion";

/** Lo que los controles del paquete reprocharían a este documento, contado en código. */
export function erroresDelDocumento({ ficha, tipo, ambito, nombre, contenido, sedes }: Documento): string[] {
  const errores = conIdentidad(tipo) ? revisarIdentidad(ficha, [{ tipo: tipo.id, nombre, contenido }]) : [];
  if (sedes) {
    const cruce = cruzarConAnexo(sedes, [{ nombre, tipo: tipo.id, alcance: tipo.alcance, ambito, contenido }]);
    errores.push(...cruce.filter((h) => !h.includes("el paquete no tiene certificado del alcalde")));
  }
  for (const e of contenido.erroresTablas ?? []) errores.push(`${nombre}. ${e}`);
  return errores;
}

/** Los datos confirmados con que Hugo corrige: la identidad de la ficha maestra y la cifra del anexo. */
export function datosConfirmados({ ficha, tipo, ambito, sedes }: Pick<Documento, "ficha" | "tipo" | "ambito" | "sedes">): string[] {
  const datos = ficha.datos.filter((d) => d.campo === "ID MGA" || d.campo === "Nombre del proyecto").map((d) => `${d.campo}: ${d.valor}`);
  if (sedes) datos.push(`El anexo tiene ${sedes.filas.length} filas${tipo.alcance === "municipio" ? ` de ${ambito}` : ""}.`);
  return datos;
}

const formato = new Intl.NumberFormat("es-CO");

const ORDINALES = ["PRIMERO", "SEGUNDO", "TERCERO", "CUARTO", "QUINTO", "SEXTO", "SÉPTIMO", "OCTAVO", "NOVENO", "DÉCIMO", "UNDÉCIMO", "DUODÉCIMO"];

/** El título de un numeral nuevo al final, con la numeración que traen los demás. */
export function tituloSiguiente(numerales: readonly NumeralCertificado[], texto: string) {
  const ultimo = numerales.findLast((n) => n.titulo.trim() && !n.seccion)?.titulo.trim() ?? "";
  const numero = ultimo.match(/^(\d+)\s*[.)]/);
  if (numero) return `${Number(numero[1]) + 1}. ${texto}`;
  const ordinal = ORDINALES.findIndex((o) => claveEncabezado(ultimo).startsWith(claveEncabezado(o)));
  if (ordinal >= 0 && ordinal + 1 < ORDINALES.length) return `${ORDINALES[ordinal + 1]}. ${texto}`;
  return texto;
}

/** Los códigos de una tabla del Word sin la fila de total. Null si no tiene columna DANE. */
function codigosDeTabla(tabla: TablaCertificado | null) {
  if (!tabla) return null;
  const i = columnaDane(tabla.columnas);
  if (i < 0) return null;
  return tabla.filas.filter((f) => !/^total\b/.test(claveEncabezado(f[0]))).map((f) => String(f[i] ?? "").trim());
}

const mismos = (a: readonly string[], b: ReadonlySet<string>) => a.length === b.size && new Set(a).size === a.length && a.every((c) => b.has(c));

/** La tabla de sedes como va en el Word: sin la columna de municipio en un documento municipal. */
function tablaParaWord(sedes: SedesDeReferencia, municipal: boolean): TablaCertificado {
  const m = municipal ? sedes.columnas.findIndex((c) => /^municipio\b/.test(claveEncabezado(c))) : -1;
  const sin = <T,>(fila: readonly T[]) => fila.filter((_, i) => i !== m);
  return { columnas: sin(sedes.columnas), filas: sedes.filas.map(sin) };
}

/**
 * Lo que el código corrige sin preguntar, con datos ya confirmados: el nombre
 * del proyecto y el ID MGA de la ficha maestra, la cifra de sedes o activos
 * del anexo en la ficha, y la tabla de sedes del certificado del alcalde.
 */
export function corregirDocumento({ ficha, tipo, ambito, contenido, sedes }: Omit<Documento, "nombre">): CertificadoRedactado {
  let filas = [...(contenido.ficha ?? [])];

  if (conIdentidad(tipo)) {
    const nombre = ficha.datos.find((d) => d.campo === "Nombre del proyecto")?.valor;
    // Una fila con el nombre del proyecto como etiqueta queda rota: se reemplaza por las dos bien hechas.
    if (nombre) filas = filas.filter((f) => claveIdentidad(f.dato) !== claveIdentidad(nombre));
    const nuevas: typeof filas = [];
    for (const [campo, etiqueta] of [["Nombre del proyecto", "Nombre del proyecto"], ["ID MGA", "Código ID MGA"]] as const) {
      const valor = ficha.datos.find((d) => d.campo === campo)?.valor;
      const i = filas.findIndex((f) => campoIdentidad(f.dato) === campo);
      // El equipo confirmó sin ID MGA: el renglón va resaltado para llenarlo, no se omite.
      if (!valor && i < 0 && campo === "ID MGA" && faltaIdMga(ficha)) nuevas.push({ dato: etiqueta, detalle: "[código ID MGA]" });
      if (!valor) continue;
      if (i >= 0) filas[i] = { ...filas[i], detalle: valor };
      else nuevas.push({ dato: etiqueta, detalle: valor });
    }
    filas = [...nuevas, ...filas];
  }

  if (sedes && tipo.alcance !== "grupo") {
    const esperado = formato.format(sedes.filas.length);
    filas = filas.map((f) => {
      if (!/localizaci|sedes|activos|predios/i.test(f.dato) || f.detalle.includes("[")) return f;
      const m = f.detalle.match(CANTIDAD);
      return m && Number(m[1].replace(/\./g, "")) !== sedes.filas.length ? { ...f, detalle: f.detalle.replace(m[0], `${esperado} ${m[2]}`) } : f;
    });
  }

  let numerales = contenido.numerales;
  const codigos = sedes && tipo.id === "alcalde" ? codigosDeTabla(sedes) : null;
  if (sedes && codigos) {
    const esperados = new Set(codigos);
    const conDane = numerales.map((n) => codigosDeTabla(n.tabla));
    if (!conDane.some((c) => c && mismos(c, esperados))) {
      const tabla = tablaParaWord(sedes, tipo.alcance === "municipio");
      const i = conDane.findIndex((c) => c !== null);
      numerales =
        i >= 0
          ? numerales.map((n, j) => (j === i ? { ...n, tabla } : n))
          : [
              ...numerales,
              {
                titulo: tituloSiguiente(numerales, "SEDES EDUCATIVAS BENEFICIARIAS"),
                parrafos: [`Las sedes educativas oficiales de ${ambito} que hacen parte del proyecto son las siguientes:`],
                tabla,
                notas: [],
                vinetas: [],
              },
            ];
    }
  }

  return { ...contenido, ficha: filas, numerales };
}
