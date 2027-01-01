import { eq } from "drizzle-orm";
import { beforeEach, expect, it, vi } from "vitest";
import { db } from "@/db";
import { hilos, mensajesFase } from "@/db/schema";
import { crearProyecto, crearUsuario } from "@test/db/fixtures";

const quien = vi.hoisted(() => ({ usuarioId: "" }));
vi.mock("./autenticar", () => ({ autenticar: async () => ({ token: "t", clientId: "c", scopes: [], extra: quien }) }));

const almacen = vi.hoisted(() => new Map<string, { bytes: Uint8Array; creadoEn: number }>());
vi.mock("@/lib/storage", async (original) => ({
  ...(await original<object>()),
  subirArchivo: vi.fn(async (ruta: string, bytes: Uint8Array) => {
    almacen.set(ruta, { bytes, creadoEn: Date.now() });
  }),
  descargarDocumento: vi.fn(async (ruta: string) => {
    const item = almacen.get(ruta);
    if (!item) throw new Error(`404: ${ruta}`);
    return item.bytes;
  }),
  listarCarpeta: vi.fn(async (carpeta: string) => ({
    subcarpetas: [],
    archivos: [...almacen.entries()]
      .filter(([r]) => r.startsWith(`${carpeta}/`) && !r.slice(carpeta.length + 1).includes("/"))
      .map(([ruta, item]) => ({ ruta, creadoEn: item.creadoEn, bytes: item.bytes.byteLength })),
  })),
}));
vi.mock("@/lib/ai/restituir-tildes", () => ({ restituirTildes: async <T>(valor: T) => ({ valor, sinCorregir: false }) }));
vi.mock("@/lib/documentos/logo-aliados", () => ({ leerLogosInstitucionales: async () => [] }));
const compilarPdf = vi.hoisted(() => vi.fn(async () => new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x37])));
vi.mock("@/lib/documentos/compilador-latex", async (original) => ({ ...(await original<object>()), compilarPdf }));
vi.mock("@/lib/documentos/texto-pdf", () => ({ contarPaginasPdf: vi.fn(async () => 1) }));

import { atenderMcp } from "./servidor";

async function llamar(name: string, args: object) {
  const r = await atenderMcp(
    new Request("http://localhost:3000/api/mcp", {
      method: "POST",
      headers: { "content-type": "application/json", accept: "application/json, text/event-stream", "mcp-protocol-version": "2025-06-18" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }),
    }),
  );
  const cuerpo = await r.text();
  const { result, error } = JSON.parse(/^data: (\{.*)$/m.exec(cuerpo)?.[1] ?? cuerpo);
  if (error) throw new Error(JSON.stringify(error));
  const texto = result.content[0].text as string;
  return { isError: Boolean(result.isError), dato: texto.startsWith("{") || texto.startsWith("[") ? JSON.parse(texto) : texto };
}

beforeEach(async () => {
  almacen.clear();
  quien.usuarioId = await crearUsuario();
});

