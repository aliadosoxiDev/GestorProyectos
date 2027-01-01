import { describe, expect, it } from "vitest";
import { db } from "@/db";
import {
  certificados, conversaciones, documentos, evaluaciones, evaluacionVersiones, formulaciones, hilos, ideaciones, memoriaProyecto, mensajesChat, mensajesFase, observacionesRadicacion,
  resultadosRequisito, textosDocumento, versionesDocumento,
} from "@/db/schema";
import { crearDocumentoConVersion, crearProyecto, crearRequisitos, crearUsuario } from "@test/db/fixtures";
import { perfilBase } from "@test/fixtures/perfil-idea";
import { herramientasMcp } from "./herramientas";
import { comoTexto } from "./servidor";

const leer = async (nombre: string, entrada: Record<string, unknown>, usuarioId = crypto.randomUUID()) =>
  comoTexto(await herramientasMcp().find((h) => h.nombre === nombre)!.ejecutar(entrada, usuarioId));

const LECTURAS_DE_PROYECTO = [
  "leerIdea", "leerEvaluacion", "leerDocumentoTecnico", "leerCertificados", "leerFormatos", "leerRadicacion", "leerChats", "leerMemoria", "revisarDrive",
  "verHistorial", "leerPresupuesto", "leerModeloMga", "verExpediente", "queFalta",
];

