import { describe, expect, it } from "vitest";
import type { DocumentoVisor, DriveExpediente } from "../types";
import { avanceDrive } from "./avance-drive";
import { cuandoSeReviso, veredictoDrive } from "./veredicto-drive";

type Carpeta = NonNullable<DriveExpediente["carpeta"]>;
const doc = (nombre: string, cambios: Partial<DocumentoVisor> = {}): DocumentoVisor => ({
  id: nombre, nombre, mimeType: "application/pdf", tamanoBytes: 1, origen: "drive", estadoTexto: "texto", ...cambios,
});
const video = { ruta: "video.mp4", motivo: "Tipo de archivo no admitido" };

function ver(cambios: Partial<Carpeta> = {}, documentos = [doc("a.pdf"), doc("b.pdf")], buscando = false) {
  const carpeta: Carpeta = {
    nombre: "Expediente", enlace: "https://drive.google.com", estado: "activa", documentos: 2,
    ultimaSincronizacion: "2026-12-28T20:00:00Z", revisada: "hoy, 3:00 p. m.", ultimoError: null, actualizadaEn: "2026-12-28T20:00:00Z",
    omitidos: [], comprobando: 0, porCopiar: 0, recienRevisada: true, atrasada: false, ...cambios,
  };
  return veredictoDrive(carpeta, avanceDrive(documentos, carpeta.omitidos), buscando);
}

describe("veredictoDrive", () => {
  it("dice que está al día aunque haya repetidos que no se copian", () => {
    expect(ver({ omitidos: [{ ruta: "copia.pdf", motivo: "Idéntico a a.pdf", sinImportancia: true }] })).toMatchObject({
      titular: "Al día", senal: "al_dia", apoyo: "2 archivos listos para Hugo", accion: null, totalConocido: true,
    });
  });

  it("no dice al día si queda algo por atender, comprobar o leer, o si la revisión es vieja", () => {
    expect(ver({ omitidos: [video] }).titular).toBe("Revisada hoy, 3:00 p. m.");
    expect(ver({ comprobando: 100 }).titular).toBe("Comprobando 100 archivos que ya no aparecen en Drive");
    expect(ver({}, [doc("a.pdf"), doc("b.pdf", { estadoTexto: undefined })])).toMatchObject({ titular: "1 archivo pendiente de lectura", apoyo: "1 archivo listo para Hugo" });
    expect(ver({ atrasada: true })).toMatchObject({ senal: "aviso", accion: "revisar" });
  });

  it("dice cuánto falta en vez de copiando por primera vez o buscando cambios", () => {
    expect(ver({ ultimaSincronizacion: null, porCopiar: 278 })).toMatchObject({ titular: "Faltan 278 archivos por copiar", totalConocido: false });
    expect(ver({ porCopiar: 1 }, undefined, true).titular).toBe("Falta 1 archivo por copiar");
    expect(ver({ ultimaSincronizacion: null }, []).titular).toBe("Copiando la carpeta por primera vez");
  });

  it("en pausa ofrece reanudar y no pide compartir la carpeta aunque la última revisión fallara", () => {
    expect(ver({ estado: "pausada" })).toMatchObject({ accion: "reanudar", ayuda: null, totalConocido: false });
    expect(ver({ estado: "pausada", ultimoError: "La carpeta ya no está compartida" }).ayuda).toMatch(/^La última revisión falló/);
  });

  it("muestra los errores que el equipo entiende y deja los técnicos en el detalle", () => {
    const tecnico = "Drive respondió 500: backendError";
    expect(ver({ ultimoError: tecnico })).toMatchObject({ titular: "No se pudo revisar la carpeta", errorOriginal: tecnico, accion: "revisar" });
    const claro = "La carpeta tiene más de 5000 archivos. Vincula la carpeta del proyecto, no una superior.";
    expect(ver({ ultimoError: claro })).toMatchObject({ titular: claro.slice(0, -1), errorOriginal: null });
    expect(ver({ estado: "sin_acceso", ultimoError: "x" })).toMatchObject({ titular: "El gestor no puede ver la carpeta", accion: "revisar" });
    expect(ver({ estado: "sin_acceso", ultimoError: "x" }, undefined, true).titular).toBe("Buscando cambios en Drive");
  });

  it("no da por vacía la carpeta de Drive ni calla cuando Hugo no puede leer nada", () => {
    expect(ver({}, [])).toMatchObject({ titular: "No hay archivos de esta carpeta en el expediente", apoyo: null });
    expect(ver({}, [doc("foto.jpg", { mimeType: "image/jpeg", estadoTexto: "sin_texto" })]).apoyo).toBe("Ningún archivo listo para Hugo");
  });
});

describe("cuandoSeReviso", () => {
  it("nombra el día en hora de Colombia", () => {
    const ahora = new Date("2026-12-29T02:56:00Z");
    expect(cuandoSeReviso(new Date("2026-12-29T02:11:00Z"), ahora)).toMatch(/^hoy, 9:11/);
    expect(cuandoSeReviso(new Date("2026-12-28T02:11:00Z"), ahora)).toMatch(/^ayer, 9:11/);
    expect(cuandoSeReviso(new Date("2026-12-12T15:00:00Z"), ahora)).toMatch(/^el 12 de diciembre, 10:00/);
    expect(cuandoSeReviso(new Date("2025-12-12T15:00:00Z"), ahora)).toMatch(/^el 12 de diciembre de 2025, /);
  });
});