it("genera Word y Excel desde Claude, quedan en verArchivosDeHugo y en un chat, y dos llamadas simultáneas idénticas no duplican", async () => {
  const { id: proyectoId, nombre: proyecto } = await crearProyecto({ nombre: "Aulas rurales", estado: "en_formulacion" });

  const pedidoDoc = {
    proyecto,
    noDebeDecir: [],
    propuesto: [],
    formatos: ["docx"],
    para: "externo",
    titulo: "Ficha del proyecto",
    secciones: [{ encabezado: "Resumen", texto: "Se entregan aulas dotadas para seis sedes rurales del municipio." }],
  };

  // Dos llamadas concurrentes idénticas no duplican ni el archivo ni el chat.
  const [a, b] = await Promise.all([llamar("generarDocumento", pedidoDoc), llamar("generarDocumento", pedidoDoc)]);
  expect(a.isError).toBe(false);
  expect(b.isError).toBe(false);
  expect(a.dato.archivos[0].archivo).toBe(b.dato.archivos[0].archivo);
  expect(a.dato.archivos[0].descarga).toBe(`http://localhost:3000/api/documentos-hugo/${a.dato.archivos[0].archivo}`);

  const chatsDoc = await db.select().from(hilos).where(eq(hilos.proyectoId, proyectoId));
  expect(chatsDoc).toHaveLength(1);
  expect(chatsDoc[0]).toMatchObject({ titulo: "Claude: Ficha del proyecto", creadoPor: quien.usuarioId });
  const mensajes = await db.select().from(mensajesFase).where(eq(mensajesFase.hiloId, chatsDoc[0].id));
  expect(mensajes.find((m) => m.de === "hugo")?.texto).toContain(`/api/documentos-hugo/${a.dato.archivos[0].archivo}`);

  // Aparece en verArchivosDeHugo y se puede leer con leerArchivoDeHugo.
  const lista = await llamar("verArchivosDeHugo", { proyecto });
  expect(lista.isError).toBe(false);
  expect(lista.dato).toMatchObject([{ nombre: "ficha-del-proyecto.docx", archivo: a.dato.archivos[0].archivo }]);
  const leido = await llamar("leerArchivoDeHugo", { archivo: a.dato.archivos[0].archivo });
  expect(leido.isError).toBe(false);
  expect(leido.dato).toContain("seis sedes rurales");

  // editarDocumento crea versión nueva y conserva la anterior.
  const editado = await llamar("editarDocumento", {
    proyecto,
    archivo: a.dato.archivos[0].archivo,
    secciones: [{ accion: "reemplazar", posicion: 1, seccion: { encabezado: "Resumen", texto: "Se entregan aulas dotadas para ocho sedes rurales del municipio." } }],
  });
  expect(editado.isError).toBe(false);
  expect(editado.dato.archivos[0].archivo).not.toBe(a.dato.archivos[0].archivo);
  const listaTrasEditar = await llamar("verArchivosDeHugo", { proyecto });
  expect(listaTrasEditar.dato).toHaveLength(2);

  // generarExcel queda en verArchivosDeHugo y se lee con fórmulas.
  const excel = await llamar("generarExcel", {
    proyecto,
    para: "interno",
    titulo: "Cuadro de cantidades",
    hojas: [
      {
        nombre: "Resumen",
        columnas: [
          { titulo: "Ítem", tipo: "texto" },
          { titulo: "Cantidad", tipo: "numero" },
          { titulo: "Valor unitario", tipo: "pesos" },
          { titulo: "Total", tipo: "pesos", formula: "{Cantidad} * {Valor unitario}", sumar: true },
        ],
        filas: [["Pupitre", "20", "150000", ""]],
      },
    ],
  });
  expect(excel.isError).toBe(false);
  expect(excel.dato.cotejo).toBe("sin_cotejar");
  expect(excel.dato.archivos[0].nombre).toBe("cuadro-de-cantidades.xlsx");
  const leidoExcel = await llamar("leerArchivoDeHugo", { archivo: excel.dato.archivos[0].archivo });
  expect(leidoExcel.isError).toBe(false);
  expect(leidoExcel.dato).toContain("Pupitre");
  expect(leidoExcel.dato).toContain("{Cantidad} * {Valor unitario}");
});

