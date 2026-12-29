import { eq } from "drizzle-orm";
import { beforeEach, expect, it, vi } from "vitest";
import * as XLSX from "xlsx";
import { db } from "@/db";
import { certificados, planesCertificados, proyectos, versionesDocumento } from "@/db/schema";
import { aprobarPlan } from "@/features/certificados/data/aprobar-plan";
import { guardarPlanCertificados } from "@/features/certificados/data/guardar-plan-certificados";
import { listarCertificados } from "@/features/certificados/data/listar-certificados";
import { listarPorRedactar } from "@/features/certificados/data/listar-por-redactar";
import { obtenerInsumosCertificados } from "@/features/certificados/data/obtener-insumos-certificados";
import { prepararCertificados } from "@/features/certificados/data/preparar-certificados";
import { crearDocumentoConVersion, crearProyecto, crearUsuario } from "@test/db/fixtures";

const quien = vi.hoisted(() => ({ usuarioId: "" }));
vi.mock("./autenticar", () => ({ autenticar: async () => ({ token: "t", clientId: "c", scopes: [], extra: quien }) }));
const enviar = vi.hoisted(() => vi.fn());
vi.mock("@/inngest/client", () => ({ inngest: { send: enviar } }));
const archivos = vi.hoisted(() => ({ libro: new Uint8Array(), subir: vi.fn() }));
vi.mock("@/lib/storage", async (original) => ({ ...(await original<object>()), subirArchivo: archivos.subir, descargarDocumento: async () => archivos.libro }));

import { atenderMcp } from "./servidor";

async function usar(name: string, args: object) {
  const r = await atenderMcp(
    new Request("http://localhost/api/mcp", {
      method: "POST",
      headers: { "content-type": "application/json", accept: "application/json, text/event-stream", "mcp-protocol-version": "2025-06-18" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }),
    }),
  );
  const cuerpo = await r.text();
  const { result, error } = JSON.parse(/^data: (\{.*)$/m.exec(cuerpo)?.[1] ?? cuerpo);
  if (error || result.isError) throw new Error(JSON.stringify(error ?? result));
  const texto = result.content[0].text as string;
  return texto.startsWith("{") ? JSON.parse(texto) : texto;
}

const proyecto = "Dotación de sedes de prueba";
const nombreMga = "Dotación oficial de sedes";

const definicion = {
  origen: null,
  filtro: [],
  agruparPor: ["Municipio"],
  ordenarPor: ["Municipio"],
  columnas: [
    { titulo: "Municipio", tipo: "valor", columna: "Municipio", valores: null },
    { titulo: "Sedes", tipo: "contar", columna: null, valores: null },
  ],
  total: true,
};

const numeral = (titulo: string, tablaDeDatos: string | null = null) => ({
  titulo, seccion: false, tabla: null, tablaDeDatos, notas: [], vinetas: [],
  parrafos: ["La entidad territorial deja constancia de esta condición del proyecto para los fines del trámite ante la Agencia."],
});

const entrega = (cambios: object = {}) => ({
  proyecto,
  documento: "Certificado único",
  certificado: {
    membrete: "[Membrete de la Alcaldía]", titulo: "", lugarYFecha: "Apía, Risaralda, [día] de [mes] de [año]", destinatario: [], referencia: null,
    quienCertifica: "EL ALCALDE", verbo: "CERTIFICO", verboDespuesDeFicha: true,
    introduccion: ["En calidad de representante legal de la entidad territorial y para el trámite del proyecto."],
    ficha: [{ dato: "Nombre del proyecto (MGA)", detalle: nombreMga }, { dato: "Código ID MGA", detalle: "1897046" }],
    numerales: ["Financiación exclusiva por Obras por Impuestos", "No concurrencia de otras fuentes", "Destinación exclusiva al uso público", "Sostenibilidad"].map((t, i) => numeral(`${i + 1}. ${t}`, i === 2 ? "T1" : null)),
    cierre: ["Se expide con destino a la Agencia de Renovación del Territorio."],
    firmas: [{ nombre: "[NOMBRE COMPLETO]", cargo: "Alcalde", entidad: "Municipio de Apía" }],
    despuesDeFirma: [], notaParaLaEntidad: "Corta.",
  },
  pendientes: [{ texto: "Confirmar quién firma", clase: "entidad" }],
  fuentes: ["Sedes.xlsx", "No existe.pdf"],
  tablas: [{ id: "T1", ...definicion }],
  ...cambios,
});

