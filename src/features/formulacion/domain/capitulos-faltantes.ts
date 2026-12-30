import type { CapituloDocumento, DocumentoTecnico, ObservacionFormulacion } from "@/db/schema";
import type { SalidaGrupo } from "../schemas";
import { CAPITULOS, type Capitulo, type Grupo } from "./capitulos";

/**
 * Los capítulos que el formulador debía entregar y no entregó. DeepSeek a
 * veces omite alguno o lo deja vacío: el esquema acepta cualquier lista porque
 * es el mismo para todos los grupos.
 */

const conTexto = (c: CapituloDocumento) =>
  [...c.bloques, ...c.apartados.flatMap((a) => a.bloques)].some((b) => {
    switch (b.tipo) {
      case "parrafo":
        return b.texto.trim() !== "";
      case "lista":
        return b.items.some((i) => i.trim() !== "");
      case "tabla":
        return b.filas.length > 0;
      case "vista":
        return true;
      // El árbol lo dibuja el código: solo, no cuenta como capítulo redactado.
      case "arbol":
        return false;
    }
  });

const faltanEn = (capitulos: readonly CapituloDocumento[], esperados: readonly Capitulo[]) => {
  const escritos = new Set(capitulos.filter(conTexto).map((c) => c.id));
  return esperados.filter((c) => !escritos.has(c.id));
};

export const capitulosDelGrupo = (grupo: Grupo): Capitulo[] => CAPITULOS.filter((c) => (grupo.capitulos as readonly string[]).includes(c.id));

/** Los capítulos del grupo que no vinieron o vinieron vacíos. */
export const capitulosQueFaltan = (salida: SalidaGrupo, grupo: Grupo): Capitulo[] => faltanEn(salida.capitulos, capitulosDelGrupo(grupo));

/** La salida con los capítulos que faltaban, sacados de otra. Lo que ya estaba escrito no cambia. */
export function completarGrupo(salida: SalidaGrupo, otra: SalidaGrupo, grupo: Grupo): SalidaGrupo {
  const faltan = new Set<string>(capitulosQueFaltan(salida, grupo).map((c) => c.id));
  const nuevos = otra.capitulos.filter((c) => faltan.has(c.id) && conTexto(c));
  const repuestos = new Set(nuevos.map((c) => c.id));
  return { ...salida, capitulos: [...salida.capitulos.filter((c) => !repuestos.has(c.id)), ...nuevos], vacios: [...new Set([...salida.vacios, ...otra.vacios])] };
}

/** Un capítulo sin redactar impide aprobar el documento. */
export const revisarCapitulos = (documento: DocumentoTecnico): ObservacionFormulacion[] =>
  faltanEn(documento.capitulos, CAPITULOS).map((c) => ({
    capitulo: c.id,
    severidad: "alta",
    detalle: `El capítulo ${c.titulo} está sin redactar.`,
    sugerencia: "Redáctalo completo.",
  }));
