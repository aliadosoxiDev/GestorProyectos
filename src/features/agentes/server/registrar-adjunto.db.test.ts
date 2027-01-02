import { beforeEach, describe, expect, it, vi } from "vitest";
import { crearDocumentoConVersion, crearProyecto, crearUsuario } from "@test/db/fixtures";
import { registrarArchivoDrive } from "@/features/expediente/data/registrar-archivo-drive";
import { vincularCarpetaDrive } from "@/features/expediente/data/vincular-carpeta-drive";
import { inngest } from "@/inngest/client";
import { registrarAdjuntoDelChat } from "./registrar-adjunto";

const enviar = vi.spyOn(inngest, "send");
beforeEach(() => {
  enviar.mockReset();
  enviar.mockResolvedValue({ ids: [] });
});

const [A, B] = ["a".repeat(64), "b".repeat(64)];

async function preparar() {
  const subidoPor = await crearUsuario();
  const { id: proyectoId } = await crearProyecto();
  const registrar = (sha256: string | null, driveId: string | null = null) =>
    registrarAdjuntoDelChat({ proyectoId, nombre: "Acta.pdf", storagePath: `${proyectoId}/chat/${crypto.randomUUID()}`, mimeType: "application/pdf", tamanoBytes: 10, sha256, subidoPor, driveId });
  const sincronizado = async () => {
    await vincularCarpetaDrive({ proyectoId, carpetaId: "carpeta", nombre: "Expediente", vinculadaPor: subidoPor });
    await registrarArchivoDrive({ proyectoId, carpetaId: "carpeta", archivoId: "drive-1", ruta: "Actas/Acta.pdf", nombre: "Actas/Acta.pdf", versionDrive: "1", md5: null, storagePath: `${proyectoId}/acta`, mimeType: "application/pdf", tamanoBytes: 10, sha256: A });
  };
  return { proyectoId, registrar, sincronizado };
}

describe("registrar un archivo del chat", () => {
  it("uno que no está en el expediente queda solo en el chat", async () => {
    const { registrar, sincronizado } = await preparar();
    await sincronizado();
    expect((await registrar(B, "drive-otro")).enExpediente).toBeNull();
    expect((await registrar(null)).enExpediente).toBeNull();
    expect(enviar).not.toHaveBeenCalled();
  });

  it("reconoce uno idéntico aunque se suba del computador", async () => {
    const { proyectoId, registrar } = await preparar();
    await crearDocumentoConVersion(proyectoId, "Acta firmada.pdf", A);
    expect((await registrar(A)).enExpediente).toBe("Acta firmada.pdf");
  });

  it("reconoce el de la carpeta sincronizada, y adelanta la copia solo si cambió", async () => {
    const { registrar, sincronizado } = await preparar();
    await sincronizado();
    expect((await registrar(A, "drive-1")).enExpediente).toBe("Actas/Acta.pdf");
    expect(enviar).not.toHaveBeenCalled();
    expect((await registrar(B, "drive-1")).enExpediente).toBe("Actas/Acta.pdf");
    expect(enviar).toHaveBeenCalledOnce();
  });

  it("si Inngest no responde, el archivo queda registrado igual", async () => {
    const { registrar, sincronizado } = await preparar();
    await sincronizado();
    enviar.mockRejectedValue(new Error("sin conexión"));
    expect((await registrar(B, "drive-1")).id).toBeTruthy();
  });

  it("no mezcla proyectos", async () => {
    const uno = await preparar();
    const otro = await preparar();
    await uno.sincronizado();
    expect((await otro.registrar(A, "drive-1")).enExpediente).toBeNull();
  });
});