it("reintentar en Postgres un Word con propuestas y un Excel con avisos conserva las advertencias y no duplica el chat", async () => {
  const { id: proyectoId, nombre: proyecto } = await crearProyecto({ nombre: "Reintentos con avisos", estado: "en_formulacion" });

  const pedidoDoc = {
    proyecto,
    noDebeDecir: [],
    propuesto: ["Vigencia de la oferta de 90 días"],
    formatos: ["docx"],
    para: "externo",
    titulo: "Términos de referencia",
    secciones: [{ encabezado: "Objeto", texto: "Se solicitan cotizaciones para la dotación de mobiliario escolar." }],
  };
  const d1 = await llamar("generarDocumento", pedidoDoc);
  const d2 = await llamar("generarDocumento", pedidoDoc);
  expect(d1.isError).toBe(false);
  expect(d2.isError).toBe(false);
  expect(d2.dato.yaEstaba).toBe(true);
  expect(d2.dato.propuesto).toEqual(["Vigencia de la oferta de 90 días"]);
  const chatsDoc = await db.select().from(hilos).where(eq(hilos.proyectoId, proyectoId));
  expect(chatsDoc).toHaveLength(1);

  const pedidoExcel = {
    proyecto,
    para: "externo",
    titulo: "Cotización con IVA",
    hojas: [
      {
        nombre: "Oferta",
        columnas: [
          { titulo: "Prenda", tipo: "texto" },
          { titulo: "Precio", tipo: "pesos", llenar: true },
          { titulo: "Precio con IVA", tipo: "pesos", formula: "{Precio} * 19%" },
        ],
        filas: [["Chaqueta", "", ""]],
      },
    ],
  };
  const e1 = await llamar("generarExcel", { ...pedidoExcel, aceptarAvisos: false });
  expect(e1.isError).toBe(true);
  const e2 = await llamar("generarExcel", { ...pedidoExcel, aceptarAvisos: true });
  expect(e2.isError).toBe(false);
  expect(e2.dato.revision?.length).toBeGreaterThan(0);
  expect(e2.dato.cotejo).toBe("sin_cotejar");

  // Reintento con aceptarAvisos=false rechaza igual que la primera vez.
  const e3 = await llamar("generarExcel", { ...pedidoExcel, aceptarAvisos: false });
  expect(e3.isError).toBe(true);
  expect(e3.dato.avisos?.length).toBeGreaterThan(0);

  // Reintento con aceptarAvisos=true recupera con los mismos avisos y no crea otro chat.
  const e4 = await llamar("generarExcel", { ...pedidoExcel, aceptarAvisos: true });
  expect(e4.isError).toBe(false);
  expect(e4.dato.yaEstaba).toBe(true);
  expect(e4.dato.revision).toEqual(e2.dato.revision);
  expect(e4.dato.cotejo).toBe("sin_cotejar");
  const chatsTotal = await db.select().from(hilos).where(eq(hilos.proyectoId, proyectoId));
  expect(chatsTotal).toHaveLength(2); // 1 del Word + 1 del Excel
});

it("si falla el PDF y el reintento lo completa, informa el formato faltante y actualiza el chat existente con ambos enlaces", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  const { id: proyectoId, nombre: proyecto } = await crearProyecto({ nombre: "Recuperacion PDF", estado: "en_formulacion" });
  const pedido = {
    proyecto,
    noDebeDecir: [],
    propuesto: [],
    formatos: ["pdf", "docx"],
    para: "externo",
    titulo: "Acta de reunión",
    secciones: [{ encabezado: "Compromisos", texto: "Se acuerda entregar el inventario completo el viernes antes de mediodía." }],
  };

  // Primer intento: PDF falla, queda solo Word.
  compilarPdf.mockRejectedValueOnce(new Error("latex caído"));
  const primero = await llamar("generarDocumento", pedido);
  expect(primero.isError).toBe(false);
  expect(primero.dato.archivos).toHaveLength(1);
  expect(primero.dato.formatosFaltantes).toEqual(["pdf"]);
  const chats1 = await db.select().from(hilos).where(eq(hilos.proyectoId, proyectoId));
  expect(chats1).toHaveLength(1);
  const msgs1 = await db.select().from(mensajesFase).where(eq(mensajesFase.hiloId, chats1[0].id));
  expect(msgs1.find((m) => m.de === "hugo")?.texto).toContain(".docx");
  expect(msgs1.find((m) => m.de === "hugo")?.texto).not.toContain(".pdf");

  // Reintento: PDF se recupera, no crea un segundo chat y actualiza el mensaje existente con ambos enlaces.
  const segundo = await llamar("generarDocumento", pedido);
  expect(segundo.isError).toBe(false);
  expect(segundo.dato.archivos).toHaveLength(2);
  expect(segundo.dato.formatosFaltantes).toBeUndefined();
  const chats2 = await db.select().from(hilos).where(eq(hilos.proyectoId, proyectoId));
  expect(chats2).toHaveLength(1);
  const msgs2 = await db.select().from(mensajesFase).where(eq(mensajesFase.hiloId, chats2[0].id));
  const textoHugo = msgs2.find((m) => m.de === "hugo")?.texto ?? "";
  expect(textoHugo).toContain(".docx");
  expect(textoHugo).toContain(".pdf");
});
