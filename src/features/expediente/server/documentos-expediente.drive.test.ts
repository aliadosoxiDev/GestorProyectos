import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("./clasificacion-disponible", () => ({ clasificacionDisponible: () => false }));
vi.mock("./google-drive", () => ({ correoCuentaServicio: () => "gestor@x.com" }));
vi.mock("./google-drive-oauth", () => ({ pickerDriveDisponible: () => true }));

const { driveExpediente } = await import("./documentos-expediente");

const AHORA = new Date("2026-12-26T03:00:00Z");
const carpeta = (hasta: string, ultimaSincronizacion = AHORA) => ({
  carpetaDrive: {
    nombre: "Expediente",
    carpetaId: "c-1",
    estado: "activa",
    documentos: 1,
    ultimaSincronizacion,
    ultimoError: null,
    updatedAt: AHORA,
    omitidos: [
      { ruta: "video.mp4", motivo: "Tipo de archivo no admitido" },
      { ruta: "", motivo: "", comprobando: { archivos: 2, hasta } },
    ],
  } as never,
});

describe("driveExpediente", () => {
  it("separa los archivos que se están comprobando y deja de mostrarlos cuando vence el plazo", () => {
    const enCurso = driveExpediente(carpeta("2026-12-26T03:01:00Z"), AHORA).carpeta;
    expect(enCurso).toMatchObject({ comprobando: 2, recienRevisada: true });
    expect(enCurso?.omitidos.map((o) => o.ruta)).toEqual(["video.mp4"]);

    const vencida = driveExpediente(carpeta("2026-12-26T02:59:00Z", new Date("2026-12-26T02:00:00Z")), AHORA).carpeta;
    expect(vencida).toMatchObject({ comprobando: 0, recienRevisada: false });
    expect(vencida?.omitidos).toHaveLength(1);
  });

  it("cuenta lo que falta por copiar sin mostrarlo como un archivo omitido", () => {
    const conTanda = (cambios: object) => {
      const { carpetaDrive } = carpeta("2026-12-26T02:59:00Z");
      return driveExpediente({ carpetaDrive: { ...(carpetaDrive as object), omitidos: [{ ruta: "", motivo: "", porCopiar: 276 }], ...cambios } as never }, AHORA).carpeta;
    };
    expect(conTanda({})).toMatchObject({ porCopiar: 276, omitidos: [] });
    expect(conTanda({ estado: "pausada" })).toMatchObject({ porCopiar: 0 });
    expect(conTanda({ ultimoError: "falló" })).toMatchObject({ porCopiar: 0 });
  });

  it("marca atrasada la carpeta activa que lleva más de tres horas sin revisarse", () => {
    const atrasada = (ultima: string, cambios: object = {}) => {
      const { carpetaDrive } = carpeta("2026-12-26T02:59:00Z", new Date(ultima));
      return driveExpediente({ carpetaDrive: { ...(carpetaDrive as object), ...cambios } as never }, AHORA).carpeta?.atrasada;
    };
    expect(atrasada("2026-12-26T01:00:00Z")).toBe(false);
    expect(atrasada("2026-12-25T23:00:00Z")).toBe(true);
    expect(atrasada("2026-12-25T23:00:00Z", { estado: "pausada" })).toBe(false);
    expect(atrasada("2026-12-25T23:00:00Z", { ultimoError: "falló" })).toBe(false);
  });
});
