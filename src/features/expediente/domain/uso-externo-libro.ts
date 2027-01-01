import { archivosNombrados } from "@/features/conversaciones/domain/repaso-documento";
import { pasajesInternos, referenciasInternas } from "@/features/conversaciones/domain/uso-externo";
import { claveEncabezado } from "@/lib/libros";

/** Vista mínima de una hoja para revisar texto visible sin acoplar el dominio a SheetJS. */
export type HojaTexto = {
  nombre: string;
  filas: readonly (readonly { texto: string }[])[];
};

const MAX_HALLAZGOS = 8;
const ES_HOJA_FUENTES = /^fuentes(?:\s+y\s+supuestos)?$/;

function letraColumna(indice: number): string {
  let letras = "";
  for (let n = indice + 1; n > 0; n = Math.floor((n - 1) / 26)) letras = String.fromCharCode(65 + ((n - 1) % 26)) + letras;
  return letras;
}

/** Nombres base de archivos del expediente que parecen nombre técnico de archivo (p. ej. `Cotizacion_AgroMaq_2026`). */
function basesTecnicas(archivos: readonly string[]): string[] {
  return [...new Set(
    archivos
      .map((a) => a.split("/").at(-1)!.replace(/\.[a-z0-9]{2,5}$/i, "").trim())
      .filter((base) => base.length >= 8 && /[_\d]/.test(base) && !/^\d+$/.test(base)),
  )];
}

/** Si un nombre de archivo mencionado en una celda corresponde a uno que está en el expediente. */
function esDelExpediente(candidato: string, archivos: readonly string[]): boolean {
  const c = claveEncabezado(candidato.split("/").at(-1)!);
  if (!c) return false;
  return archivos.some((a) => {
    const base = claveEncabezado(a.split("/").at(-1)!);
    return base === c || base.replace(/^\d+[a-z]?[\s._-]+/, "") === c;
  });
}

type HallazgoCrudo = { clave: string; descripcion: string };

function hallazgosDeTexto(texto: string, archivos: readonly string[], bases: readonly string[]): HallazgoCrudo[] {
  const encontrados: HallazgoCrudo[] = [];
  const claveTexto = claveEncabezado(texto);
  const nombres = archivosNombrados([texto]).filter((n) => esDelExpediente(n, archivos));
  for (const n of nombres) {
    encontrados.push({ clave: `archivo|${claveEncabezado(n)}`, descripcion: `nombra un archivo del expediente («${n}»)` });
  }
  // Nombres con espacios del expediente que no van entre comillas (p. ej. `Matriz sedes Boyacá nov 2026.xlsx`).
  for (const archivo of archivos) {
    const soloNombre = archivo.split("/").at(-1)!.trim();
    const claveArchivo = claveEncabezado(soloNombre);
    if (claveArchivo && claveTexto.includes(claveArchivo) && !nombres.some((n) => claveEncabezado(n) === claveArchivo)) {
      encontrados.push({ clave: `archivo|${claveArchivo}`, descripcion: `nombra un archivo del expediente («${soloNombre}»)` });
    }
  }
  for (const base of bases) {
    const claveBase = claveEncabezado(base);
    if (claveTexto.includes(claveBase) && !encontrados.some((e) => e.clave.includes(claveBase))) {
      encontrados.push({ clave: `archivo|${claveBase}`, descripcion: `nombra un archivo del expediente («${base}»)` });
    }
  }
  for (const ref of referenciasInternas([texto], archivos)) {
    encontrados.push({ clave: `ref|${claveEncabezado(ref)}`, descripcion: `refiere a un archivo interno del equipo («${ref}»)` });
  }
  for (const interno of pasajesInternos([texto])) {
    encontrados.push({ clave: `interno|${interno.que}|${claveEncabezado(interno.pasaje)}`, descripcion: `${interno.que} («${interno.pasaje}»)` });
  }
  return encontrados;
}

/**
 * Revisa un Excel marcado como `externo`: no puede llevar hoja Fuentes, nombres
 * de archivos del expediente ni pasajes internos, salvo que ese texto ya viniera
 * en el libro original que se está editando. Devuelve cada hallazgo con hoja y celda.
 */
export function problemasExternoLibro(
  hojas: readonly HojaTexto[],
  originales: readonly (readonly HojaTexto[])[],
  archivosExpediente: readonly string[] = [],
): string[] {
  const bases = basesTecnicas(archivosExpediente);
  const hojasOriginales = new Set(originales.flatMap((libro) => libro.map((h) => claveEncabezado(h.nombre))));
  const clavesOriginales = new Set<string>();
  for (const libro of originales) {
    for (const h of libro) {
      for (const x of hallazgosDeTexto(h.nombre, archivosExpediente, bases)) clavesOriginales.add(x.clave);
      for (const fila of h.filas) {
        for (const c of fila) {
          if (!c.texto) continue;
          for (const x of hallazgosDeTexto(c.texto, archivosExpediente, bases)) clavesOriginales.add(x.clave);
        }
      }
    }
  }

  const problemas: string[] = [];
  const vistas = new Set<string>();
  const agregar = (clave: string, mensaje: string) => {
    if (clavesOriginales.has(clave) || vistas.has(clave)) return;
    vistas.add(clave);
    problemas.push(mensaje);
  };

  for (const h of hojas) {
    const claveHoja = claveEncabezado(h.nombre);
    if (ES_HOJA_FUENTES.test(claveHoja) && !hojasOriginales.has(claveHoja)) {
      agregar(`hoja|${claveHoja}`, `Hoja "${h.nombre}": un Excel externo no lleva hoja de fuentes ni nombres de archivos del equipo.`);
    }
    for (const x of hallazgosDeTexto(h.nombre, archivosExpediente, bases)) {
      agregar(x.clave, `Hoja "${h.nombre}" (nombre de la pestaña): ${x.descripcion}.`);
    }
    for (let r = 0; r < h.filas.length; r++) {
      const fila = h.filas[r];
      for (let c = 0; c < fila.length; c++) {
        const texto = fila[c]?.texto;
        if (!texto) continue;
        const coord = `${letraColumna(c)}${r + 1}`;
        for (const x of hallazgosDeTexto(texto, archivosExpediente, bases)) {
          agregar(x.clave, `Hoja "${h.nombre}", celda ${coord}: ${x.descripcion}.`);
        }
      }
    }
  }

  if (problemas.length <= MAX_HALLAZGOS) return problemas;
  const resto = problemas.length - MAX_HALLAZGOS;
  return [...problemas.slice(0, MAX_HALLAZGOS), `Y ${resto} hallazgos más de contenido interno o nombres de archivos en el libro externo.`];
}
