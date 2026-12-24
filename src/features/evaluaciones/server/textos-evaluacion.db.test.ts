import { expect, it } from "vitest";
import { crearDocumentoConVersion, crearProyecto } from "@test/db/fixtures";
import { expedienteConTexto } from "@/db/expediente";
import { guardarTextoDocumento } from "@/features/expediente/data/guardar-texto-documento";
import { obtenerInsumos } from "../data/obtener-insumos";
import { insumosConTextos } from "./textos-evaluacion";

it("omite el texto al comparar, solo carga el libro grande al planear y conserva los originales al evaluar", async () => {
  const { id } = await crearProyecto();
  const carta = await crearDocumentoConVersion(id, "Carta.pdf");
  const libro = await crearDocumentoConVersion(id, "Precios.xlsb");
  const escaneo = await crearDocumentoConVersion(id, "Escaneo.pdf");
  const guardar = (versionId: string, texto: string | null) => guardarTextoDocumento({
    versionId, version: 3, texto, estado: texto ? "texto" : "no_legible", paginas: 1, sha256: versionId,
  });
  const contenido = "## Hoja: Cotización\n" + "Silla | 20 | $150.000\n".repeat(20_000);
  await guardar(carta.versionId, "Autorizado 📄".repeat(1000));
  await guardar(libro.versionId, contenido);
  await guardar(escaneo.versionId, null);

  const base = await obtenerInsumos(id);
  for (const d of base!.documentos) expect(d.texto).not.toHaveProperty("texto");
  const plan = await insumosConTextos(id, true);
  expect(plan!.documentos.filter((d) => d.texto?.texto).map((d) => d.versionId)).toEqual([libro.versionId]);
  const originales = await expedienteConTexto(id);
  for (let i = 0; i < 3; i++) expect((await insumosConTextos(id))!.documentos).toEqual(originales);
  await guardar(libro.versionId, "## Hoja: Cotización corregida\n" + contenido);
  expect((await insumosConTextos(id))!.documentos).toEqual(await expedienteConTexto(id));
});
