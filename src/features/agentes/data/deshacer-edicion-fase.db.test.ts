import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { db } from "@/db";
import { evaluaciones, formulaciones, mensajesFase, resultadosRequisito, type CapituloDocumento, type DocumentoTecnico, type EdicionFase, type MensajeFase } from "@/db/schema";
import { asegurarHiloPrincipal } from "@/features/conversaciones/data/asegurar-hilo-principal";
import { crearEvaluacion, crearProyecto, crearRequisitos, crearUsuario } from "@test/db/fixtures";
import { NOTA_EDICION_NO_GUARDADA } from "../edicion";
import { agregarMensajeFase } from "./agregar-mensaje-fase";
import { deshacerEdicionFase } from "./deshacer-edicion-fase";

let reloj = Date.now() - 10 * 60 * 1000;

const capitulo = (texto: string): CapituloDocumento => ({ id: "justificacion", bloques: [{ tipo: "parrafo", texto }], apartados: [] });
const documento = (texto: string): DocumentoTecnico => ({
  nombreCorto: "Sedes",
  duracionMeses: 10,
  capitulos: [capitulo(texto)],
  arbolProblemas: null,
  arbolObjetivos: null,
  vacios: [],
});

async function preparar(fase: "estructuracion" | "formulacion") {
  const usuario = await crearUsuario();
  const proyecto = await crearProyecto({ estado: fase === "formulacion" ? "en_formulacion" : "en_revision" });
  const hilo = await asegurarHiloPrincipal({ proyectoId: proyecto.id, fase, creadoPor: usuario });
  // Un par pregunta y respuesta, para que nadie espere a Hugo.
  const par = async (extra: Partial<MensajeFase>) => {
    const pregunta: MensajeFase = { id: crypto.randomUUID(), hiloId: hilo.id, de: "equipo", texto: "Cámbialo", en: new Date((reloj += 1000)).toISOString(), autor: usuario, respondeA: null };
    await agregarMensajeFase(pregunta);
    const respuesta: MensajeFase = { id: crypto.randomUUID(), hiloId: hilo.id, de: "hugo", texto: "Listo.", en: new Date((reloj += 1000)).toISOString(), autor: null, respondeA: pregunta.id, ...extra };
    return { respuesta, resultado: await agregarMensajeFase(respuesta) };
  };
  return { usuario, proyectoId: proyecto.id, par };
}

describe("cambios de Hugo en su sitio contra Postgres", () => {
  it("guarda el cambio de un capítulo con la respuesta y lo deshace", async () => {
    const { usuario, proyectoId, par } = await preparar("formulacion");
    const [formulacion] = await db.insert(formulaciones).values({ proyectoId, estado: "esperando_revision", documento: documento("Hay 12.000 habitantes.") }).returning();
    const edicion: EdicionFase = {
      tipo: "capitulo",
      formulacionId: formulacion.id,
      capitulo: "justificacion",
      antes: capitulo("Hay 12.000 habitantes."),
      despues: capitulo("Hay 12.480 habitantes."),
      fragmentos: [{ antes: "Hay 12.000 habitantes.", despues: "Hay 12.480 habitantes." }],
    };
    const { respuesta } = await par({ edicion: [edicion] });
    const fila = async () => (await db.select().from(formulaciones).where(eq(formulaciones.id, formulacion.id)))[0];
    const leer = async () => (await fila()).documento!.capitulos[0];
    expect(await leer()).toEqual(edicion.despues);
    // El PDF queda atrasado: no se aprueba hasta que se vuelva a armar.
    expect(await fila()).toMatchObject({ edicionesDocumento: 1, pdfDeEdicion: 0 });

    const deshecho = await deshacerEdicionFase({ proyectoId, mensajeId: respuesta.id, usuarioId: usuario });
    expect(deshecho).toEqual({ resultado: "deshecha", revertidas: [edicion] });
    expect(await leer()).toEqual(edicion.antes);
    expect((await fila()).edicionesDocumento).toBe(2);
    // Dos veces no: ya quedó deshecho.
    expect((await deshacerEdicionFase({ proyectoId, mensajeId: respuesta.id, usuarioId: usuario })).resultado).toBe("no-aplica");
  });

  it("no pisa un capítulo que cambió mientras Hugo contestaba y lo avisa en la respuesta", async () => {
    const { proyectoId, par } = await preparar("formulacion");
    const [formulacion] = await db.insert(formulaciones).values({ proyectoId, estado: "esperando_revision", documento: documento("Otro texto.") }).returning();
    const { respuesta } = await par({
      edicion: [{ tipo: "capitulo", formulacionId: formulacion.id, capitulo: "justificacion", antes: capitulo("Texto viejo."), despues: capitulo("Texto nuevo."), fragmentos: [] }],
    });
    const [guardada] = await db.select().from(formulaciones).where(eq(formulaciones.id, formulacion.id));
    expect(guardada.documento!.capitulos[0]).toEqual(capitulo("Otro texto."));
    const [mensaje] = await db.select().from(mensajesFase).where(eq(mensajesFase.id, respuesta.id));
    expect(mensaje.texto).toContain(NOTA_EDICION_NO_GUARDADA);
    expect(mensaje.datos.edicion).toBeUndefined();
  });

  it("corrige un requisito de la evaluación en revisión y lo deshace solo si nadie lo volvió a cambiar", async () => {
    const { usuario, proyectoId, par } = await preparar("estructuracion");
    const evaluacion = await crearEvaluacion(proyectoId);
    await db.update(evaluaciones).set({ estado: "esperando_revision" }).where(eq(evaluaciones.id, evaluacion.id));
    const codigo = `R-${crypto.randomUUID().slice(0, 6)}`;
    const [requisito] = await crearRequisitos([{ codigo }]);
    const antes = { veredicto: "no_cumple" as const, justificacion: "No está el CDP.", accionRequerida: "Pedir el CDP.", documentosSoporte: [] };
    await db.insert(resultadosRequisito).values({ evaluacionId: evaluacion.id, requisitoId: requisito.id, codigo, nombre: "CDP", obligatorio: true, ...antes });
    const despues = { veredicto: "cumple" as const, justificacion: "El CDP está en la página 3.", accionRequerida: null, documentosSoporte: ["CDP.pdf"] };

    const { respuesta } = await par({ edicion: [{ tipo: "requisito", evaluacionId: evaluacion.id, codigo, nombre: "CDP", antes, despues }] });
    const leer = async () => (await db.select().from(resultadosRequisito).where(eq(resultadosRequisito.evaluacionId, evaluacion.id)))[0];
    expect(await leer()).toMatchObject(despues);

    // El equipo lo cambió por otro lado: deshacer ya no lo pisa.
    await db.update(resultadosRequisito).set({ veredicto: "parcial" }).where(eq(resultadosRequisito.evaluacionId, evaluacion.id));
    expect((await deshacerEdicionFase({ proyectoId, mensajeId: respuesta.id, usuarioId: usuario })).resultado).toBe("reemplazada");
    expect((await leer()).veredicto).toBe("parcial");
  });
});