beforeEach(async () => {
  enviar.mockReset().mockResolvedValue({});
  archivos.subir.mockReset().mockResolvedValue(undefined);
  const libro = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(libro, XLSX.utils.aoa_to_sheet([["MUNICIPIO", "SEDE"], ["Apía", "La Palma"], ["Apía", "El Roble"], ["Balboa", "Central"]]), "Sedes");
  archivos.libro = new Uint8Array(XLSX.write(libro, { type: "array", bookType: "xlsx" }));
  quien.usuarioId = await crearUsuario();
});

/** Un paquete con el anexo listo, confirmado para redactar en Claude salvo que se pida lo contrario. */
async function paquete(confirmar = true) {
  const { id: proyectoId } = await crearProyecto({ nombre: proyecto, estado: "expediente", municipios: ["Apía", "Balboa"] });
  await db.update(proyectos).set({ idMga: "1897046" }).where(eq(proyectos.id, proyectoId));
  await crearDocumentoConVersion(proyectoId, "Sedes.xlsx");
  await prepararCertificados({ proyectoId, fijos: [], indicaciones: "Firma el alcalde encargado", soloPlan: true });
  const { huellaInterna } = (await obtenerInsumosCertificados({ proyectoId }))!;
  const dato = (campo: string, valor: string) => ({ campo, valor, fuente: "Ficha del proyecto", ubicacion: "Ficha", versionId: null });
  await guardarPlanCertificados({
    proyectoId,
    anexo: { titulo: "Anexo A", documento: "Sedes.xlsx", hoja: null, columnas: [{ titulo: "Municipio", origen: "MUNICIPIO" }, { titulo: "Sede", origen: "SEDE" }], complemento: null, columnaParaLaEntidad: null },
    archivo: { nombre: "Anexo A.xlsx", storagePath: `${proyectoId}/anexo.xlsx`, mimeType: "application/octet-stream", tamanoBytes: 10 },
    fichaMaestra: { datos: [dato("Nombre del proyecto", nombreMga), dato("ID MGA", "1897046")], versiones: [], filasAnexo: 3, huellaInterna, seleccion: { propuestas: [] } },
    resumen: "3 sedes.", avisos: [], modelo: "claude", tokensEntrada: 0, tokensSalida: 0,
  });
  if (confirmar) {
    const { plan } = await listarCertificados(proyectoId);
    await aprobarPlan(proyectoId, plan!.updatedAt, { ...plan!.fichaMaestra!, seleccion: { propuestas: [], aprobadas: [] } }, [{ tipo: "unico", ambito: "", motivo: "Fijo" }], true);
  }
  return proyectoId;
}

