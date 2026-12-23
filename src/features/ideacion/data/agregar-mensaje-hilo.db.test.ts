import { asc, eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { db } from "@/db";
import { hilos, ideaciones, mensajesHilo, type MensajeIdea, type PerfilIdea } from "@/db/schema";
import { crearProyecto, crearUsuario } from "@test/db/fixtures";
import { perfilBase } from "@test/fixtures/perfil-idea";
import { filaAMensaje } from "@/features/ideacion/mensajes-hilo";
import { agregarMensajeHilo } from "./agregar-mensaje-hilo";
import { asegurarHiloPrincipal } from "@/features/conversaciones/data/asegurar-hilo-principal";
import { crearHilo } from "@/features/conversaciones/data/crear-hilo";
import { crearIdeacion } from "./crear-ideacion";
import { obtenerUltimoMensajeHilo } from "./obtener-ultimo-mensaje-hilo";

// Cada mensaje un segundo después del anterior, para que el orden del hilo no dependa del azar.
let reloj = Date.now() - 5 * 60 * 1000;

const mensaje = (de: MensajeIdea["de"], { hace, respondeA }: { hace?: number; respondeA?: string } = {}): MensajeIdea => ({
  id: crypto.randomUUID(),
  de,
  texto: de === "equipo" ? "¿De dónde sale la población?" : "Del DANE.",
  en: new Date(hace === undefined ? (reloj += 1000) : Date.now() - hace).toISOString(),
  autor: null,
  ajuste: null,
  ...(respondeA && { respondeA }),
});

/** Una idea en `estado` con su hilo principal, que ya tiene los mensajes `previos`. */
async function preparar(estado: (typeof ideaciones.$inferSelect)["estado"], previos: MensajeIdea[] = [], perfil: PerfilIdea | null = null) {
  const usuario = await crearUsuario();
  const proyecto = await crearProyecto({ estado: "ideacion" });
  const hilo = await asegurarHiloPrincipal({ proyectoId: proyecto.id, fase: "ideacion", creadoPor: usuario });
  const ideacion = await crearIdeacion({ proyectoId: proyecto.id, iniciadaPor: usuario, indicaciones: null, basadaEn: null, respuestas: [], hiloId: hilo.id });
  await db.update(ideaciones).set({ estado, perfil }).where(eq(ideaciones.id, ideacion.id));
  for (const m of previos) {
    await db.insert(mensajesHilo).values({
      id: m.id,
      hiloId: hilo.id,
      ideacionId: ideacion.id,
      de: m.de,
      respondeA: m.respondeA ?? null,
      texto: m.texto,
      autor: null,
      createdAt: new Date(m.en),
    });
  }
  return { id: ideacion.id, hiloId: hilo.id, proyectoId: proyecto.id, usuario };
}

const delHilo = async (hiloId: string) =>
  (await db.select().from(mensajesHilo).where(eq(mensajesHilo.hiloId, hiloId)).orderBy(asc(mensajesHilo.createdAt))).map((f) => f.id);
const idea = async (id: string) => (await db.select().from(ideaciones).where(eq(ideaciones.id, id)))[0];

describe("agregarMensajeHilo contra Postgres", () => {
  it("antes de idear, acepta preguntas sin idea y su respuesta", async () => {
    const usuario = await crearUsuario();
    const proyecto = await crearProyecto({ estado: "ideacion" });
    const { id: hiloId } = await asegurarHiloPrincipal({ proyectoId: proyecto.id, fase: "ideacion", creadoPor: usuario });
    const pregunta = mensaje("equipo");

    expect(await agregarMensajeHilo({ hiloId, ideacionId: null, mensaje: pregunta })).toBe("agregado");
    expect(await agregarMensajeHilo({ hiloId, ideacionId: null, mensaje: mensaje("hugo", { respondeA: pregunta.id }) })).toBe("agregado");
    const [leido] = await db.select().from(mensajesHilo).where(eq(mensajesHilo.id, pregunta.id));
    expect(leido.ideacionId).toBeNull();
  });

  it("no acepta una pregunta sin idea si ya hay una idea en curso o propuesta", async () => {
    for (const estado of ["ideando", "esperando_revision"] as const) {
      const { hiloId } = await preparar(estado);
      expect(await agregarMensajeHilo({ hiloId, ideacionId: null, mensaje: mensaje("equipo") })).toBe("descartado");
    }
    const fallida = await preparar("fallida");
    expect(await agregarMensajeHilo({ hiloId: fallida.hiloId, ideacionId: null, mensaje: mensaje("equipo") })).toBe("agregado");
  });

  it("agrega el mensaje del equipo y la respuesta de Hugo en orden, con todo lo que traen", async () => {
    const { id, hiloId } = await preparar("esperando_revision");
    const pregunta = mensaje("equipo");
    const respuesta: MensajeIdea = { ...mensaje("hugo", { respondeA: pregunta.id }), opciones: [{ etiqueta: "Sí", mensaje: "Sí, cámbialo" }] };

    expect(await agregarMensajeHilo({ hiloId, ideacionId: id, mensaje: pregunta })).toBe("agregado");
    expect(await agregarMensajeHilo({ hiloId, ideacionId: id, mensaje: respuesta })).toBe("agregado");

    const filas = await db.select().from(mensajesHilo).where(eq(mensajesHilo.hiloId, hiloId)).orderBy(asc(mensajesHilo.createdAt));
    expect(filas.map(filaAMensaje)).toEqual([
      { ...pregunta, respondeA: null, hiloId, ideacionId: id },
      { ...respuesta, hiloId, ideacionId: id },
    ]);
    // El hilo sube en la lista al moverse.
    const [hilo] = await db.select().from(hilos).where(eq(hilos.id, hiloId));
    expect(hilo.updatedAt).toEqual(new Date(respuesta.en));
  });

  it("no deja escribir en un hilo mientras Hugo contesta el mensaje anterior", async () => {
    const previo = mensaje("equipo");
    const { id, hiloId } = await preparar("aprobada", [previo]);
    expect(await agregarMensajeHilo({ hiloId, ideacionId: id, mensaje: mensaje("equipo") })).toBe("descartado");
    expect(await delHilo(hiloId)).toEqual([previo.id]);
  });

  it("deja escribir en otro hilo mientras Hugo contesta en el primero", async () => {
    const { id, hiloId, proyectoId, usuario } = await preparar("aprobada", [mensaje("equipo")]);
    const otro = crypto.randomUUID();
    await crearHilo({ id: otro, proyectoId, fase: "ideacion", titulo: "Costos", creadoPor: usuario });
    expect(await agregarMensajeHilo({ hiloId: otro, ideacionId: id, mensaje: mensaje("equipo") })).toBe("agregado");
    expect(await delHilo(hiloId)).toHaveLength(1);
  });

  it("deja escribir de nuevo si la respuesta de Hugo se perdió", async () => {
    const { id, hiloId } = await preparar("esperando_revision", [mensaje("equipo", { hace: 20 * 60 * 1000 })]);
    expect(await agregarMensajeHilo({ hiloId, ideacionId: id, mensaje: mensaje("equipo") })).toBe("agregado");
  });

  it("descarta la respuesta de Hugo si el equipo escribió otro mensaje mientras contestaba", async () => {
    const viejo = mensaje("equipo", { hace: 20 * 60 * 1000 });
    const nuevo = mensaje("equipo");
    const { id, hiloId } = await preparar("aprobada", [viejo, nuevo]);

    expect(await agregarMensajeHilo({ hiloId, ideacionId: id, mensaje: mensaje("hugo", { respondeA: viejo.id }) })).toBe("descartado");
    const respuesta = mensaje("hugo", { respondeA: nuevo.id });
    expect(await agregarMensajeHilo({ hiloId, ideacionId: id, mensaje: respuesta })).toBe("agregado");
    expect(await delHilo(hiloId)).toEqual([viejo.id, nuevo.id, respuesta.id]);
  });

  it("no agrega una segunda respuesta de Hugo al mismo mensaje", async () => {
    const pregunta = mensaje("equipo");
    const respuesta = mensaje("hugo", { respondeA: pregunta.id });
    const { id, hiloId } = await preparar("esperando_revision", [pregunta, respuesta]);

    expect(await agregarMensajeHilo({ hiloId, ideacionId: id, mensaje: mensaje("hugo", { respondeA: pregunta.id }) })).toBe("descartado");
    expect(await delHilo(hiloId)).toEqual([pregunta.id, respuesta.id]);
  });

  it("no admite mensajes del equipo en una idea que no está propuesta", async () => {
    const { id, hiloId } = await preparar("ideando");
    expect(await agregarMensajeHilo({ hiloId, ideacionId: id, mensaje: mensaje("equipo") })).toBe("descartado");
  });

  const editado = { ...perfilBase, problema: "Sedes con daño estructural que las deja inservibles" };
  const conEdicion = (respondeA: string): MensajeIdea => ({
    ...mensaje("hugo", { respondeA }),
    edicion: [{ campo: "problema", indice: null, antes: perfilBase.problema, despues: editado.problema }],
  });

  it("guarda la ficha editada junto con la respuesta de Hugo si la idea sigue en revisión", async () => {
    const pregunta = mensaje("equipo");
    const { id, hiloId } = await preparar("esperando_revision", [pregunta], perfilBase);
    const respuesta = conEdicion(pregunta.id);

    expect(await agregarMensajeHilo({ hiloId, ideacionId: id, mensaje: respuesta, perfil: { base: perfilBase, nuevo: editado } })).toBe("agregado");
    expect((await idea(id)).perfil).toEqual(editado);
    expect(await delHilo(hiloId)).toEqual([pregunta.id, respuesta.id]);
  });

  it("no guarda nada si la idea ya se aprobó o si su ficha cambió mientras Hugo contestaba", async () => {
    const pregunta = mensaje("equipo");
    const aprobada = await preparar("aprobada", [pregunta], perfilBase);
    expect(
      await agregarMensajeHilo({ hiloId: aprobada.hiloId, ideacionId: aprobada.id, mensaje: conEdicion(pregunta.id), perfil: { base: perfilBase, nuevo: editado } }),
    ).toBe("ficha-cambio");
    expect((await idea(aprobada.id)).perfil).toEqual(perfilBase);
    expect(await delHilo(aprobada.hiloId)).toEqual([pregunta.id]);

    // Otro hilo cambió el nombre: la ficha ya no es la que Hugo leyó.
    const otra = mensaje("equipo");
    const cambiada = await preparar("esperando_revision", [otra], { ...perfilBase, nombre: "Otro nombre" });
    expect(
      await agregarMensajeHilo({ hiloId: cambiada.hiloId, ideacionId: cambiada.id, mensaje: conEdicion(otra.id), perfil: { base: perfilBase, nuevo: editado } }),
    ).toBe("ficha-cambio");
    expect((await idea(cambiada.id)).perfil?.nombre).toBe("Otro nombre");
  });

  it("una respuesta detenida libera el hilo y descarta lo que Hugo alcanzó a hacer", async () => {
    const pregunta = mensaje("equipo");
    const { id, hiloId } = await preparar("esperando_revision", [pregunta], perfilBase);
    expect(await obtenerUltimoMensajeHilo(hiloId)).toMatchObject({ id: pregunta.id, de: "equipo", ideacionId: id });

    // Lo que deja detenerRespuestaHugo.
    const detenida: MensajeIdea = { ...mensaje("hugo", { respondeA: pregunta.id }), error: true };
    expect(await agregarMensajeHilo({ hiloId, ideacionId: id, mensaje: detenida })).toBe("agregado");
    // El turno en curso ve que su mensaje ya no es el último y corta.
    expect((await obtenerUltimoMensajeHilo(hiloId))?.id).toBe(detenida.id);

    // Si Hugo alcanza a guardar antes de cortar, no entra ni cambia la ficha.
    expect(
      await agregarMensajeHilo({ hiloId, ideacionId: id, mensaje: conEdicion(pregunta.id), perfil: { base: perfilBase, nuevo: editado } }),
    ).toBe("descartado");
    expect((await idea(id)).perfil).toEqual(perfilBase);
    // El hilo queda libre para escribir otra vez.
    expect(await agregarMensajeHilo({ hiloId, ideacionId: id, mensaje: mensaje("equipo") })).toBe("agregado");
  });

  it("guarda el dictamen del validador solo con la ficha", async () => {
    const dictamen = { resumen: "La idea está lista.", observaciones: [], pasa: true };
    const pregunta = mensaje("equipo");
    const { id, hiloId } = await preparar("esperando_revision", [pregunta], perfilBase);
    const respuesta: MensajeIdea = { ...conEdicion(pregunta.id), validacion: { dictamen, cambiosRevisados: 1 } };

    expect(
      await agregarMensajeHilo({ hiloId, ideacionId: id, mensaje: respuesta, perfil: { base: perfilBase, nuevo: editado }, validacion: { dictamen, perfil: editado } }),
    ).toBe("agregado");
    expect(await idea(id)).toMatchObject({ validacion: dictamen, perfilValidado: editado });
  });

  it("guarda las cuentas del turno aunque no cambie la ficha, y no si la respuesta se descarta", async () => {
    const calculos = [{ herramienta: "calcularTablasExpediente", operacion: "{}", documentos: ["Matriz.xlsx"], versiones: ["v1"], cifras: ["14995"] }];
    const pregunta = mensaje("equipo");
    const { id, hiloId } = await preparar("esperando_revision", [pregunta], perfilBase);
    expect((await idea(id)).calculos).toEqual([]);
    expect(await agregarMensajeHilo({ hiloId, ideacionId: id, mensaje: mensaje("hugo", { respondeA: pregunta.id }), calculos })).toBe("agregado");
    expect((await idea(id)).calculos).toEqual(calculos);
    expect(await agregarMensajeHilo({ hiloId, ideacionId: id, mensaje: mensaje("hugo", { respondeA: pregunta.id }), calculos: [] })).toBe("descartado");
    expect((await idea(id)).calculos).toEqual(calculos);
  });

  it("guarda el informe con lo que Hugo encontró, también en una idea aprobada, y no si la respuesta se descarta", async () => {
    const informe = "## Encontrado al conversar con el equipo\n- Mocoa tiene 45.000 habitantes. Fuente: https://dane.gov.co/mocoa";
    const pregunta = mensaje("equipo");
    const aprobada = await preparar("aprobada", [pregunta]);
    const respuesta: MensajeIdea = {
      ...mensaje("hugo", { respondeA: pregunta.id }),
      trabajo: { pasos: [{ tipo: "web", consulta: "población Mocoa" }], paginas: [{ url: "https://dane.gov.co/mocoa", titulo: null }] },
      hallazgos: [{ dato: "Mocoa tiene 45.000 habitantes.", url: "https://dane.gov.co/mocoa" }],
    };
    expect(await agregarMensajeHilo({ hiloId: aprobada.hiloId, ideacionId: aprobada.id, mensaje: respuesta, investigacion: informe })).toBe("agregado");
    expect((await idea(aprobada.id)).investigacion).toBe(informe);

    const viejo = mensaje("equipo", { hace: 20 * 60 * 1000 });
    const descartada = await preparar("aprobada", [viejo, mensaje("equipo")]);
    expect(
      await agregarMensajeHilo({ hiloId: descartada.hiloId, ideacionId: descartada.id, mensaje: mensaje("hugo", { respondeA: viejo.id }), investigacion: "## X" }),
    ).toBe("descartado");
    expect((await idea(descartada.id)).investigacion).toBeNull();
  });
});

describe("asegurarHiloPrincipal contra Postgres", () => {
  it("crea el principal una sola vez aunque lo pidan dos a la vez", async () => {
    const proyecto = await crearProyecto({ estado: "ideacion" });
    const [a, b] = await Promise.all([
      asegurarHiloPrincipal({ proyectoId: proyecto.id, fase: "ideacion", creadoPor: null }),
      asegurarHiloPrincipal({ proyectoId: proyecto.id, fase: "ideacion", creadoPor: null }),
    ]);
    expect(a.id).toBe(b.id);
    expect(await db.select().from(hilos).where(eq(hilos.proyectoId, proyecto.id))).toHaveLength(1);
  });
});
