/**
 * La biblioteca de referencia para las pruebas: el índice y los textos que
 * vivían en el repositorio hasta diciembre de 2026, cuando la biblioteca pasó
 * entera a la base. Sirve para probar la selección, el índice del prompt y la
 * búsqueda con documentos reales sin levantar Postgres. La app no los lee.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import type { CategoriaBiblioteca } from "@/db/schema";
import type { DocumentoReferencia, IndiceReferencia } from "@/features/referencia/server/referencia";
import indiceJson from "./biblioteca/indice.json";

const DIAGNOSTICOS = new Set(["encuesta-diagnostico-dotacion-ie", "encuesta-diagnostica-tic", "cuadros-diagnostico-educacion"]);

function categoria(doc: { id: string; tipo: string }): CategoriaBiblioteca {
  if (doc.id.startsWith("certificado-")) return "certificados";
  if (doc.tipo === "ejemplo" || DIAGNOSTICOS.has(doc.id)) return "diagnosticos";
  if (doc.tipo === "lista") return "listas";
  if (doc.tipo === "normativa") return "normativa";
  return "plantillas";
}

type DocumentoJson = Omit<DocumentoReferencia, "categoria" | "subido">;

export const INDICE_PRUEBA: IndiceReferencia = {
  documentos: (indiceJson.documentos as unknown as DocumentoJson[]).map((d) => ({
    ...d,
    categoria: categoria(d),
    subido: { storagePath: `referencia/${d.sha256}`, mimeType: "application/pdf", estado: "texto", ubicacionPendiente: false },
  })),
};

/** Carpeta de los textos de prueba: las `ruta` del índice son relativas a ella. */
export const DIR_BIBLIOTECA_PRUEBA = path.join(import.meta.dirname, "biblioteca");

/** El texto de una pieza del índice de prueba. */
export function textoPrueba(ruta: string): string {
  return readFileSync(path.join(DIR_BIBLIOTECA_PRUEBA, ruta), "utf8");
}
