import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { db } from "@/db";
import { certificados, documentos, versionesDocumento, type CertificadoRedactado } from "@/db/schema";
import { crearProyecto } from "@test/db/fixtures";
import { guardarCertificado } from "./guardar-certificado";
import { listarCertificados } from "./listar-certificados";
import { marcarCertificadoFallido } from "./marcar-certificado-fallido";
import { obtenerInsumosCertificados } from "./obtener-insumos-certificados";
import { obtenerProyectoCertificados } from "./obtener-proyecto-certificados";
import { prepararCertificados } from "./preparar-certificados";

const contenido = { membrete: "[Membrete]", numerales: [] } as unknown as CertificadoRedactado;

const archivo = (proyectoId: string, nombre: string) => ({ nombre, storagePath: `${proyectoId}/${nombre}`, mimeType: "application/octet-stream", tamanoBytes: 10 });

const redactado = (proyectoId: string, sufijo: string, conAnexo: boolean) => ({
  proyectoId,
  tipo: "afectacion",
  documento: archivo(proyectoId, `cert-${sufijo}.docx`),
  anexo: conAnexo ? archivo(proyectoId, `anexo-${sufijo}.xlsx`) : null,
  contenido,
  pendientes: ["Número del decreto"],
  fuentes: ["Seguimiento_UNGRD_Sedes.xlsx"],
  modelo: "claude",
  tokensEntrada: 100,
  tokensSalida: 50,
});

describe("certificados contra Postgres", () => {
  it("registra el Word y el anexo, y al rehacerlo les agrega una versión nueva", async () => {
    const proyecto = await crearProyecto({ estado: "ideacion" });
    await prepararCertificados({ proyectoId: proyecto.id, tipos: ["afectacion", "unico"], indicaciones: "ID MGA 1897046" });

    const primero = await guardarCertificado(redactado(proyecto.id, "uno", true));
    expect(primero.versiones).toHaveLength(2);

    await prepararCertificados({ proyectoId: proyecto.id, tipos: ["afectacion"], indicaciones: null });
    const segundo = await guardarCertificado(redactado(proyecto.id, "dos", true));

    const lista = await listarCertificados(proyecto.id);
    const afectacion = lista.find((c) => c.tipo === "afectacion")!;
    expect(afectacion).toMatchObject({ estado: "listo", pendientes: ["Número del decreto"], fuentes: ["Seguimiento_UNGRD_Sedes.xlsx"], indicaciones: null });
    expect(afectacion.documento?.nombre).toBe("cert-dos.docx");
    expect(afectacion.anexo?.nombre).toBe("anexo-dos.xlsx");
    expect(lista.find((c) => c.tipo === "unico")).toMatchObject({ estado: "pendiente", indicaciones: "ID MGA 1897046", documento: null });

    const docs = await db.select({ id: documentos.id }).from(documentos).where(eq(documentos.proyectoId, proyecto.id));
    expect(docs).toHaveLength(2);
    const [fila] = await db.select().from(certificados).where(eq(certificados.tipo, "afectacion"));
    const versiones = await db.select().from(versionesDocumento).where(eq(versionesDocumento.documentoId, fila.documentoId!));
    expect(versiones.map((v) => v.numero).sort()).toEqual([1, 2]);
    expect(segundo.versiones).not.toContain(primero.versiones[0]);
  });

  it("si alguien quitó el Word, crea otro, y sin anexo nuevo suelta el anterior", async () => {
    const proyecto = await crearProyecto({ estado: "ideacion" });
    await prepararCertificados({ proyectoId: proyecto.id, tipos: ["afectacion"], indicaciones: null });
    await guardarCertificado(redactado(proyecto.id, "uno", true));
    const [antes] = await listarCertificados(proyecto.id);
    await db.update(documentos).set({ eliminadoEn: new Date() }).where(eq(documentos.id, antes.documento!.id));

    await guardarCertificado(redactado(proyecto.id, "dos", false));

    const [despues] = await listarCertificados(proyecto.id);
    expect(despues.documento?.id).not.toBe(antes.documento!.id);
    expect(despues.anexo).toBeNull();
  });

  it("marca el fallo sin quitar el documento y trae los insumos y la modalidad", async () => {
    const proyecto = await crearProyecto({ estado: "expediente" });
    await prepararCertificados({ proyectoId: proyecto.id, tipos: ["precios"], indicaciones: "usar el simulador" });
    await marcarCertificadoFallido({ proyectoId: proyecto.id, tipo: "precios", error: "Sin red" });

    const [fila] = await listarCertificados(proyecto.id);
    expect(fila).toMatchObject({ estado: "fallido", error: "Sin red" });
    expect(await obtenerInsumosCertificados({ proyectoId: proyecto.id, tipo: "precios" })).toMatchObject({ indicaciones: "usar el simulador", idea: null, presupuesto: null });
    expect(await obtenerProyectoCertificados(proyecto.id)).toEqual({ modalidad: proyecto.modalidad, documentos: 0 });
    expect(await obtenerProyectoCertificados(crypto.randomUUID())).toBeUndefined();
  });
});
