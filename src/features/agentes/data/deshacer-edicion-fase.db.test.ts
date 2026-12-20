import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { db } from "@/db";
import {
  evaluaciones,
  formulaciones,
  mensajesFase,
  modelosMga,
  presupuestos,
  resultadosRequisito,
  type CapituloDocumento,
  type DocumentoTecnico,
  type EdicionFase,
  type FuenteCifra,
  type MensajeFase,
  type Presupuesto,
} from "@/db/schema";
import { asegurarHiloPrincipal } from "@/features/conversaciones/data/asegurar-hilo-principal";
import { crearEvaluacion, crearProyecto, crearRequisitos, crearUsuario } from "@test/db/fixtures";
import type { ModeloMga } from "@/db/schema/modelos-mga";
import { NOTA_EDICION_NO_GUARDADA } from "../domain/edicion";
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

  it("llena con estimados solo los vacíos del presupuesto y los deshace sin tocar lo que cambió después", async () => {
    const { usuario, proyectoId, par } = await preparar("estructuracion");
    const partida = (id: string, valorUnitario: number | null) => ({
      id, concepto: `Ítem ${id}`, unidad: "Global", valorUnitario, aplicaIva: true, flete: 0, cantidad: 1, cantidadEstimada: false, fuentePrecio: null, fuenteCantidad: null,
    });
    const presupuesto: Presupuesto = {
      componentes: [{ id: "c1", nombre: "Estudios", partidas: [partida("p1", null), partida("p2", null), partida("p3", null)] }],
      gerencia: null, interventoria: null, polizas: null, encargoFiduciario: null, porcentajeContingente: 0.05, fuenteContingente: null,
    };
    // El equipo llenó p2 mientras Hugo contestaba.
    presupuesto.componentes[0].partidas[1] = { ...partida("p2", 900), fuentePrecio: { origen: "equipo", referencia: "Paula", fecha: "2026-12-14" } };
    await db.insert(presupuestos).values({ proyectoId, estado: "listo", presupuesto, cronograma: { actividades: [] }, version: 3 });

    const estimado = (referencia: string) => ({ origen: "estimado" as const, referencia, fecha: "2026-12-14" });
    const cifra = (partidaId: string, valor: number) => ({ donde: { campo: "partida_precio", partidaId, valor }, etiqueta: `precio de Ítem ${partidaId}`, antes: null, fuente: estimado(`Base de ${partidaId}`) });
    const edicion: EdicionFase = { tipo: "presupuesto", proyectoId, cifras: [cifra("p1", 100), cifra("p2", 200), cifra("p3", 300)] };
    const { respuesta } = await par({ edicion: [edicion] });

    const fila = async () => (await db.select().from(presupuestos).where(eq(presupuestos.proyectoId, proyectoId)))[0];
    const precios = async () => (await fila()).presupuesto!.componentes[0].partidas.map((p) => [p.valorUnitario, p.fuentePrecio?.origen ?? null]);
    expect(await precios()).toEqual([[100, "estimado"], [900, "equipo"], [300, "estimado"]]);
    expect((await fila()).version).toBe(4);
    // Lo que no se pudo poner se avisa y no queda en el mensaje.
    const [mensaje] = await db.select().from(mensajesFase).where(eq(mensajesFase.id, respuesta.id));
    expect(mensaje.texto).toContain(NOTA_EDICION_NO_GUARDADA);
    expect(mensaje.datos.edicion?.[0]).toMatchObject({ tipo: "presupuesto", cifras: [{ etiqueta: "precio de Ítem p1" }, { etiqueta: "precio de Ítem p3" }] });

    // El equipo confirma p3 con otra cifra: al deshacer, solo p1 vuelve al vacío.
    const actual = (await fila()).presupuesto!;
    actual.componentes[0].partidas[2] = { ...actual.componentes[0].partidas[2], valorUnitario: 350, fuentePrecio: { origen: "equipo", referencia: "Paula", fecha: "2026-12-15" } };
    await db.update(presupuestos).set({ presupuesto: actual }).where(eq(presupuestos.proyectoId, proyectoId));

    const deshecho = await deshacerEdicionFase({ proyectoId, mensajeId: respuesta.id, usuarioId: usuario });
    expect(deshecho.resultado).toBe("deshecha");
    expect(await precios()).toEqual([[null, null], [900, "equipo"], [350, "equipo"]]);
  });

  it("corrige cifras con valor solo si siguen como Hugo las leyó y al deshacer les devuelve su valor y su fuente", async () => {
    const { usuario, proyectoId, par } = await preparar("formulacion");
    const delEquipo = { origen: "equipo" as const, referencia: "Paula", fecha: "2026-12-14" };
    const calculada = { origen: "calculado" as const, referencia: "SECOP", fecha: "2026-12-10" };
    const partida = (id: string, valorUnitario: number, fuentePrecio: FuenteCifra = calculada) => ({
      id, concepto: `Ítem ${id}`, unidad: "Global", valorUnitario, aplicaIva: true, flete: 0, cantidad: 1, cantidadEstimada: false, fuentePrecio, fuenteCantidad: null,
    });
    const presupuesto: Presupuesto = {
      componentes: [{ id: "c1", nombre: "Estudios", partidas: [partida("p1", 100), partida("p2", 200)] }],
      gerencia: null, interventoria: null, polizas: null, encargoFiduciario: null, porcentajeContingente: 0.05, fuenteContingente: null,
    };
    // El equipo cambió p2 mientras Hugo contestaba: Hugo la leyó en 200.
    presupuesto.componentes[0].partidas[1] = partida("p2", 250, delEquipo);
    await db.insert(presupuestos).values({ proyectoId, estado: "listo", presupuesto, cronograma: { actividades: [] }, version: 1 });

    const delExpediente = (partidaId: string) => ({ origen: "expediente" as const, referencia: `Cotización ${partidaId}`, fecha: "2026-12-18" });
    const cifra = (partidaId: string, valorAntes: number, valor: number) => ({
      donde: { campo: "partida_precio", partidaId, valor },
      etiqueta: `precio de Ítem ${partidaId}`,
      antes: calculada,
      valorAntes,
      fuente: delExpediente(partidaId),
    });
    const { respuesta } = await par({ edicion: [{ tipo: "presupuesto", proyectoId, cifras: [cifra("p1", 100, 120), cifra("p2", 200, 210)] }] });

    const precios = async () =>
      (await db.select().from(presupuestos).where(eq(presupuestos.proyectoId, proyectoId)))[0].presupuesto!.componentes[0].partidas.map((p) => [p.valorUnitario, p.fuentePrecio?.origen ?? null]);
    expect(await precios()).toEqual([[120, "expediente"], [250, "equipo"]]);
    const [mensaje] = await db.select().from(mensajesFase).where(eq(mensajesFase.id, respuesta.id));
    expect(mensaje.datos.edicion?.[0]).toMatchObject({ tipo: "presupuesto", cifras: [{ etiqueta: "precio de Ítem p1", valorAntes: 100 }] });

    expect((await deshacerEdicionFase({ proyectoId, mensajeId: respuesta.id, usuarioId: usuario })).resultado).toBe("deshecha");
    expect(await precios()).toEqual([[100, "calculado"], [250, "equipo"]]);
  });

  it("guarda el cambio del modelo MGA con la respuesta, no pisa un guardado del panel y lo deshace", async () => {
    const { usuario, proyectoId, par } = await preparar("estructuracion");
    const modelo = (problema: string): ModeloMga => ({
      identificacion: {
        alineacion: [],
        problema: { enunciado: problema, magnitud: { valor: null, respaldo: { tipo: "sin_respaldo", nota: null }, actualizadoPor: null, actualizadoEn: "" } },
        causas: [],
        efectos: [],
        participantes: [],
        poblacion: {
          descripcion: "",
          afectada: { valor: null, respaldo: { tipo: "sin_respaldo", nota: null }, actualizadoPor: null, actualizadoEn: "" },
          objetivo: { valor: null, respaldo: { tipo: "sin_respaldo", nota: null }, actualizadoPor: null, actualizadoEn: "" },
          caracteristicas: [],
        },
        objetivoGeneral: "",
        objetivosEspecificos: [],
      },
      sitios: [],
      preparacion: { productos: [], necesidades: [], alternativas: [], riesgos: [], operacion: null, beneficios: [] },
      evaluacion: { metodo: null, anioInicio: null, horizonteAnios: null, parametros: null },
      programacion: { metasPorVigencia: [], fuentes: [], focalizacion: [] },
    });
    const fuentes = { ideacionId: null, formulacionId: null, presupuestoVersion: null };
    await db.insert(modelosMga).values({ proyectoId, modelo: modelo("Viejo"), fuentes, version: 2 });
    const fila = async () => (await db.select().from(modelosMga).where(eq(modelosMga.proyectoId, proyectoId)))[0];

    const edicion: EdicionFase = { tipo: "modelo", proyectoId, antes: modelo("Viejo"), despues: modelo("Nuevo"), cambios: ["cambió el problema central a «Nuevo»"] };
    const { respuesta } = await par({ edicion: [edicion] });
    expect(await fila()).toMatchObject({ version: 3, modelo: { identificacion: { problema: { enunciado: "Nuevo" } } } });

    const deshecho = await deshacerEdicionFase({ proyectoId, mensajeId: respuesta.id, usuarioId: usuario });
    expect(deshecho).toEqual({ resultado: "deshecha", revertidas: [edicion] });
    expect(await fila()).toMatchObject({ version: 4, modelo: { identificacion: { problema: { enunciado: "Viejo" } } } });

    // Alguien lo cambió en el panel mientras Hugo contestaba: el cambio de Hugo no entra.
    await db.update(modelosMga).set({ modelo: modelo("Del panel") }).where(eq(modelosMga.proyectoId, proyectoId));
    const { respuesta: otra } = await par({ edicion: [edicion] });
    expect((await fila()).modelo.identificacion.problema.enunciado).toBe("Del panel");
    const [mensaje] = await db.select().from(mensajesFase).where(eq(mensajesFase.id, otra.id));
    expect(mensaje.texto).toContain(NOTA_EDICION_NO_GUARDADA);
    expect(mensaje.datos.edicion).toBeUndefined();
  });
});