describe("lecturas del conector contra Postgres", () => {
  it("ninguna falla en un proyecto recién creado", async () => {
    const { nombre: proyecto } = await crearProyecto({ nombre: "Proyecto nuevo", estado: "ideacion" });
    for (const nombre of LECTURAS_DE_PROYECTO) expect(await leer(nombre, { proyecto }), nombre).not.toBe("");
  });

  it("lee lo que hay en cada carpeta", async () => {
    const { id: proyectoId, nombre: proyecto } = await crearProyecto({ nombre: "Proyecto lleno", estado: "en_formulacion" });
    const [requisito] = await crearRequisitos([{ codigo: "R-01" }]);
    const [evaluacion] = await db.insert(evaluaciones).values({ proyectoId, estado: "esperando_revision", cartaSolicitud: "Señores alcaldía" }).returning();
    await db.insert(resultadosRequisito).values({ evaluacionId: evaluacion.id, requisitoId: requisito.id, codigo: "R-01", nombre: "Predio", obligatorio: true, veredicto: "no_cumple", justificacion: "Falta la matrícula" });
    await db.insert(formulaciones).values({
      proyectoId,
      estado: "esperando_revision",
      documento: { nombreCorto: "Sedes", duracionMeses: 8, capitulos: [{ id: "problema", bloques: [{ tipo: "parrafo", texto: "Sedes averiadas" }], apartados: [] }], arbolProblemas: null, arbolObjetivos: null, vacios: [] },
    });
    await db.insert(certificados).values({ proyectoId, tipo: "alcalde", ambito: "Pereira", estado: "listo", contenido: { cierre: ["Se firma en Pereira"] } as never });
    await db.insert(observacionesRadicacion).values({ proyectoId, emisor: "art", texto: "Aclarar el plazo", recibidaEl: "2026-12-01" });
    await db.insert(memoriaProyecto).values({ proyectoId, instrucciones: "Escribir sedes, no colegios", resumen: "" });

    expect(await leer("leerEvaluacion", { proyecto })).toMatch(/Falta la matrícula[\s\S]*Señores alcaldía/);
    expect(await leer("leerDocumentoTecnico", { proyecto })).toContain("Sedes averiadas");
    expect(await leer("leerCertificados", { proyecto })).toContain("Pereira");
    expect(await leer("leerCertificados", { proyecto, certificado: "pereira" })).toContain("Se firma en Pereira");
    expect(await leer("leerCertificados", { proyecto, certificado: "Dosquebradas" })).toContain("Ningún certificado");
    expect(await leer("leerRadicacion", { proyecto })).toContain("Aclarar el plazo");
    expect(await leer("leerMemoria", { proyecto })).toContain("no colegios");
    expect(await leer("leerVersion", { proyecto, tipo: "evaluacion", id: evaluacion.id })).toContain("Falta la matrícula");
  });

  it("lee los chats del equipo, y los personales solo se los muestra a su dueño", async () => {
    const [duena, otra] = [await crearUsuario(), await crearUsuario()];
    const { id: proyectoId, nombre: proyecto } = await crearProyecto({ nombre: "Proyecto con chats" });
    const [hilo] = await db.insert(hilos).values({ proyectoId, fase: "estructuracion", titulo: "Predios" }).returning();
    await db.insert(mensajesFase).values({ id: crypto.randomUUID(), hiloId: hilo.id, de: "equipo", texto: "Acordamos usar 306 sedes" });
    const [deProyecto, deInicio] = [crypto.randomUUID(), crypto.randomUUID()];
    await db.insert(conversaciones).values([
      { id: deProyecto, proyectoId, usuarioId: duena, titulo: "Mi consulta privada" },
      { id: deInicio, proyectoId: null, usuarioId: duena, titulo: "Mi chat de inicio" },
    ]);
    await db.insert(mensajesChat).values([deProyecto, deInicio].map((conversacionId) => ({ id: crypto.randomUUID(), conversacionId, rol: "user" as const, partes: [{ type: "text" as const, text: "Texto privado" }] })));

    expect(await leer("leerChats", { proyecto, chat: hilo.id }, otra)).toContain("306 sedes");
    expect(await leer("buscarEnChats", { proyecto, consulta: "306 sedes" }, otra)).toContain(hilo.id);

    expect(await leer("leerChats", { proyecto }, duena)).toContain("Mi consulta privada");
    expect(await leer("leerChats", { proyecto, chat: deProyecto }, duena)).toContain("Texto privado");
    expect(await leer("leerMisChatsDeInicio", { chat: deInicio }, duena)).toContain("Texto privado");

    expect(await leer("leerChats", { proyecto }, otra)).not.toContain("Mi consulta privada");
    expect(await leer("leerChats", { proyecto, chat: deProyecto }, otra)).toContain("error");
    expect(await leer("leerMisChatsDeInicio", {}, otra)).toBe("[]");
    expect(await leer("leerMisChatsDeInicio", { chat: deInicio }, otra)).toContain("error");
  });

  it("lee versiones anteriores y archivos quitados, solo de ese proyecto", async () => {
    const { id: proyectoId, nombre: proyecto } = await crearProyecto({ nombre: "Proyecto con historia" });
    const { nombre: ajeno } = await crearProyecto({ nombre: "Otro distinto" });
    const [idea] = await db.insert(ideaciones).values({ proyectoId, estado: "rechazada", perfil: { ...perfilBase, problema: "Problema de antes" } }).returning();
    const [doc] = await db.insert(documentos).values({ proyectoId, nombre: "Viejo.pdf", eliminadoEn: new Date() }).returning();
    const [version] = await db.insert(versionesDocumento).values({ documentoId: doc.id, numero: 1, storagePath: "x/viejo.pdf", mimeType: "application/pdf", tamanoBytes: 1 }).returning();
    await db.insert(textosDocumento).values({ versionId: version.id, version: 1, estado: "texto", texto: "Lo que decía el viejo" });

    const historial = await leer("verHistorial", { proyecto });
    expect(historial).toContain(idea.id);
    expect(historial).toContain("Viejo.pdf");
    expect(await leer("leerVersion", { proyecto, tipo: "idea", id: idea.id })).toContain("Problema de antes");
    expect(await leer("leerVersion", { proyecto, tipo: "archivo", id: version.id })).toContain("Lo que decía el viejo");
    expect(await leer("leerVersion", { proyecto: ajeno, tipo: "idea", id: idea.id })).toContain("error");
    expect(await leer("leerVersion", { proyecto: ajeno, tipo: "archivo", id: version.id })).toContain("error");
  });

  it("lee la lista de requisitos y los criterios sin un proyecto", async () => {
    await crearRequisitos([{ codigo: "R-77" }]);
    expect(await leer("verRequisitos", { modalidad: "oxi_reconstruccion", opcion: "fiducia", fase: "factibilidad" })).toContain("R-77");
    expect(await leer("leerCriterios", { linea: "educacion" })).toContain("todavía no tiene criterios");
  });

  it("leerEvaluacion avisa si el expediente cambió después de la evaluación y qué cambió", async () => {
    const { id: proyectoId, nombre: proyecto } = await crearProyecto({ nombre: "Proyecto con cambios", estado: "expediente" });
    const [requisito] = await crearRequisitos([{ codigo: "R-01" }]);
    const { versionId } = await crearDocumentoConVersion(proyectoId, "Original.pdf");
    const [evaluacion] = await db.insert(evaluaciones).values({ proyectoId, estado: "esperando_revision" }).returning();
    await db.insert(evaluacionVersiones).values({ evaluacionId: evaluacion.id, versionId, nombre: "Original.pdf", cobertura: "texto", leida: true });
    await db.insert(resultadosRequisito).values({
      evaluacionId: evaluacion.id, requisitoId: requisito.id, codigo: "R-01", nombre: "Predio", obligatorio: true,
      veredicto: "cumple", justificacion: "Listo", documentosSoporte: ["Original.pdf"],
    });

    expect(await leer("leerEvaluacion", { proyecto })).toContain('"desactualizada": false');

    await crearDocumentoConVersion(proyectoId, "Nuevo soporte.pdf");
    const texto = await leer("leerEvaluacion", { proyecto });
    expect(texto).toContain('"desactualizada": true');
    expect(texto).toContain("Nuevo soporte.pdf");
  });
});
