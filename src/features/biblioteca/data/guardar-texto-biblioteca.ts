import "server-only";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { documentosBiblioteca, seccionesBiblioteca, type EstadoTexto } from "@/db/schema";

/** Una sección de un documento largo (el Anexo 1 por línea de inversión), lista para guardar. */
export type SeccionParaGuardar = {
  id: string;
  titulo: string;
  paginas: [number, number];
  tokens: number;
  texto: string;
};

export type TextoBiblioteca = {
  /** Null cuando el texto ya se guardó y falta que Hugo lo clasifique y ubique. */
  estado: EstadoTexto | null;
  versionExtraccion: number;
  paginas: number;
  texto: string | null;
  tokens: number;
  sha256: string;
  /** Si la extracción falló, reemplaza el aviso temporal de "Hugo está leyendo...". */
  descripcion?: string;
  /** Las secciones del documento. Reemplazan las que tuviera: un texto nuevo trae sus propias secciones. */
  secciones: SeccionParaGuardar[];
};

/** Guarda lo que extrajo la función de Inngest. Si el archivo se retiró mientras tanto, no hace nada. */
export async function guardarTextoBiblioteca(id: string, { secciones, ...datos }: TextoBiblioteca) {
  await db.transaction(async (tx) => {
    const filas = await tx
      .update(documentosBiblioteca)
      .set(datos)
      .where(eq(documentosBiblioteca.id, id))
      .returning({ id: documentosBiblioteca.id });
    if (filas.length === 0) return;
    await reemplazarSecciones(tx, id, secciones);
  });
}

export type Transaccion = Parameters<Parameters<typeof db.transaction>[0]>[0];

/** Borra las secciones del documento y guarda las nuevas, dentro de la transacción que guarda su texto. */
export async function reemplazarSecciones(tx: Transaccion, id: string, secciones: SeccionParaGuardar[]) {
  await tx.delete(seccionesBiblioteca).where(eq(seccionesBiblioteca.documentoId, id));
  if (secciones.length === 0) return;
  await tx.insert(seccionesBiblioteca).values(
    secciones.map((s, orden) => ({
      documentoId: id,
      seccion: s.id,
      orden,
      titulo: s.titulo,
      paginaDesde: s.paginas[0],
      paginaHasta: s.paginas[1],
      tokens: s.tokens,
      texto: s.texto,
    })),
  );
}

/** Reemplaza las secciones de un documento sin tocar su texto: para partir uno que se guardó entero. */
export async function guardarSeccionesBiblioteca(id: string, secciones: SeccionParaGuardar[]) {
  await db.transaction((tx) => reemplazarSecciones(tx, id, secciones));
}
