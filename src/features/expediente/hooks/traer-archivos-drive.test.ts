import { afterEach, describe, expect, it, vi } from "vitest";
import { traerArchivosDrive } from "./traer-archivos-drive";

describe("traerArchivosDrive", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("descarga los binarios, exporta los de Google y explica los que no se pueden traer", async () => {
    const pedidas: string[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string, init: RequestInit) => {
        expect(init.headers).toEqual({ authorization: "Bearer tok" });
        pedidas.push(url);
        return url.includes("/roto") ? new Response("no", { status: 403 }) : new Response("contenido");
      }),
    );

    const { archivos, fallos } = await traerArchivosDrive(
      [
        { id: "pdf", name: "Acta 1/2.pdf", mimeType: "application/pdf", sizeBytes: "9" },
        { id: "doc", name: "Informe", mimeType: "application/vnd.google-apps.document" },
        { id: "video", name: "Visita.mp4", mimeType: "video/mp4" },
        { id: "roto", name: "Plano.pdf", mimeType: "application/pdf" },
      ],
      "tok",
    );

    expect(archivos.map((a) => [a.driveId, a.archivo.name])).toEqual([["pdf", "Acta 1-2.pdf"], ["doc", "Informe.docx"]]);
    expect(await archivos[0].archivo.text()).toBe("contenido");
    expect(pedidas).toHaveLength(3);
    expect(pedidas[0]).toContain("/pdf?alt=media");
    expect(pedidas[1]).toContain("/doc/export?mimeType=");
    expect(fallos).toEqual(["Visita.mp4: Tipo de archivo no admitido", "Plano.pdf: Google no dejó descargarlo"]);
  });
});
