import { eq, sql } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { db } from "@/db";
import { fragmentosDocumento, ideaciones, modelosMga, textosDocumento } from "@/db/schema";
import { crearDocumentoConVersion, crearProyecto, crearUsuario } from "@test/db/fixtures";
import { perfilBase } from "@test/fixtures/perfil-idea";
import { armarModeloMga } from "./armar-modelo-mga";
import { armarModelo } from "../domain/armado";
import { candidatosRespaldo, editarModeloMga, fijarCifra, respaldarCifra } from "./editar-modelo-mga";

const AHORA = new Date("2026-12-18T12:00:00.000Z");

async function preparar(estado: "en_revision" | "listo" = "en_revision") {
  const usuario = await crearUsuario();
  const proyecto = await crearProyecto({ estado });
  let n = 0;
  const modelo = armarModelo({ proyecto: { municipios: ["Pijao"] }, idea: null, formulacion: null, presupuesto: null }, null, AHORA, () => `id-${++n}`);
  await db.insert(modelosMga).values({ proyectoId: proyecto.id, modelo, fuentes: { ideacionId: null, formulacionId: null, presupuestoVersion: null } });
  const fila = async () => (await db.select().from(modelosMga).where(eq(modelosMga.proyectoId, proyecto.id)))[0];
  return { usuario, proyectoId: proyecto.id, sitioId: modelo.sitios[0].id, fila };
}

/** Un documento del expediente con su texto partido en fragmentos, como lo deja la indexación. */
async function documentoConFragmentos(proyectoId: string, nombre: string, fragmentos: { pagina: number; texto: string }[]) {
  const doc = await crearDocumentoConVersion(proyectoId, nombre);
  await db.insert(textosDocumento).values({ versionId: doc.versionId, version: 3, estado: "texto", paginas: fragmentos.length, texto: fragmentos.map((f) => f.texto).join("\n") });
  await db.insert(fragmentosDocumento).values(
    fragmentos.map((f, orden) => ({
      versionId: doc.versionId,
      orden,
      desde: 0,
      pagina: f.pagina,
      texto: f.texto,
      clave: `${orden}`,
      terminos: sql`to_tsvector('simple', ${f.texto})`,
      temas: [],
      largo: 10,
    })),
  );
  return doc;
}

describe("edición del modelo desde el panel contra Postgres", () => {
  it("cambia la estructura con quien lo hizo y sube la versión", async () => {
    const { usuario, proyectoId, fila } = await preparar();
    expect(await editarModeloMga(proyectoId, usuario, () => [{ op: "texto", campo: "problema", texto: "Aulas en mal estado" }])).toBeNull();
    expect(await fila()).toMatchObject({ version: 2, actualizadoPor: usuario, modelo: { identificacion: { problema: { enunciado: "Aulas en mal estado" } } } });

    const fallo = await editarModeloMga(proyectoId, usuario, () => [{ op: "quitar", id: "no-existe" }]);
    expect(fallo).toEqual({ error: expect.stringContaining("no-existe") });
    expect((await fila()).version).toBe(2);
  });

  it("no edita el modelo de un proyecto listo para radicar", async () => {
    const { usuario, proyectoId } = await preparar("listo");
    expect(await editarModeloMga(proyectoId, usuario, () => [{ op: "texto", campo: "problema", texto: "Otro" }])).toEqual({ error: expect.stringContaining("Estructuración") });
  });

  it("busca fragmentos con la cifra y la deja con fuente con un clic", async () => {
    const { usuario, proyectoId, sitioId, fila } = await preparar();
    const otro = await crearProyecto();
    await documentoConFragmentos(proyectoId, "Certificación de matrícula.pdf", [
      { pagina: 1, texto: "Certificación de la Secretaría de Educación." },
      { pagina: 2, texto: "La sede Pijao tiene 387 estudiantes matriculados en 2026 y beneficiarios del programa." },
      { pagina: 3, texto: "Otra sede reporta 1.387 estudiantes." },
    ]);
    await documentoConFragmentos(proyectoId, "Acta.pdf", [{ pagina: 5, texto: "Se reunieron 387 personas." }]);
    await documentoConFragmentos(otro.id, "De otro proyecto.pdf", [{ pagina: 1, texto: "Beneficiarios en Pijao: 387" }]);

    const ruta = { dato: "beneficiarios" as const, id: sitioId };
    expect(await candidatosRespaldo(proyectoId, ruta)).toEqual({ error: "Primero escribe la cifra." });
    expect(await fijarCifra(proyectoId, usuario, ruta, 387)).toBeNull();
    expect((await fila()).modelo.sitios[0].beneficiarios).toMatchObject({ valor: 387, respaldo: { tipo: "confirmado", por: usuario, cita: null }, actualizadoPor: usuario });

    const resultado = await candidatosRespaldo(proyectoId, ruta);
    if ("error" in resultado) throw new Error(resultado.error);
    // La que habla de beneficiarios y del sitio va primero. La de 1.387 y la de otro proyecto no salen.
    expect(resultado.candidatos.map((c) => [c.documento, c.pagina])).toEqual([
      ["Certificación de matrícula.pdf", 2],
      ["Acta.pdf", 5],
    ]);

    const [elegido] = resultado.candidatos;
    expect(await respaldarCifra(proyectoId, usuario, ruta, elegido.versionId, elegido.orden)).toBeNull();
    expect((await fila()).modelo.sitios[0].beneficiarios.respaldo).toEqual({
      tipo: "con_fuente",
      cita: {
        documentoId: expect.any(String),
        versionId: elegido.versionId,
        documento: "Certificación de matrícula.pdf",
        pagina: 2,
        fragmento: "La sede Pijao tiene 387 estudiantes matriculados en 2026 y beneficiarios del programa.",
      },
    });

    // Si la cifra cambia, el mismo fragmento ya no la respalda.
    await fijarCifra(proyectoId, usuario, ruta, 400);
    expect(await respaldarCifra(proyectoId, usuario, ruta, elegido.versionId, elegido.orden)).toEqual({ error: expect.stringContaining("no trae el número 400") });
  });

  it("al armar desde la idea, la población queda con fuente si el documento que nombró Hugo trae la cifra", async () => {
    const usuario = await crearUsuario();
    const proyecto = await crearProyecto({ estado: "expediente" });
    await documentoConFragmentos(proyecto.id, "Certificación de matrícula.pdf", [{ pagina: 3, texto: "La sede tiene 387 estudiantes matriculados." }]);
    const idea = async (fuente: string) =>
      db.insert(ideaciones).values({
        proyectoId: proyecto.id,
        iniciadaPor: usuario,
        estado: "aprobada",
        perfil: { ...perfilBase, poblacion: { descripcion: "Estudiantes", cantidad: 387, fuente } },
      });
    const objetivo = async () => (await db.select().from(modelosMga).where(eq(modelosMga.proyectoId, proyecto.id)))[0].modelo.identificacion.poblacion.objetivo;

    await idea("SIMAT 2026");
    await armarModeloMga(proyecto.id);
    expect((await objetivo()).respaldo).toEqual({ tipo: "sin_respaldo", nota: "SIMAT 2026" });

    await idea("Certificación de matrícula de la Secretaría");
    await armarModeloMga(proyecto.id);
    expect((await objetivo()).respaldo).toMatchObject({ tipo: "con_fuente", cita: { documento: "Certificación de matrícula.pdf", pagina: 3 } });
  });
});
