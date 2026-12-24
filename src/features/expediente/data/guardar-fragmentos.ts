import "server-only";
import { and, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { fragmentosDocumento, textosDocumento } from "@/db/schema";

/** Un fragmento como lo arma `fragmentosParaIndice`. */
type Fragmento = {
  orden: number;
  desde: number;
  pagina: number | null;
  texto: string;
  clave: string;
  /** Términos separados por espacio: Postgres los guarda en el `tsvector` con sus posiciones. */
  terminos: string;
  temas: number[];
  largo: number;
};

/** Filas por `insert`: un libro de 11 millones de caracteres son unos 11.000 fragmentos. */
const POR_TANDA = 500;

/**
 * Reemplaza los fragmentos de una versión y marca su texto como indexado con
 * `indice`. Solo si el texto guardado sigue teniendo `huella`: si se volvió a
 * extraer mientras se fragmentaba, no guarda nada y devuelve false.
 */
export async function guardarFragmentos(versionId: string, huella: string, indice: number, fragmentos: readonly Fragmento[]) {
  return db.transaction(async (tx) => {
    // Bloquea la fila: una extracción en paralelo espera a que esto termine.
    const [texto] = await tx
      .select({ huella: textosDocumento.huella })
      .from(textosDocumento)
      .where(eq(textosDocumento.versionId, versionId))
      .for("update");
    if (texto?.huella !== huella) return false;
    await tx.delete(fragmentosDocumento).where(eq(fragmentosDocumento.versionId, versionId));
    for (let i = 0; i < fragmentos.length; i += POR_TANDA) {
      await tx.insert(fragmentosDocumento).values(
        fragmentos.slice(i, i + POR_TANDA).map(({ terminos, ...f }) => ({
          versionId,
          ...f,
          terminos: sql`to_tsvector('simple', ${terminos})`,
        })),
      );
    }
    await tx.update(textosDocumento).set({ indice }).where(and(eq(textosDocumento.versionId, versionId), eq(textosDocumento.huella, huella)));
    return true;
  });
}
