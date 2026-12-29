import { describe, expect, it } from "vitest";
import type { ArchivoOmitidoDrive } from "@/db/schema";
import {
  convieneRevisar,
  conversionDrive,
  descargaFallida,
  esDesaparicionMasiva,
  esperaDeCopia,
  idCarpetaDeEnlace,
  planSincronizacion,
  tandaDeCopia,
  type ArchivoCopiado,
  type ArchivoEnDrive,
} from "./drive";

const ID = "1AbCdEfGhIjKlMnOpQrStUvWxYz";

describe("idCarpetaDeEnlace", () => {
  it("reconoce los enlaces de carpeta y el id solo", () => {
    expect(idCarpetaDeEnlace(`https://drive.google.com/drive/folders/${ID}?usp=sharing`)).toBe(ID);
    expect(idCarpetaDeEnlace(`https://drive.google.com/drive/u/1/folders/${ID}`)).toBe(ID);
    expect(idCarpetaDeEnlace(`https://drive.google.com/open?id=${ID}`)).toBe(ID);
    expect(idCarpetaDeEnlace(`  ${ID}  `)).toBe(ID);
  });

  it("rechaza enlaces de otros sitios o sin id", () => {
    expect(idCarpetaDeEnlace(`https://ejemplo.com/drive/folders/${ID}`)).toBeNull();
    expect(idCarpetaDeEnlace("https://drive.google.com/drive/my-drive")).toBeNull();
    expect(idCarpetaDeEnlace("hola")).toBeNull();
  });
});

describe("conversionDrive", () => {
  it("exporta los archivos de Google con la extensión del formato", () => {
    expect(conversionDrive({ ruta: "Costos/Presupuesto", mimeType: "application/vnd.google-apps.spreadsheet", tamano: null })).toMatchObject({
      nombre: "Costos/Presupuesto.xlsx",
      exportarComo: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    });
  });

  it("descarga los binarios admitidos y omite el resto con su motivo", () => {
    expect(conversionDrive({ ruta: "mga.pdf", mimeType: "application/pdf", tamano: 10 })).toEqual({ nombre: "mga.pdf", mimeType: "application/pdf", exportarComo: null });
    const pptx = "application/vnd.openxmlformats-officedocument.presentationml.presentation";
    expect(conversionDrive({ ruta: "Infografía.261210.pptx", mimeType: pptx, tamano: 10 })).toEqual({ nombre: "Infografía.261210.pptx", mimeType: pptx, exportarComo: null });
    expect(conversionDrive({ ruta: "video.mp4", mimeType: "video/mp4", tamano: 10 })).toEqual({ omitir: "Tipo de archivo no admitido" });
    expect(conversionDrive({ ruta: "plano.pdf", mimeType: "application/pdf", tamano: 60 * 1024 * 1024 })).toEqual({ omitir: "Pesa más de 50 MB" });
    expect(conversionDrive({ ruta: "Anexos/LEER.txt", mimeType: "text/plain", tamano: 10 })).toEqual({ omitir: "Archivo de sistema o instructivo", sinImportancia: true });
    expect(conversionDrive({ ruta: "Formulario", mimeType: "application/vnd.google-apps.form", tamano: null })).toEqual({
      omitir: "Tipo de Google que no se puede exportar",
    });
  });
});

