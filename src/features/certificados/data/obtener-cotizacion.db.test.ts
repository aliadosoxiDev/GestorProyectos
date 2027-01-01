import { eq } from "drizzle-orm";
import { expect, it } from "vitest";
import { db } from "@/db";
import { certificados, documentos, versionesDocumento, type CertificadoRedactado } from "@/db/schema";
import { crearDocumentoConVersion, crearProyecto } from "@test/db/fixtures";
import { archivosDelPaquete } from "./archivos-del-paquete";
import { obtenerCotizacion } from "./obtener-cotizacion";

const contenido = {
  numerales: [],
  despuesDeFirma: [{ titulo: "Cuadro", parrafos: [], notas: [], vinetas: [], tabla: { columnas: ["Ítem", "Cantidad", "Valor unitario"], filas: [["Portátil", "700", "[valor]"]] } }],
} as unknown as CertificadoRedactado;

it("da la solicitud para su Excel mientras el Word sea el que escribió Hugo", async () => {
  const proyecto = await crearProyecto();
  const documento = await crearDocumentoConVersion(proyecto.id);
  const [{ id }] = await db
    .insert(certificados)
    .values({ proyectoId: proyecto.id, tipo: "cotizacion", ambito: "Portátiles", estado: "listo", documentoId: documento.id, versionGeneradaId: documento.versionId, contenido })
    .returning({ id: certificados.id });

  expect(await obtenerCotizacion(proyecto.id, id)).toMatchObject({ ambito: "Portátiles", contenido });
  expect(await obtenerCotizacion((await crearProyecto()).id, id)).toBeNull();
  expect((await archivosDelPaquete(proyecto.id))!.archivos[0].libro?.hojas[0].filas[0].slice(0, 2)).toEqual([{ texto: "Portátil" }, { numero: 700 }]);

  const [nueva] = await db
    .insert(versionesDocumento)
    .values({ documentoId: documento.id, numero: 2, storagePath: "firmada", mimeType: "application/pdf", tamanoBytes: 1 })
   .returning({ id: versionesDocumento.id });
  await db.update(documentos).set({ versionActualId: nueva.id }).where(eq(documentos.id, documento.id));
  expect(await obtenerCotizacion(proyecto.id, id)).toBeNull();
});
