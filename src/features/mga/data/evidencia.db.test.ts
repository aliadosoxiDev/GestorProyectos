import { expect, it } from "vitest";
import { crearDocumentoConVersion, crearProyecto } from "@test/db/fixtures";
import { db } from "@/db";
import { textosDocumento } from "@/db/schema";
import { guardarSugerencias } from "./guardar-sugerencias";
import { expedienteMga } from "./expediente-mga";
import { descartarSugerencia } from "./descartar-sugerencia";
import { leerSoporte } from "./leer-soporte";

it("aísla las sugerencias por proyecto y descarta escrituras sobre otra extracción", async () => {
  const proyecto = await crearProyecto();
  const { versionId } = await crearDocumentoConVersion(proyecto.id);
  await db.insert(textosDocumento).values({ versionId, estado: "texto", version: 1, texto: "387 estudiantes", huella: "abc" });
  expect((await leerSoporte(versionId))?.proyectoId).toBe(proyecto.id);
  await guardarSugerencias(versionId, "otra", []);
  expect((await expedienteMga(proyecto.id))[0].sugerencias).toBeNull();
  const sugerencias = [{ clave: "poblacion_objetivo", nombre: "la población objetivo", cantidad: 387, unidad: null, anio: null,
    pagina: 1, orden: 0, fragmento: "387 estudiantes" }];
  await guardarSugerencias(versionId, "abc", sugerencias);
  expect(await descartarSugerencia(versionId, sugerencias, 0)).toBe(true);
  expect(await descartarSugerencia(versionId, sugerencias, 0)).toBe(false);
  expect((await expedienteMga(proyecto.id))[0].sugerencias).toEqual([]);
  expect(await expedienteMga((await crearProyecto()).id)).toEqual([]);
});