describe("planSincronizacion", () => {
  const archivo = (id: string, cambios: Partial<ArchivoEnDrive> = {}): ArchivoEnDrive => ({
    id,
    ruta: `${id}.pdf`,
    mimeType: "application/pdf",
    version: "1",
    md5: `md5-${id}`,
    tamano: 10,
    ...cambios,
  });
  const copiado = (id: string, cambios: Partial<ArchivoCopiado> = {}): ArchivoCopiado => ({
    archivoId: id,
    ruta: `${id}.pdf`,
    versionDrive: "1",
    md5: `md5-${id}`,
    estado: "activo",
    documentoId: `doc-${id}`,
    vigente: true,
    ...cambios,
  });

  it("clasifica nuevos, cambiados, movidos y desaparecidos", () => {
    const plan = planSincronizacion(
      [archivo("nuevo"), archivo("cambia", { version: "2", md5: "otro" }), archivo("mueve", { ruta: "Sub/mueve.pdf" }), archivo("igual")],
      [copiado("cambia"), copiado("mueve"), copiado("igual"), copiado("borrado")],
    );
    expect(plan.nuevos.map((a) => a.id)).toEqual(["nuevo"]);
    expect(plan.cambiados.map((a) => [a.id, a.documentoId])).toEqual([["cambia", "doc-cambia"]]);
    expect(plan.metadatos).toEqual([{ archivoId: "mueve", documentoId: "doc-mueve", ruta: "Sub/mueve.pdf", nombre: "Sub/mueve.pdf", versionDrive: "1" }]);
    expect(plan.desaparecidos).toEqual([{ archivoId: "borrado" }]);
  });

  it("con el mismo MD5 solo actualiza la versión de Drive, sin descargar", () => {
    const plan = planSincronizacion([archivo("a", { version: "7" })], [copiado("a")]);
    expect(plan.cambiados).toEqual([]);
    expect(plan.metadatos).toMatchObject([{ archivoId: "a", versionDrive: "7" }]);
  });

  it("un archivo de Google sin MD5 se vuelve a descargar cuando cambia su versión", () => {
    const doc = archivo("g", { mimeType: "application/vnd.google-apps.document", md5: null, tamano: null, ruta: "Diagnóstico" });
    const plan = planSincronizacion([{ ...doc, version: "9" }], [copiado("g", { md5: null, ruta: "Diagnóstico" })]);
    expect(plan.cambiados.map((a) => a.nombre)).toEqual(["Diagnóstico.docx"]);
  });

  it("no vuelve a traer lo que el equipo quitó del expediente ni lo marca como desaparecido", () => {
    const plan = planSincronizacion(
      [archivo("quitado", { version: "5" }), archivo("oculto", { version: "5" })],
      [copiado("quitado", { documentoId: null }), copiado("oculto", { vigente: false }), copiado("ausente", { documentoId: null })],
    );
    expect(plan).toMatchObject({ nuevos: [], cambiados: [], metadatos: [], desaparecidos: [] });
  });

  it("un desaparecido que vuelve a la carpeta se reactiva", () => {
    const plan = planSincronizacion([archivo("a")], [copiado("a", { estado: "eliminado_en_origen" })]);
    expect(plan.reaparecidos).toEqual([{ archivoId: "a" }]);
    expect(plan.desaparecidos).toEqual([]);
  });

  it("omite un archivo nuevo idéntico a uno del expediente o a otro nuevo de la carpeta", () => {
    const plan = planSincronizacion(
      [
        archivo("a", { ruta: "A/matriz.xlsb" }),
        archivo("copia", { ruta: "B/matriz.xlsb", md5: "md5-a" }),
        archivo("n1", { ruta: "C/anexo.pdf", md5: "igual" }),
        archivo("n2", { ruta: "D/anexo.pdf", md5: "igual" }),
        archivo("g1", { mimeType: "application/vnd.google-apps.document", md5: null, tamano: null, ruta: "G1" }),
        archivo("g2", { mimeType: "application/vnd.google-apps.document", md5: null, tamano: null, ruta: "G2" }),
        archivo("de-quitado", { md5: "md5-q" }),
      ],
      [copiado("a", { ruta: "A/matriz.xlsb" }), copiado("q", { documentoId: null })],
    );
    expect(plan.nuevos.map((a) => a.id)).toEqual(["n1", "g1", "g2", "de-quitado"]);
    expect(plan.omitidos).toEqual([
      { ruta: "B/matriz.xlsb", motivo: "Idéntico a A/matriz.xlsb", sinImportancia: true },
      { ruta: "D/anexo.pdf", motivo: "Idéntico a C/anexo.pdf", sinImportancia: true },
    ]);
  });

  it("un archivo borrado y vuelto a subir reemplaza al anterior, aunque ya estuviera marcado", () => {
    for (const estado of ["activo", "eliminado_en_origen"] as const) {
      const plan = planSincronizacion([archivo("nuevo", { ruta: "a.pdf" })], [copiado("a", { estado })]);
      expect(plan.cambiados).toMatchObject([{ id: "nuevo", documentoId: "doc-a", reemplazaA: "a" }]);
      expect(plan).toMatchObject({ nuevos: [], desaparecidos: [], omitidos: [] });
    }
  });

  it("el mismo contenido en otra ruta reemplaza al que ya no está, sin quitárselo al de su ruta", () => {
    const movido = planSincronizacion([archivo("n", { ruta: "Final/a.pdf", md5: "md5-a" })], [copiado("a")]);
    expect(movido.cambiados).toMatchObject([{ id: "n", reemplazaA: "a" }]);

    const plan = planSincronizacion([archivo("copia", { ruta: "B/a.pdf", md5: "md5-a" }), archivo("n", { ruta: "a.pdf", md5: "otro" })], [copiado("a")]);
    expect(plan.cambiados.map((c) => [c.id, c.reemplazaA])).toEqual([["n", "a"]]);
  });

  it("no reemplaza un archivo que sigue en la carpeta ni uno que el equipo quitó", () => {
    const enCarpeta = planSincronizacion([archivo("a"), archivo("n", { ruta: "a.pdf" })], [copiado("a")]);
    expect(enCarpeta.nuevos.map((a) => a.id)).toEqual(["n"]);
    const quitado = planSincronizacion([archivo("n", { ruta: "a.pdf" })], [copiado("a", { documentoId: null, vigente: false })]);
    expect(quitado.nuevos.map((a) => a.id)).toEqual(["n"]);
  });

  const AHORA = new Date("2026-12-25T15:00:00Z");

  it("las corridas encadenadas avanzan aunque fallen todas las descargas", () => {
    const plan = planSincronizacion(["a", "b", "c", "d", "e"].map((id) => archivo(id)), []);
    let anotados: ArchivoOmitidoDrive[] = [];
    let corridas = 0;
    for (let pendientes = 1; pendientes > 0 && corridas < 10; corridas++) {
      const t = tandaDeCopia(plan, anotados, 2, AHORA);
      anotados = [...t.apartados, ...t.tanda.map((a) => descargaFallida(a, "falló", AHORA))];
      pendientes = t.pendientes;
    }
    expect(corridas).toBe(3);
    expect(tandaDeCopia(plan, anotados, 2, AHORA)).toMatchObject({ tanda: [], pendientes: 0, apartados: { length: 5 } });
  });

  it("una descarga fallida se repite si el archivo cambia o pasa el plazo", () => {
    const anotados = [descargaFallida(archivo("a"), "falló", AHORA)];
    const ids = (version: string, ahora: Date) => tandaDeCopia(planSincronizacion([archivo("a", { version })], []), anotados, 9, ahora).tanda.map((a) => a.id);
    expect(ids("1", AHORA)).toEqual([]);
    expect(ids("2", AHORA)).toEqual(["a"]);
    expect(ids("1", new Date("2026-12-25T21:00:00Z"))).toEqual(["a"]);
  });

  it("al abrir el proyecto revisa la carpeta solo si la última revisión no es reciente", () => {
    const carpeta = { estado: "activa", ultimaSincronizacion: AHORA, ultimoError: null, updatedAt: new Date("2026-12-25T14:50:00Z") };
    expect(convieneRevisar(carpeta, AHORA)).toBe(true);
    expect(convieneRevisar({ ...carpeta, estado: "sin_acceso" }, AHORA)).toBe(true);
    expect(convieneRevisar({ ...carpeta, updatedAt: new Date("2026-12-25T14:59:00Z") }, AHORA)).toBe(false);
    expect(convieneRevisar({ ...carpeta, estado: "pausada" }, AHORA)).toBe(false);
    expect(convieneRevisar({ ...carpeta, ultimaSincronizacion: null }, AHORA)).toBe(false);
  });

  it("espera la sincronización que se pidió, no una anterior", () => {
    const antes = new Date("2026-12-25T14:50:00Z");
    const despues = new Date("2026-12-25T15:01:00Z");
    const carpeta = { estado: "activa", ultimaSincronizacion: antes, ultimoError: null, updatedAt: antes };
    expect(esperaDeCopia(null, AHORA)).toBe("lista");
    expect(esperaDeCopia({ ...carpeta, estado: "pausada" }, AHORA)).toBe("lista");
    expect(esperaDeCopia(carpeta, AHORA)).toBe("copiando");
    expect(esperaDeCopia({ ...carpeta, ultimaSincronizacion: despues, updatedAt: despues }, AHORA)).toBe("lista");
    // Una tanda intermedia mueve `updatedAt`, pero no termina la copia.
    expect(esperaDeCopia({ ...carpeta, ultimaSincronizacion: null, updatedAt: despues }, AHORA)).toBe("copiando");
    // El error de una corrida anterior no dice nada de esta.
    expect(esperaDeCopia({ ...carpeta, ultimoError: "x" }, AHORA)).toBe("copiando");
    expect(esperaDeCopia({ ...carpeta, ultimoError: "x", updatedAt: despues }, AHORA)).toBe("lista");
    expect(esperaDeCopia({ ...carpeta, ultimaSincronizacion: null, ultimoError: "x", updatedAt: despues }, AHORA)).toBe("fallida");
  });

  it("distingue una desaparición masiva de borrar unos cuantos archivos", () => {
    expect(esDesaparicionMasiva(3, 3)).toBe(false);
    expect(esDesaparicionMasiva(10, 200)).toBe(false);
    expect(esDesaparicionMasiva(40, 60)).toBe(true);
  });

  it("anota los archivos que no se copian", () => {
    expect(planSincronizacion([archivo("v", { ruta: "video.mp4", mimeType: "video/mp4" })], []).omitidos).toEqual([
      { ruta: "video.mp4", motivo: "Tipo de archivo no admitido" },
    ]);
    expect(planSincronizacion([archivo("atajo", { omitir: "Es un acceso directo a una carpeta" })], [])).toMatchObject({
      nuevos: [],
      omitidos: [{ ruta: "atajo.pdf", motivo: "Es un acceso directo a una carpeta" }],
    });
  });
});