it("redacta en Claude un documento confirmado y lo deja en la carpeta con sus tablas", async () => {
  const proyectoId = await paquete();
  expect(await listarPorRedactar(proyectoId)).toEqual([]);
  expect(await usar("leerCertificados", { proyecto })).toContain("espera a que lo redacten en Claude");

  const guia = await usar("leerGuiaCertificado", { proyecto, documento: "Certificado único" });
  expect(guia).toContain("Firma el alcalde encargado");
  expect(guia).toContain("1. Financiación exclusiva por Obras por Impuestos");
  expect(guia).toContain("entregarCertificado");

  const tabla = await usar("armarTabla", { proyecto, ...definicion, ambitoDePrueba: null });
  expect(tabla).not.toHaveProperty("id");
  expect(tabla.filas).toEqual([["Apía", "2"], ["Balboa", "1"], ["Total", "3"]]);

  // Con avisos no guarda nada hasta que la persona los acepte.
  const conAvisos = await usar("entregarCertificado", entrega());
  expect(conAvisos).toMatchObject({ guardado: false });
  expect(conAvisos.errores.join(" ")).toContain("nota para la entidad");
  expect(archivos.subir).not.toHaveBeenCalled();

  const r = await usar("entregarCertificado", entrega({ aceptarAvisos: true }));
  expect(r).toMatchObject({ guardado: true, archivo: "Certificado único.docx", fuentesSinIdentificar: ["No existe.pdf"] });
  expect(archivos.subir).toHaveBeenCalledOnce();
  const [fila] = await db.select().from(certificados).where(eq(certificados.proyectoId, proyectoId));
  expect(fila).toMatchObject({ estado: "listo", error: null, modelo: "claude-conector", fuentes: ["Sedes.xlsx"] });
  expect(fila.contenido?.numerales[2].tabla?.filas).toEqual([["Apía", "2"], ["Balboa", "1"], ["Total", "3"]]);
  expect(enviar).toHaveBeenCalledOnce();
  expect((await listarCertificados(proyectoId)).clave).toBe(fila.versionGeneradaId);

  // Entregarlo otra vez no pisa el Word: hay que pedirlo, y el anterior queda como versión.
  expect((await usar("entregarCertificado", entrega({ aceptarAvisos: true }))).error).toContain("ya tiene un Word");
  expect(await usar("entregarCertificado", entrega({ aceptarAvisos: true, reemplazar: true }))).toMatchObject({ guardado: true });
  const versiones = await db.select().from(versionesDocumento).where(eq(versionesDocumento.documentoId, fila.documentoId!));
  expect(versiones).toHaveLength(2);
});

it("no guarda un documento incompleto aunque acepten los avisos, ni uno que nadie confirmó", async () => {
  const proyectoId = await paquete();
  const { certificado } = entrega();
  const corto = await usar("entregarCertificado", entrega({ aceptarAvisos: true, certificado: { ...certificado, numerales: certificado.numerales.slice(0, 2) } }));
  expect(corto).toMatchObject({ guardado: false });
  expect(corto.sigue).toContain("incompleto");

  await db.update(planesCertificados).set({ fichaMaestra: { ...(await listarCertificados(proyectoId)).plan!.fichaMaestra!, seleccion: { propuestas: [] } } }).where(eq(planesCertificados.proyectoId, proyectoId));
  expect((await usar("entregarCertificado", entrega({ aceptarAvisos: true }))).error).toContain("espera confirmación");
  expect(archivos.subir).not.toHaveBeenCalled();
});

it("si cambió una fuente o Hugo está redactando, no recibe el documento", async () => {
  const proyectoId = await paquete();
  await db.update(certificados).set({ estado: "redactando" }).where(eq(certificados.proyectoId, proyectoId));
  expect((await usar("entregarCertificado", entrega())).error).toContain("Hugo está trabajando");
  await db.update(certificados).set({ estado: "fallido" }).where(eq(certificados.proyectoId, proyectoId));
  await db.update(proyectos).set({ entidad: "Otra entidad" }).where(eq(proyectos.id, proyectoId));
  expect((await usar("entregarCertificado", entrega())).error).toContain("Cambiaron los datos");
});

it("lanza la propuesta una vez y no reemplaza una vigente", async () => {
  const { id: proyectoId } = await crearProyecto({ nombre: proyecto, estado: "expediente" });
  expect((await usar("prepararCertificados", { proyecto })).error).toContain("no tiene documentos");
  expect(enviar).not.toHaveBeenCalled();
  await crearDocumentoConVersion(proyectoId, "Sedes.xlsx");
  expect(await usar("prepararCertificados", { proyecto, indicaciones: "Firma la alcaldesa" })).toMatchObject({ lanzado: true });
  expect(enviar).toHaveBeenCalledOnce();
  expect((await listarCertificados(proyectoId)).plan).toMatchObject({ estado: "pendiente", indicaciones: "Firma la alcaldesa" });
  expect((await usar("prepararCertificados", { proyecto })).error).toContain("ya está trabajando");
});

it("una propuesta por confirmar no se vuelve a preparar desde Claude", async () => {
  await paquete(false);
  expect((await usar("prepararCertificados", { proyecto })).error).toContain("espera confirmación");
  expect(enviar).not.toHaveBeenCalled();
});
