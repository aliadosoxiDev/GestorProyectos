import type { CertificadoRedactado, FichaMaestra, PendienteCertificado } from "@/db/schema";
import { claveEncabezado } from "@/lib/libros";

type Fila = { descartado: boolean; estado: string; id: string; versionGeneradaId: string | null; documento: { versionId: string } | null };

/** La revisión solo corresponde a esta combinación de Word activos. */
export function claveRevision(filas: Fila[]) {
  const activos = filas.filter(c => !c.descartado);
  if (!activos.length || activos.some(c => c.estado !== "listo" || !c.versionGeneradaId || c.versionGeneradaId !== c.documento?.versionId)) return null;
  return activos.map(c => c.versionGeneradaId).sort().join(",");
}

/** Lo que quien firma termina en el Word, en un solo punto. */
export function pendientesDelWord(contenido: CertificadoRedactado, revision: boolean): PendienteCertificado[] {
  const partes: string[] = [];
  const campos = new Set<string>();
  JSON.stringify(contenido, (k, v) => {
    if (k === "tablas") return undefined;
    if (typeof v === "string") for (const [campo] of v.matchAll(/\[[^\[\]]*\]/g)) campos.add(campo);
    return v;
  });
  if (campos.size) partes.push(campos.size === 1 ? "completar el campo resaltado" : `completar los ${campos.size} campos resaltados`);
  if (revision) partes.push("poner quién proyectó, revisó y aprobó");
  if (contenido.notaParaLaEntidad?.trim()) partes.push("resolver la nota y retirarla antes de firmar");
  return partes.length ? [{ texto: `En el Word: ${partes.join(", ")}.`, clase: "entidad" }] : [];
}

/** Compara identificadores literales sin depender de la lectura del modelo. */
export function campoIdentidad(dato: string) {
  const etiqueta = claveEncabezado(dato).replace(/:$/, "").trim();
  if (/^(?:codigo id mga|codigo mga|id mga|mga id|id del proyecto mga|(?:codigo|identificacion|numero)(?: del proyecto)? \((?:id )?mga\))$/.test(etiqueta)) return "ID MGA";
  if (/^(nombre (oficial )?del proyecto|proyecto)( \(mga\))?$/.test(etiqueta)) return "Nombre del proyecto";
  return null;
}

/** Tildes, mayúsculas, comillas y el punto final no cambian el identificador. */
export const claveIdentidad = (texto: string) => claveEncabezado(texto).replace(/^["“”«»']+|["“”«»'.\s]+$/g, "");

export function revisarIdentidad(ficha: FichaMaestra, documentos: { tipo?: string; nombre: string; contenido: CertificadoRedactado }[]) {
  const avisos: string[] = [];
  for (const campo of ["ID MGA", "Nombre del proyecto"]) {
    const esperado = ficha.datos.find(d => d.campo === campo)?.valor;
    const valores = new Map<string, string[]>();
    for (const d of documentos) {
      const campos = (d.contenido.ficha ?? []).filter(f => campoIdentidad(f.dato) === campo);
      // Sin ID MGA confirmado no hay qué exigirle a cada documento: lo dice una vez el control del paquete.
      if (ficha.seleccion?.aprobadas && (esperado || campo !== "ID MGA") && d.tipo !== "etnico" && d.tipo !== "cotizacion" &&
          !campos.some(f => f.detalle.trim() && !f.detalle.includes("["))) {
        avisos.push(`${d.nombre}. Falta ${campo} en la ficha del documento.`);
      }
      for (const f of campos) {
        if (!f.detalle.trim() || f.detalle.includes("[")) continue;
        const valor = claveIdentidad(f.detalle);
        valores.set(valor, [...(valores.get(valor) ?? []), d.nombre]);
      }
    }
    for (const [valor, nombres] of valores) {
      if (esperado ? valor !== claveIdentidad(esperado) : valores.size > 1)
        avisos.push(`${campo}. ${nombres.join(", ")} indica “${valor}”. ${esperado ? `La ficha maestra indica “${esperado}”.` : "Hay valores diferentes en el paquete."}`);
    }
  }
  return avisos;
}
