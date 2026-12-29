import { describe, expect, it } from "vitest";
import type { DocumentoVisor } from "../types";
import { avanceDrive } from "./avance-drive";

const doc = (nombre: string, cambios: Partial<DocumentoVisor> = {}): DocumentoVisor => ({
  id: nombre, nombre, mimeType: "application/pdf", tamanoBytes: 1, origen: "drive", estadoTexto: "texto", ...cambios,
});

describe("avanceDrive", () => {
  it("separa lo listo, lo que se está leyendo y lo que pide atención, y las cuentas cuadran", () => {
    const a = avanceDrive(
      [
        doc("listo.pdf"),
        doc("biblioteca.pdf", { estadoTexto: undefined, esReferencia: true }),
        doc("nuevo.pdf", { estadoTexto: undefined }),
        doc("escaneado.pdf", { estadoTexto: "sin_texto" }),
        doc("foto.jpg", { mimeType: "image/jpeg", estadoTexto: "sin_texto" }),
        doc("a-mano.pdf", { origen: "manual" }),
      ],
      [{ ruta: "video.mp4", motivo: "Tipo de archivo no admitido" }, { ruta: "copia.pdf", motivo: "Idéntico a listo.pdf", sinImportancia: true }],
    );
    expect(a).toMatchObject({ enDrive: 7, listos: 2, leyendo: 1, imagenes: 1 });
    expect(a.porAtender.map((p) => p.nombre)).toEqual(["escaneado.pdf", "video.mp4"]);
    expect(a.sinImportancia.map((p) => p.nombre)).toEqual(["copia.pdf"]);
    expect(a.enDrive).toBe(a.listos + a.leyendo + a.imagenes + a.porAtender.length + a.sinImportancia.length);
  });

  it("lo que ya no está en Drive pide una decisión y no cuenta como archivo de la carpeta", () => {
    const a = avanceDrive([doc("viejo.pdf", { eliminadoEnDrive: true })], []);
    expect(a).toMatchObject({ enDrive: 0, listos: 0, eliminados: 1, porAtender: [{ nombre: "viejo.pdf" }] });
  });

  it("no muestra la respuesta técnica de Google cuando una descarga falla", () => {
    const fallo = { archivoId: "1", version: "1", reintentarDesde: "2026-12-29T00:00:00Z" };
    const a = avanceDrive([], [
      { ruta: "a.pdf", motivo: "Drive respondió 500: backendError", fallo },
      { ruta: "b.gdoc", motivo: "Drive respondió 403: El archivo es muy grande para exportarlo desde Google", fallo },
    ]);
    expect(a.porAtender.map((p) => p.motivo)).toEqual(["No se pudo copiar. Se volverá a intentar", "El archivo es muy grande para exportarlo desde Google"]);
  });
});
